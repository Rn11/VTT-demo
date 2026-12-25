import { IMAGE_SCHEME, imageIds, mapImages, type Snapshot, type Stage } from '@vtt/shared';
import type { Db } from './db';
import { getAssetRow } from './repo';
import type { Rooms } from './rooms';
import type { Viewer } from './visibility';

/**
 * Bilder in Texten (#245). Steht ein Bild in einem Text der SL, bekommt es ein Spieler nur noch, wenn
 * er es gerade irgendwo sieht: im Text selbst oder sonst am Tisch (Figur, Handout, Karte …). Die
 * Kenntnis der Datei-ID reicht dann nicht, etwa nachdem ein Handout wieder verdeckt wurde.
 */

type PlayerViewer = Extract<Viewer, { role: 'player' }>;

/**
 * Steht das Bild in einem Text der SL? Was Spieler schreiben (Tagebuch, eigene Notizen), zählt
 * nicht: Sonst könnten sie ein Bild für andere sperren.
 */
export function isTextImage(db: Db, advId: string, assetId: string): boolean {
  const row = db
    .prepare(
      `SELECT EXISTS (SELECT 1 FROM handouts WHERE adventure_id = :adv AND instr(body, :ref))
         OR EXISTS (SELECT 1 FROM notes WHERE adventure_id = :adv AND instr(body, :ref))
         OR EXISTS (SELECT 1 FROM lore WHERE adventure_id = :adv AND instr(line || ' ' || gm_text, :ref))
         OR EXISTS (SELECT 1 FROM house_rules WHERE adventure_id = :adv AND instr(body, :ref))
         OR EXISTS (SELECT 1 FROM scenes WHERE adventure_id = :adv AND instr(pins, :ref))
         OR EXISTS (SELECT 1 FROM adventures WHERE id = :adv AND instr(quests || ' ' || calendar, :ref))
         AS found`,
    )
    .get({ adv: advId, ref: `${IMAGE_SCHEME}${assetId})` }) as { found: number };
  return row.found === 1;
}

/**
 * Bilder, die ein Spieler nach seinem (schon gefilterten) Stand sieht. Bewusst Feld für Feld: Eine ID
 * in Chat, Namen oder Bogen, die Spieler selbst hineinschreiben können, zählt nicht.
 */
export function shownImages(state: Snapshot, stage: Stage | null): Set<string> {
  const files = [
    ...state.scenes.flatMap((s) => [s.mapAssetId, ...s.props.flatMap((p) => [p.assetId, p.altId])]),
    ...(state.below?.tokens.map((t) => t.assetId) ?? []),
    ...state.tokens.flatMap((t) => [
      t.assetId,
      t.looks?.base?.assetId,
      ...(t.looks?.list.map((l) => l.assetId) ?? []),
    ]),
    ...state.handouts.map((h) => h.assetId),
    ...state.lore.map((e) => e.assetId),
    ...state.characters.map((c) => c.portrait),
    ...state.messages.map((m) => m.image),
    stage?.assetId,
  ];
  const texts = [
    ...state.handouts.map((h) => h.body),
    ...state.journal.map((j) => j.body),
    ...state.playerNotes.map((n) => n.body),
    ...state.lore.flatMap((e) => [e.line, e.gmText]),
    ...state.houseRules.map((r) => r.body),
    ...state.scenes.flatMap((s) => s.pins.map((p) => p.text)),
    ...state.quests.map((q) => q.text),
    ...(state.calendar?.events.map((e) => e.text) ?? []),
    stage?.body ?? '',
  ];
  return new Set([...files.filter((id) => typeof id === 'string'), ...texts.flatMap(imageIds)]);
}

/**
 * Text eines Spielers: Neu eingesetzte Bilder bleiben nur, wenn er sie gerade sieht. Sonst holte er
 * sich mit einer gemerkten ID ein wieder verdecktes Bild zurück. Was er vorher übernommen hat, bleibt
 * ihm bewusst, wie abgeschriebener Text oder ein gespeichertes Bild.
 */
export function keepImages(
  { db, rooms, advId, viewer }: { db: Db; rooms: Rooms; advId: string; viewer: Viewer },
  before: string,
  text: string,
): string {
  if (viewer.role === 'gm') return text;
  const known = new Set(imageIds(before));
  if (imageIds(text).every((id) => known.has(id))) return text;
  const seen = rooms.imagesFor(advId, viewer satisfies PlayerViewer);
  const allowed = (id: string): boolean => {
    if (known.has(id)) return true;
    const row = seen.has(id) ? getAssetRow(db, id) : null;
    return row?.adventureId === advId && row.kind === 'image';
  };
  // Fällt ein Bild weg, kann aus dem Rest ein neues entstehen (`![a](bild:![](bild:x)ID)`): so
  // lange prüfen, bis keins mehr fehlt. Jeder Durchgang kürzt den Text.
  let kept = text;
  while (!imageIds(kept).every(allowed)) kept = mapImages(kept, (id) => (allowed(id) ? id : null));
  return kept;
}
