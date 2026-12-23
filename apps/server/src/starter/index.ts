import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import type { z } from 'zod';
import { tokenSvg } from '@vtt/shared';
import type { MapLayout } from '@vtt/shared/mapgen';
import { writeImageFiles } from '../assets';
import { newId, type Db } from '../db';
import { exportSchema, idMap, insertAdventure } from '../exporter';
import { renderLayoutPng } from '../mapbuild';
import type { AssetRow } from '../repo';
import { starterContent, type StarterLang } from './content';
import { PORTRAIT_NAMES } from '../samples';
import { innMap, millMap, shrineMap } from './maps';
import { STARTER_PORTRAITS, sketchSvg, starterPortraitSvg } from './pictures';
import { STARTER_DE } from './text-de';
import { STARTER_EN } from './text-en';

/**
 * Fertiges Einstiegsabenteuer (#180): ein selbst geschriebener Kurzabend für neue Runden. Der Inhalt
 * liegt in derselben Form vor wie ein Export und geht denselben Weg in die Datenbank.
 */

const TEXTS = { de: STARTER_DE, en: STARTER_EN } as const;

/** Porträts der Gegner in den Begegnungen. */
const MONSTERS = ['npc', 'skeleton', 'zombie'] as const;

interface Picture {
  /** Kennung im Inhalt (`content.ts`). */
  key: string;
  name: string;
  png: () => Promise<Buffer>;
}

const svgPng = (svg: string) => (): Promise<Buffer> => sharp(Buffer.from(svg)).png().toBuffer();

/** Geprüfter Inhalt in einer Sprache, noch ohne Bilder. */
export function starterData(lang: StarterLang) {
  const maps = { inn: innMap(), mill: millMap(), shrine: shrineMap() };
  const raw: z.input<typeof exportSchema> = starterContent(TEXTS[lang], lang, maps);
  return { maps, data: exportSchema.parse(raw) };
}

function pictures(lang: StarterLang, maps: Record<'inn' | 'mill' | 'shrine', MapLayout>) {
  const text = TEXTS[lang];
  const names = {
    ...{ host: text.npcs.host, merchant: text.npcs.merchant, miller: text.npcs.miller },
    ...{ fighter: text.heroes.fighter.name, cleric: text.heroes.cleric.name },
    ...{ rogue: text.heroes.rogue.name, wizard: text.heroes.wizard.name },
  };
  return [
    ...(['inn', 'mill', 'shrine'] as const).map((key): Picture => ({
      ...{ key: `map-${key}`, name: text.scenes[key], png: () => renderLayoutPng(maps[key]) },
    })),
    ...STARTER_PORTRAITS.map((key): Picture => ({
      ...{ key: `portrait-${key}`, name: names[key], png: svgPng(starterPortraitSvg(key)) },
    })),
    // Namen wie beim Setzen aus dem Kompendium: Das nimmt vorhandene Porträts wieder.
    ...MONSTERS.map((kind): Picture => ({
      ...{ key: `monster-${kind}`, name: PORTRAIT_NAMES[kind], png: svgPng(tokenSvg(kind)) },
    })),
    { key: 'picture-sketch', name: text.images.sketch, png: svgPng(sketchSvg()) },
  ];
}

/** Legt das Einstiegsabenteuer für diese Spielleitung an und liefert seine ID. */
export async function createStarterAdventure(
  db: Db,
  dataDir: string,
  input: { gmId: string; inviteToken: string; lang: StarterLang },
): Promise<string> {
  const { maps, data } = starterData(input.lang);
  const advId = newId();
  const ids = idMap();
  const dir = path.join(dataDir, 'uploads', advId);
  try {
    // Gleichzeitig: Die drei Karten brauchen zusammen sonst mehrere Sekunden.
    const drawn = await Promise.allSettled(
      pictures(input.lang, maps).map(async ({ key, name, png }): Promise<AssetRow> => {
        const still = await png();
        const row = await writeImageFiles(dataDir, {
          ...{ adventureId: advId, id: newId(), name, still, animation: null },
        });
        ids.remember(key, row.id);
        return row;
      }),
    );
    // Erst wenn alle fertig sind: Sonst schriebe ein Nachzügler in den schon gelöschten Ordner.
    const rows = drawn.map((r) => {
      if (r.status === 'rejected') throw r.reason;
      return r.value;
    });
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
