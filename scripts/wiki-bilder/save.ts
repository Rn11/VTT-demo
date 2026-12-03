import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Locator, Page } from '@playwright/test';
import sharp from 'sharp';

/** Zielordner der Wiki-Bilder. */
export const BILDER_DIR = join(dirname(fileURLToPath(import.meta.url)), '../../docs/wiki/bilder');

/** Anteil geänderter Pixel, ab dem ein Bild neu geschrieben wird (Uhrzeiten, Würfelzahlen ≈ Rauschen). */
const CHANGE_THRESHOLD = 0.01;
/** Abweichung pro Farbkanal, die noch als gleich gilt (Kantenglättung, Rundung). */
const CHANNEL_TOLERANCE = 24;
const WEBP = { quality: 78, effort: 6, smartSubsample: true } as const;

/** Anteil der Pixel, die sich zwischen zwei Bildern gleicher Größe merklich unterscheiden. */
export async function changedRatio(a: Buffer, b: Buffer): Promise<number> {
  const [ra, rb] = await Promise.all(
    [a, b].map((buf) => sharp(buf).removeAlpha().raw().toBuffer({ resolveWithObject: true })),
  );
  if (ra!.info.width !== rb!.info.width || ra!.info.height !== rb!.info.height) return 1;
  const pa = ra!.data;
  const pb = rb!.data;
  let changed = 0;
  for (let i = 0; i < pa.length; i += 3) {
    if (
      Math.abs(pa[i]! - pb[i]!) > CHANNEL_TOLERANCE ||
      Math.abs(pa[i + 1]! - pb[i + 1]!) > CHANNEL_TOLERANCE ||
      Math.abs(pa[i + 2]! - pb[i + 2]!) > CHANNEL_TOLERANCE
    )
      changed++;
  }
  return changed / (pa.length / 3);
}

/**
 * Fotografiert Seite oder Ausschnitt und legt es als docs/wiki/bilder/<name>.webp ab –
 * nur wenn es sich sichtbar vom vorhandenen Bild unterscheidet (vermeidet Rausch-Commits).
 */
export async function saveShot(
  target: Page | Locator,
  name: string,
  { threshold = CHANGE_THRESHOLD }: { threshold?: number } = {},
): Promise<void> {
  const png = await target.screenshot({ animations: 'disabled', caret: 'hide' });
  const webp = await sharp(png).webp(WEBP).toBuffer();
  const file = join(BILDER_DIR, `${name}.webp`);
  mkdirSync(BILDER_DIR, { recursive: true });
  if (existsSync(file)) {
    const ratio = await changedRatio(readFileSync(file), webp);
    if (ratio < threshold) {
      console.log(`  = ${name}.webp unverändert (${(ratio * 100).toFixed(2)} %)`);
      return;
    }
    console.log(`  ~ ${name}.webp geändert (${(ratio * 100).toFixed(2)} %)`);
  } else {
    console.log(`  + ${name}.webp neu`);
  }
  writeFileSync(file, webp);
}
