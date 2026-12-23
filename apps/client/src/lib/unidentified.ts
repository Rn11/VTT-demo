import {
  IDENTIFY_TEMPLATES,
  adventureSystem,
  canStudy,
  canUse,
  catalogItem,
  identifySpell,
  isReady,
  itemStats,
  lootWithStats,
  maskGoods,
  plainName,
  type Character,
  type IdentifyWay,
  type PartyItem,
} from '@vtt/shared';
import { lang, t, type TextKey } from '../i18n';
import { newLocalId } from './localId';
import { useGame } from './store';

export type Goods = Pick<PartyItem, 'name' | 'note' | 'stats'>;
export interface Cover {
  name: string;
  note: string;
}

/** Art laut Name und Kurzinfo; die erste passende gilt (Zauberstab vor Stab). */
const COVERS: readonly [RegExp, TextKey][] = [
  [/schriftrolle|\bscroll\b/i, 'coverScroll'],
  [/trank|elixier|potion|elixir|\böl\b|\boil\b/i, 'coverPotion'],
  [/zauberstab|\bwand\b/i, 'coverWand'],
  [/\bstab\b|\bstecken\b|\bstaff\b|zepter|\brod\b/i, 'coverStaff'],
  [/\bring\b/i, 'coverRing'],
];

/** Vorschlag für den Decknamen: „Langschwert +1“ wird ein Langschwert, sonst zählt nur die Art. */
export function suggestCover({ name, note, stats }: Goods): Cover {
  const base = plainName(name);
  if (base !== name) {
    const plain = catalogItem(base, { lang });
    return { name: base, note: plain && !itemStats(plain).magic ? plain.note : '' };
  }
  const head = note.split(' – ')[0] ?? '';
  const hit = COVERS.find(([re]) => re.test(`${name} ${head}`))?.[1];
  const key = hit ?? (stats?.weapon ? 'coverWeapon' : stats?.armor ? 'coverArmor' : 'coverOther');
  return { name: t(key), note: '' };
}

/** Entwurf (Beute, Belohnung) verdecken; Getipptes bekommt vorher Text und Werte aus dem Kompendium. */
export function maskDraft<T extends Goods & { qty: number }>(row: T, cover: Cover): T {
  const { compendium, characters } = useGame.getState();
  const known = lootWithStats(
    { items: [{ name: row.name.trim(), note: row.note, qty: row.qty, stats: row.stats }] },
    {
      custom: Object.values(compendium),
      system: adventureSystem(Object.values(characters)),
      lang,
    },
  ).items[0]!;
  const { name, note, stats } = known;
  return maskGoods({ ...row, name, note, stats }, { id: newLocalId(), ...cover });
}

export interface WayOption {
  c: Character;
  way: IdentifyWay;
  /** Platz verbraucht oder Zauber nicht vorbereitet. */
  blocked: boolean;
}

/** Womit eigene Charaktere gerade erkennen können. */
export const identifyOptions = (mine: readonly Character[]): WayOption[] =>
  mine
    .filter((c) => IDENTIFY_TEMPLATES.has(c.templateId))
    .flatMap((c) => {
      const spell = identifySpell(c);
      return [
        ...(spell
          ? [
              { c, way: 'spell' as const, blocked: !canUse(c, spell) || !isReady(c, spell) },
              { c, way: 'ritual' as const, blocked: false },
            ]
          : []),
        ...(canStudy(c) ? [{ c, way: 'rest' as const, blocked: false }] : []),
      ];
    });
