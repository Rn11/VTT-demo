import { isPdfAsset, type ClientMessage, type Stage } from '@vtt/shared';
import type { Db } from './db';
import { getAssetRow, getOne, toHandout } from './repo';
import type { Viewer } from './visibility';
import { ActionError } from './actions';
import { NO_REFS, type RefFilter } from './refs';

export type StageMessage = Extract<ClientMessage, { type: `stage.${string}` }>;

/** Laufende Nummer je Zeigen (über alle Abenteuer, nur zum Unterscheiden). */
let seq = Date.now();

/** Was ein Empfänger von der Bühne sieht: nur, wenn er gemeint ist; ohne Empfängerliste. */
export function stageFor(
  viewer: Viewer,
  stage: Stage | null,
  refs: RefFilter = NO_REFS,
): Stage | null {
  if (!stage || viewer.role === 'gm') return stage;
  if (stage.playerIds && !stage.playerIds.includes(viewer.playerId)) return null;
  // Handout-ID verriete ein verdecktes Handout.
  return { ...stage, body: refs(viewer, stage.body), playerIds: null, handoutId: null };
}

function requirePlayers(db: Db, advId: string, ids: string[]): string[] {
  const unique = [...new Set(ids)];
  for (const id of unique) {
    const r = db.prepare('SELECT 1 FROM players WHERE id = ? AND adventure_id = ?').get(id, advId);
    if (!r) throw new ActionError('notFound', { what: 'player' });
  }
  return unique;
}

/** Seitenzahl nur bei PDFs; das Seitenbild lädt der Browser der SL vorher hoch (siehe pdf.ts). */
const pageOf = (assetId: string | null, page = 1): number | null =>
  assetId && isPdfAsset(assetId) ? page : null;

/** Blättert in der gezeigten PDF (gleiche Nummer: kein neues Einblenden, Weggeklicktes bleibt zu). */
export function turnStagePage(stage: Stage | null, n: number, page: number): Stage {
  if (!stage || stage.n !== n || stage.page === null)
    throw new ActionError('notFound', { what: 'pdfPage' });
  return { ...stage, page };
}

/** Baut den Bühneninhalt aus Handout oder Bibliotheksbild (Server prüft Zugehörigkeit). */
export function buildStage(
  db: Db,
  advId: string,
  msg: Extract<StageMessage, { type: 'stage.show' }>,
): Stage {
  const playerIds = msg.playerIds ? requirePlayers(db, advId, msg.playerIds) : null;
  if (msg.handoutId) {
    const h = getOne(db, 'handouts', toHandout, msg.handoutId, advId);
    if (!h) throw new ActionError('notFound', { what: 'handout' });
    return {
      n: ++seq,
      title: h.title,
      body: h.body,
      assetId: h.assetId,
      page: pageOf(h.assetId, msg.page),
      handoutId: h.id,
      playerIds,
    };
  }
  const a = msg.assetId ? getAssetRow(db, msg.assetId) : null;
  if (!a || a.adventureId !== advId || (a.kind !== 'image' && a.kind !== 'pdf'))
    throw new ActionError('notFound', { what: 'image' });
  return {
    n: ++seq,
    title: a.name,
    body: '',
    assetId: a.id,
    page: pageOf(a.id, msg.page),
    handoutId: null,
    playerIds,
  };
}
