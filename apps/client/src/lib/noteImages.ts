import { animationFormat, imageIds, type Asset, type Note } from '@vtt/shared';
import { animationUrl, assetUrl } from './api';
import { fileName } from './textFiles';

/** Bilder, die beim Sichern der Notizen mitgehen: ID → Pfad im ZIP und Inhalt. */
export type NoteImages = Map<string, { path: string; bytes: Uint8Array }>;

/** Bewegte Bilder (WebP, GIF) bleiben bewegt, von Videos geht das Standbild mit. */
function source(id: string): { url: string; ext: string } {
  const format = animationFormat(id);
  return format === 'gif' || format === 'webp'
    ? { url: animationUrl(id), ext: format }
    : { url: assetUrl(id), ext: 'webp' };
}

export async function loadNoteImages(
  notes: readonly Note[],
  assets: Readonly<Record<string, Asset>>,
  dir: string,
): Promise<NoteImages> {
  const out: NoteImages = new Map();
  const taken = new Set<string>();
  for (const id of new Set(notes.flatMap((n) => imageIds(n.body)))) {
    const asset = assets[id];
    // Gelöscht: Im Text bleibt die Beschreibung.
    if (asset?.kind !== 'image') continue;
    const { url, ext } = source(id);
    const res = await fetch(url);
    // Datei fehlt auf dem Server: Der Rest wird trotzdem gesichert.
    if (res.status === 404) continue;
    if (!res.ok) throw new Error(`image ${id}: ${res.status}`);
    const base = fileName(asset.name);
    let name = base;
    for (let n = 2; taken.has(`${name}.${ext}`.toLowerCase()); n++) name = `${base} ${n}`;
    taken.add(`${name}.${ext}`.toLowerCase());
    const bytes = new Uint8Array(await res.arrayBuffer());
    out.set(id, { path: `${dir}/${name}.${ext}`, bytes });
  }
  return out;
}
