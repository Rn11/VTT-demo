import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { DEFAULT_EDITION, tokenSvg, type Edition } from '@vtt/shared';
import type { MapLayout } from '@vtt/shared/mapgen';
import { writeImageFiles } from '../assets';
import { newId, type Db } from '../db';
import { exportSchema, idMap, insertAdventure, type ExportData } from '../exporter';
import { renderLayoutPng } from '../mapbuild';
import type { AssetRow } from '../repo';
import { PORTRAIT_NAMES } from '../samples';
import { bellContent } from './bell/content';
import { bellMaps } from './bell/maps';
import { BELL_PORTRAITS, bellPortraitSvg, bellSketchSvg } from './bell/pictures';
import { BELL_DE } from './bell/text-de';
import { BELL_EN } from './bell/text-en';
import type { StarterLang } from './build';
import { starterContent } from './content';
import { innMap, millMap, shrineMap } from './maps';
import { STARTER_PORTRAITS, sketchSvg, starterPortraitSvg } from './pictures';
import { STARTER_DE } from './text-de';
import { STARTER_EN } from './text-en';

/**
 * Fertige Einstiegsabenteuer (#180, #198): selbst geschriebene Kurzabende für neue Runden. Der Inhalt
 * liegt in derselben Form vor wie ein Export und geht denselben Weg in die Datenbank.
 */

/** `mill` = „Das stille Mühlrad“ (D&D 5e), `bell` = „Die Glocke unter dem Watt“ (Call of Cthulhu). */
export const STARTER_KEYS = ['mill', 'bell'] as const;
export type StarterKey = (typeof STARTER_KEYS)[number];

interface Picture {
  /** Kennung im Inhalt (`content.ts`). */
  key: string;
  name: string;
  png: () => Promise<Buffer>;
}

export interface Starter {
  /** Baupläne nach Kennung der Szene. */
  maps: Readonly<Record<string, MapLayout>>;
  /** Geprüfter Inhalt, noch ohne Bilder. */
  data: ExportData;
  pictures: Picture[];
}

/** Porträts der Gegner in den Begegnungen des Mühlrads. */
const MONSTERS = ['npc', 'skeleton', 'zombie'] as const;

const svgPng = (svg: string) => (): Promise<Buffer> => sharp(Buffer.from(svg)).png().toBuffer();

const mapPictures = <K extends string>(
  maps: Record<K, MapLayout>,
  names: Record<K, string>,
): Picture[] =>
  (Object.keys(maps) as K[]).map((key) => ({
    ...{ key: `map-${key}`, name: names[key], png: () => renderLayoutPng(maps[key]) },
  }));

function mill(lang: StarterLang, edition: Edition): Starter {
  const text = { de: STARTER_DE, en: STARTER_EN }[lang];
  const maps = { inn: innMap(), mill: millMap(), shrine: shrineMap() };
  const names = {
    ...{ host: text.npcs.host, merchant: text.npcs.merchant, miller: text.npcs.miller },
    ...{ fighter: text.heroes.fighter.name, cleric: text.heroes.cleric.name },
    ...{ rogue: text.heroes.rogue.name, wizard: text.heroes.wizard.name },
  };
  return {
    maps,
    data: exportSchema.parse(starterContent(text, lang, maps, edition)),
    pictures: [
      ...mapPictures(maps, text.scenes),
      ...STARTER_PORTRAITS.map((key) => ({
        ...{ key: `portrait-${key}`, name: names[key], png: svgPng(starterPortraitSvg(key)) },
      })),
      // Namen wie beim Setzen aus dem Kompendium: Das nimmt vorhandene Porträts wieder.
      ...MONSTERS.map((kind) => ({
        ...{ key: `monster-${kind}`, name: PORTRAIT_NAMES[kind], png: svgPng(tokenSvg(kind)) },
      })),
      { key: 'picture-sketch', name: text.images.sketch, png: svgPng(sketchSvg()) },
    ],
  };
}

function bell(lang: StarterLang): Starter {
  const text = { de: BELL_DE, en: BELL_EN }[lang];
  const maps = bellMaps();
  const people = text.investigators;
  const names = {
    ...{ ...text.npcs, drowned: text.creatures.drowned.name },
    ...{ doctor: people.doctor.name, journalist: people.journalist.name },
    ...{ mechanic: people.mechanic.name, scholar: people.scholar.name },
  };
  return {
    maps,
    data: exportSchema.parse(bellContent(text, lang, maps)),
    pictures: [
      ...mapPictures(maps, text.scenes),
      ...BELL_PORTRAITS.map((key) => ({
        ...{ key: `portrait-${key}`, name: names[key], png: svgPng(bellPortraitSvg(key)) },
      })),
      { key: 'picture-sketch', name: text.images.sketch, png: svgPng(bellSketchSvg()) },
    ],
  };
}

const STARTERS: Readonly<Record<StarterKey, (lang: StarterLang, edition: Edition) => Starter>> = {
  mill,
  bell,
};

/** Der Regelstand zählt nur für D&D (`mill`). */
export const starterData = (
  key: StarterKey,
  lang: StarterLang,
  edition: Edition = DEFAULT_EDITION,
): Starter => STARTERS[key](lang, edition);

/** Legt ein Einstiegsabenteuer für diese Spielleitung an und liefert seine ID. */
export async function createStarterAdventure(
  db: Db,
  dataDir: string,
  input: {
    gmId: string;
    inviteToken: string;
    key: StarterKey;
    lang: StarterLang;
    edition: Edition;
  },
): Promise<string> {
  const { data, pictures } = starterData(input.key, input.lang, input.edition);
  const advId = newId();
  const ids = idMap();
  const dir = path.join(dataDir, 'uploads', advId);
  try {
    // Gleichzeitig: Die drei Karten brauchen zusammen sonst mehrere Sekunden.
    const drawn = await Promise.allSettled(
      pictures.map(async ({ key, name, png }): Promise<AssetRow> => {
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
