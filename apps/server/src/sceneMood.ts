import { normalizeMood, remapMood, type SceneMood } from '@vtt/shared';
import type { Db } from './db';

/** Stimmung ohne Titel, die es im Abenteuer nicht (mehr) als Audio-Datei gibt. */
export function existingMood(db: Db, adventureId: string, mood: SceneMood): SceneMood {
  const find = db.prepare(
    "SELECT 1 FROM assets WHERE id = ? AND adventure_id = ? AND kind = 'audio'",
  );
  return remapMood(mood, (id) => (find.get(id, adventureId) ? id : null));
}

/** Verweise auf gelöschte Titel aus einer Szene entfernen (z. B. nach Rückgängig). */
export function cleanSceneMood(db: Db, adventureId: string, sceneId: string): void {
  const row = db
    .prepare('SELECT mood FROM scenes WHERE id = ? AND adventure_id = ?')
    .get(sceneId, adventureId) as { mood: string } | undefined;
  if (!row || row.mood === '{}') return;
  const clean = JSON.stringify(existingMood(db, adventureId, normalizeMood(JSON.parse(row.mood))));
  if (clean !== row.mood) db.prepare('UPDATE scenes SET mood = ? WHERE id = ?').run(clean, sceneId);
}
