import {
  lastSession,
  rollStats,
  sessionRecap,
  type Message,
  type RollOwners,
  type StatsResponse,
} from '@vtt/shared';
import type { Db } from './db';
import { toMessage } from './repo';
import { visibleMessage, type Viewer } from './visibility';

/** Gedachter Mitspieler ohne eigene Einträge: sieht genau das, was alle sehen dürfen. */
const ANYONE: Viewer = { role: 'player', playerId: '', name: '' };

const visibleTo = (viewer: Viewer, messages: Message[]): Message[] =>
  messages.map((m) => visibleMessage(viewer, m)).filter((m): m is Message => m !== null);

function rollOwners(db: Db, advId: string): RollOwners {
  const sheets = db
    .prepare('SELECT id, name, owner_player_id AS owner FROM characters WHERE adventure_id = ?')
    .all(advId) as { id: string; name: string; owner: string | null }[];
  const characters = new Map(sheets.map((r) => [r.id, r.owner]));
  const ownersByName = new Map<string, Set<string | null>>();
  for (const { name, owner } of sheets)
    ownersByName.set(name, new Set([...(ownersByName.get(name) ?? []), owner]));
  const tokens = new Map(
    (
      db
        .prepare(
          'SELECT id, owner_player_id AS owner, character_id AS sheet FROM tokens WHERE adventure_id = ?',
        )
        .all(advId) as { id: string; owner: string | null; sheet: string | null }[]
    ).map((r) => [r.id, r.owner ?? (r.sheet ? (characters.get(r.sheet) ?? null) : null)]),
  );
  return {
    character: (id) => characters.get(id) ?? null,
    // Gleicher Name bei mehreren Besitzern: nicht zuzuordnen.
    named: (name) => {
      const found = [...(ownersByName.get(name) ?? [])];
      return found.length === 1 ? found[0]! : null;
    },
    token: (id) => tokens.get(id) ?? null,
  };
}

/** Würfelstatistik (gefiltert wie das Protokoll) und Rückblick auf die letzte Sitzung. */
export function adventureStats(db: Db, advId: string, viewer: Viewer): StatsResponse {
  // Nur Öffentliches grenzt die Sitzung ab: Vorbereitung der SL verschiebt sie nicht (und bliebe
  // sonst an den Zeiten erkennbar). Chat zählt nicht, sonst verdrängt ein Satz am Folgetag den Abend.
  const times = db
    .prepare(
      `SELECT created_at AS t FROM messages WHERE adventure_id = ?
         AND hidden = 0 AND whisper_to IS NULL AND audience IS NULL AND kind != 'chat'
       ORDER BY created_at DESC`,
    )
    .all(advId) as { t: number }[];
  const session = lastSession(times.map((r) => Number(r.t)));
  const raw = (
    db
      .prepare(
        `SELECT * FROM messages WHERE adventure_id = ?
           AND (roll IS NOT NULL OR save IS NOT NULL OR check_req IS NOT NULL OR i18n IS NOT NULL)
         ORDER BY created_at, rowid`,
      )
      .all(advId) as Record<string, unknown>[]
  ).map(toMessage);
  const players = db.prepare('SELECT id, name FROM players WHERE adventure_id = ?').all(advId) as {
    id: string;
    name: string;
  }[];
  const names = new Map(players.map((p) => [p.id, p.name]));
  const owners = rollOwners(db, advId);
  const inSession = (m: Message) => session !== null && m.createdAt >= session.from;

  const mine = visibleTo(viewer, raw);
  const open = visibleTo(ANYONE, raw.filter(inSession));
  return {
    session,
    sessionRolls: rollStats(mine.filter(inSession), owners, names),
    totalRolls: rollStats(mine, owners, names),
    recap: sessionRecap(open, rollStats(open, owners, names)),
  };
}
