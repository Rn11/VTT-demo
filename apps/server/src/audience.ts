import type { Combatant, Message, NameSlot } from '@vtt/shared';
import type { Db } from './db';
import { standIns } from './standIn';

/**
 * Protokoll bei aufgeteilter Gruppe: Was Figuren auf einer Szene tun, lesen nur die Spieler dort.
 * Der Empfängerkreis wird beim Schreiben festgehalten – wer später dazukommt oder zurückkehrt,
 * bekommt nichts nachgereicht, wer dabei war, behält seine Einträge.
 */

/** Worum es in einer Nachricht geht; ohne Angabe lesen alle am Tisch mit. */
export interface MessageScope {
  /** Szene, auf der es passiert. */
  sceneId?: string | null;
  /** Beteiligte Figuren oder Bögen (IDs): ihre Szene zählt, ihre Besitzer lesen immer mit. */
  about?: string | null | readonly (string | null)[];
  /**
   * Welche Figur hinter einem Namen der Nachricht steht. Pflicht, wo ein Gegner oder NSC gemeint sein
   * kann: Nur so bleibt sein Name bei Spielern „Unbekannt“ (knowledge.ts).
   */
  who?: Partial<Record<NameSlot, FigureRef>>;
  /** Absender, wenn die Nachricht nicht vom Handelnden stammt (Ergebnis eines fremden Angriffs). */
  author?: Pick<Message, 'authorId' | 'authorName'>;
}

/** Figur, Bogen (ID), Kampfteilnehmer oder schon entschieden, ob Spieler den Namen nicht kennen. */
export type FigureRef =
  string | boolean | null | undefined | Pick<Combatant, 'tokenId' | 'characterId' | 'unknown'>;

interface Figure {
  sceneId: string | null;
  owner: string | null;
}

const text = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));

/** Szene und Besitzer einer Figur bzw. eines Bogens (über verknüpfte Figuren). */
function figureOf(
  db: Db,
  advId: string,
  id: string,
  sceneOf: (playerId: string) => string | null,
  activeSceneId: string | null,
): Figure | null {
  const tok = db
    .prepare(
      'SELECT scene_id, owner_player_id, character_id FROM tokens WHERE id = ? AND adventure_id = ?',
    )
    .get(id, advId) as
    { scene_id: string; owner_player_id: string | null; character_id: string | null } | undefined;
  if (tok) {
    const sheet = tok.character_id
      ? (db.prepare('SELECT owner_player_id FROM characters WHERE id = ?').get(tok.character_id) as
          { owner_player_id: string | null } | undefined)
      : undefined;
    const owner = text(tok.owner_player_id ?? sheet?.owner_player_id);
    return { sceneId: String(tok.scene_id), owner };
  }
  const ch = db
    .prepare('SELECT owner_player_id FROM characters WHERE id = ? AND adventure_id = ?')
    .get(id, advId) as { owner_player_id: string | null } | undefined;
  if (!ch) return null;
  const owner = text(ch.owner_player_id);
  const scenes = (
    db
      .prepare('SELECT scene_id FROM tokens WHERE character_id = ? AND adventure_id = ?')
      .all(id, advId) as { scene_id: string }[]
  ).map((r) => String(r.scene_id));
  // Figuren auf mehreren Szenen: dort, wo der Besitzer gerade ist, sonst die aktive Szene.
  const home = owner ? sceneOf(owner) : null;
  const sceneId =
    [home, activeSceneId].find((s) => s && scenes.includes(s)) ?? scenes[0] ?? home ?? null;
  return { sceneId, owner };
}

/** Szene, auf der eine Figur bzw. ein Bogen gerade handelt; null = unbekannt. */
export function sceneOfFigure(
  db: Db,
  advId: string,
  id: string,
  sceneOf: (playerId: string) => string | null,
  activeSceneId: string | null,
): string | null {
  return figureOf(db, advId, id, sceneOf, activeSceneId)?.sceneId ?? null;
}

/** Spieler, die eine Nachricht lesen dürfen; null = alle (Gruppe zusammen oder ohne Szenenbezug). */
export function messageAudience(
  db: Db,
  advId: string,
  scope: MessageScope,
  sceneOf: (playerId: string) => string | null,
  activeSceneId: string | null,
): Message['audience'] {
  const players = (
    db.prepare('SELECT id FROM players WHERE adventure_id = ?').all(advId) as { id: string }[]
  ).map((p) => String(p.id));
  // Gruppe zusammen: nichts zu trennen (auch künftige Mitspieler lesen den Verlauf).
  if (players.every((p) => sceneOf(p) === activeSceneId)) return null;
  const ids = [scope.about ?? []].flat().filter((id): id is string => !!id);
  const figures = ids.flatMap((id) => figureOf(db, advId, id, sceneOf, activeSceneId) ?? []);
  const scenes = new Set(
    [scope.sceneId, ...figures.map((f) => f.sceneId)].filter((s): s is string => !!s),
  );
  if (scenes.size === 0) return null;
  // Wer jemanden vertritt, liest mit, was dessen Figuren erleben.
  const by = standIns(db, advId);
  const owners = new Set(
    figures.flatMap(({ owner }) => (owner ? [owner, by.get(owner) ?? owner] : [])),
  );
  return players.filter((p) => scenes.has(sceneOf(p) ?? '') || owners.has(p));
}
