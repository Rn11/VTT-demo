import fs from 'node:fs';
import { PDF_MIME, pdfPage, type Stage } from '@vtt/shared';
import { assetPath, pdfPageFile, processImage } from './assets';
import type { Db } from './db';
import { toHandout, type AssetRow } from './repo';
import { stageFor } from './stage';
import { seesHandout, type Viewer } from './visibility';

/*
 * PDF-Handouts. Die ganze Datei bekommt ein Spieler nur über ein freigegebenes Handout. Zeigt die
 * SL eine Seite auf der Bühne, sehen Spieler allein das Bild dieser Seite: Der Rest (z. B. eines
 * Abenteuerbands) verlässt den Server nicht. Der Server zeichnet keine PDFs, das Seitenbild lädt
 * der Browser der SL hoch.
 */

export async function savePdfPage(
  dataDir: string,
  row: AssetRow,
  page: number,
  image: Buffer,
): Promise<void> {
  const { data } = await processImage(image);
  await fs.promises.writeFile(assetPath(dataDir, pdfPageFile(row, page)), data);
}

/** Hat der Betrachter ein sichtbares Handout mit dieser PDF? */
function readsPdf(db: Db, row: AssetRow, viewer: Viewer): boolean {
  if (viewer.role === 'gm') return true;
  const rows = db
    .prepare('SELECT * FROM handouts WHERE adventure_id = ? AND asset_id = ?')
    .all(row.adventureId, row.id) as Parameters<typeof toHandout>[0][];
  return rows.map(toHandout).some((h) => seesHandout(viewer, h));
}

export interface PdfAnswer {
  /** Relativ zu `uploads/`. */
  file: string;
  mime: string;
  /** Content-Disposition: PDFs nie im Ursprung des Spieltischs öffnen, nur laden. */
  download?: string;
}

/** Was `/api/assets/:id` für eine PDF liefert (`page=N`, `thumb=1` oder die Datei); null = nichts. */
export function pdfAnswer(
  db: Db,
  row: AssetRow,
  viewer: Viewer,
  stage: Stage | null,
  query: unknown,
): PdfAnswer | null {
  const { page, thumb } = query as Record<string, unknown>;
  const full = readsPdf(db, row, viewer);
  if (page !== undefined) {
    const n = pdfPage.safeParse(Number(page));
    if (!n.success) return null;
    const shown = stageFor(viewer, stage);
    const onStage = shown?.assetId === row.id && shown.page === n.data;
    return full || onStage ? { file: pdfPageFile(row, n.data), mime: 'image/webp' } : null;
  }
  if (!full) return null;
  if (thumb === '1' && row.thumb) return { file: row.thumb, mime: 'image/webp' };
  const name = encodeURIComponent(`${row.name}.pdf`).replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return {
    file: row.file,
    mime: PDF_MIME,
    download: `attachment; filename="handout.pdf"; filename*=UTF-8''${name}`,
  };
}
