import {
  GROUP_EYES,
  darkSight,
  exploredFits,
  exploreSight,
  sightReach,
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

/**
 * Trägt für jeden Spieler mit Figuren auf der Szene ein, was er jetzt sieht.
 * Rückgabe: geänderte Stände je Spieler-ID.
 */
export function exploreScene(
  db: Db,
  scene: Scene,
  tokens: readonly Token[],
  /** Nur Spieler, die diese Szene gerade sehen (Gruppe aufgeteilt). */
  include: (playerId: string) => boolean = () => true,
  /** Zuschauer auf der Szene: erkunden mit den Augen der ganzen Gruppe. */
  spectators: readonly string[] = [],
): Map<string, Explored> {
  const changed = new Map<string, Explored>();
  if (scene.darkness <= 0) return changed;
  const players = new Set(
    tokens
      .filter((t) => t.sceneId === scene.id && t.ownerPlayerId && !t.hidden)
      .map((t) => t.ownerPlayerId!)
      .filter(include),
  );
  const reach = sightReach(scene);
  if (players.size === 0) return changed;
  const eyes = new Map([...players].map((id) => [id, id]));
  for (const id of spectators) eyes.set(id, GROUP_EYES);
  for (const [playerId, eye] of eyes) {
    const sight = darkSight(playerDarkView(scene, tokens, eye), reach);
    const next = exploreSight(loadExplored(db, scene, playerId), scene, sight);
    if (!next) continue;
    saveExplored(db, playerId, next);
    changed.set(playerId, next);
  }
  return changed;
}
