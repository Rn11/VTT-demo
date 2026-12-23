import {
  darkSight,
  exploredFits,
  exploreSight,
  seesThrough,
  sightEyes,
  sightReach,
  type DarkSight,
  type Explored,
  type Scene,
  type Token,
} from '@vtt/shared';
import type { Db } from './db';
import { playerDarkView } from './sight';

/*
 * Erkundeter Nebel (Fahrplan #85): je Spieler und Szene, was seine Figuren in der Dunkelheit
 * schon gesehen haben. Nur bei Dunkelheit > 0 (sonst gibt es nichts zu erkunden).
 */

const EXPLORED_SCHEMA_KEYS = ['sceneId', 'cell', 'cols', 'rows', 'bits'] as const;

function parse(raw: string): Explored | null {
  try {
    const v = JSON.parse(raw) as Record<string, unknown>;
    if (!EXPLORED_SCHEMA_KEYS.every((k) => k in v)) return null;
    return v as unknown as Explored;
  } catch {
    return null;
  }
}

/** Gespeicherter Stand, nur wenn er noch zur Szene passt (sonst wie leer). */
export function loadExplored(db: Db, scene: Scene, playerId: string): Explored | null {
  const row = db
    .prepare('SELECT data FROM explored WHERE scene_id = ? AND player_id = ?')
    .get(scene.id, playerId) as { data: string } | undefined;
  const e = row ? parse(row.data) : null;
  return e && exploredFits(e, scene) ? e : null;
}

function saveExplored(db: Db, playerId: string, e: Explored): void {
  db.prepare(
    'INSERT INTO explored (scene_id, player_id, data) VALUES (?, ?, ?) ON CONFLICT(scene_id, player_id) DO UPDATE SET data = excluded.data',
  ).run(e.sceneId, playerId, JSON.stringify(e));
}

export function resetExplored(db: Db, sceneId: string): void {
  db.prepare('DELETE FROM explored WHERE scene_id = ?').run(sceneId);
}

/** Wer auf der Szene ist und wessen Figuren dabei für ihn zählen (Zuschauer: `GROUP_EYES`). */
export interface Explorer {
  id: string;
  eyes: string;
}

/**
 * Trägt für jeden auf der Szene ein, was er jetzt sieht: durch eigene Figuren, als Zuschauer oder
 * im Dunkeln ohne eigene Figur durch die der Gruppe (`sightEyes`, wie sein Kartenbild).
 * Rückgabe: geänderte Stände je Spieler-ID.
 */
export function exploreScene(
  db: Db,
  scene: Scene,
  tokens: readonly Token[],
  explorers: readonly Explorer[],
): Map<string, Explored> {
  const changed = new Map<string, Explored>();
  if (scene.darkness <= 0) return changed;
  const reach = sightReach(scene);
  const sights = new Map<string, DarkSight>();
  const present = (eyes: string) =>
    tokens.some((t) => t.sceneId === scene.id && !t.hidden && seesThrough(t.ownerPlayerId, eyes));
  for (const { id, eyes: own } of explorers) {
    const eyes = sightEyes(scene, tokens, own);
    if (!present(eyes)) continue;
    const sight = sights.get(eyes) ?? darkSight(playerDarkView(scene, tokens, eyes), reach);
    sights.set(eyes, sight);
    const next = exploreSight(loadExplored(db, scene, id), scene, sight);
    if (!next) continue;
    saveExplored(db, id, next);
    changed.set(id, next);
  }
  return changed;
}
