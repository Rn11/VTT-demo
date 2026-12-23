import fs from 'node:fs';
import path from 'node:path';
import { newId, type Db } from './db';
import { assetPath, copyAssetFiles } from './assets';
import { adventureJson, assetRowsOf, idMap, insertAdventure } from './exporter';
import type { AssetRow } from './repo';

/**
 * Ganzes Abenteuer als Vorlage kopieren: gleicher Umfang wie Export und Import (ohne Spieler,
 * Protokoll und Einladungslink; Spieler-Charaktere werden NSC), aber ohne ZIP, Bilder unverändert.
 * Der nächste Termin und die Linien und Schleier gehören zur alten Runde und bleiben weg.
 */
export async function copyAdventure(
  db: Db,
  dataDir: string,
  input: { sourceId: string; gmId: string; name: string; inviteToken: string },
): Promise<string> {
  const source = adventureJson(db, input.sourceId);
  if (!source) throw new Error(`Abenteuer ${input.sourceId} fehlt`);
  const files = assetRowsOf(db, input.sourceId);
  const data = {
    ...source,
    adventure: { ...source.adventure, name: input.name, schedule: null, boundaries: [] },
  };

  const advId = newId();
  const ids = idMap();
  const dir = path.join(dataDir, 'uploads', advId);
  fs.mkdirSync(dir, { recursive: true });
  try {
    const rows: AssetRow[] = [];
    for (const file of files) {
      // Fehlt eine Datei im Speicher, bleibt sie weg (wie beim Export).
      if (!fs.existsSync(assetPath(dataDir, file.file))) continue;
      const row = await copyAssetFiles(dataDir, file, advId);
      ids.remember(file.id, row.id);
      rows.push(row);
    }
    insertAdventure(
      db,
      { gmId: input.gmId, advId, inviteToken: input.inviteToken },
      data,
      rows,
      ids,
    );
  } catch (err) {
    fs.rmSync(dir, { recursive: true, force: true });
    throw err;
  }
  return advId;
}
