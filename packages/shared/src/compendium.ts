import { z } from 'zod';
import type { SheetItem } from './types';

/**
 * Kompendium: durchsuchbare Bibliothek aus Monstern, Gegenständen und Zaubern.
 * Eingebaute Einträge (SRD 5.1, siehe srd.ts) liegen im Code, eigene Einträge der SL in der DB.
 * Monster sind SL-Sache, Gegenstände und Zauber sehen auch Spieler (für ihre Bögen).
 */

export const COMPENDIUM_KINDS = ['monster', 'item', 'spell'] as const;
export type CompendiumKind = (typeof COMPENDIUM_KINDS)[number];

/** Porträts, die der Server im Code malt (siehe portraits.ts). */
export const PORTRAITS = ['monster', 'skeleton', 'npc', 'dwarf', 'hero'] as const;
export type Portrait = (typeof PORTRAITS)[number];

/** Schlüssel der Attribute in Reihenfolge STR, GES, KON, INT, WEI, CHA (wie im D&D-Bogen). */
export const ABILITY_KEYS = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;

export interface MonsterTrait {
  name: string;
  text: string;
}

/** Aktion eines Monsters; `hit` = Angriffsbonus (null = kein Angriffswurf), `damage` = Schadenswurf. */
export interface MonsterAction {
  name: string;
  text: string;
  hit: number | null;
  damage: string;
}

export interface MonsterStats {
  /** Größe und Art, z. B. „Kleiner Humanoide“. */
  type: string;
  alignment: string;
  ac: number;
  hp: number;
  hitDice: string;
  /** Bewegungsrate in Metern (Gehen). */
  speed: number;
  /** Weitere Bewegung, z. B. „Klettern 9 m, Fliegen 24 m“. */
  speedNote: string;
  /** STR, GES, KON, INT, WEI, CHA. */
  abilities: [number, number, number, number, number, number];
  /** Herausforderungsgrad als Text („1/4“, „5“). */
  cr: string;
  /** Rettungswürfe/Fertigkeiten als Bogenfelder, z. B. { perception: 3, stealth: 6 }. */
  bonuses: Record<string, number>;
  senses: string;
  languages: string;
  traits: MonsterTrait[];
  actions: MonsterAction[];
  portrait: Portrait;
}

export interface CompendiumEntry {
  id: string;
  kind: CompendiumKind;
  name: string;
  /** Englischer Name (für die Suche und englische Oberfläche); leer = wie `name`. */
  nameEn: string;
  /** Kurzinfo unter dem Namen, z. B. „Grad 3 · Hervorrufung“ oder „Waffe · 1W8 Hieb“. */
  meta: string;
  text: string;
  /** Würfelausdruck für Gegenstand/Zauber (leer = kein Wurf). */
  roll: string;
  /** Zaubergrad 0–9 (0 = Zaubertrick); sonst null. */
  level: number | null;
  /** Ladungen/Nutzungen (z. B. Zauberstab); null = unbegrenzt. */
  uses: number | null;
  monster: MonsterStats | null;
  /** Eigenes Bild (nur eigene Einträge). */
  assetId: string | null;
  source: 'srd' | 'custom';
}

export const COMPENDIUM_MAX = 1000;

const id = z.string().min(1).max(64);
const short = z.string().trim().max(120);
const dice = z.string().trim().max(200);
const score = z.number().int().min(0).max(30);

export const monsterSchema = z.object({
  type: short,
  alignment: short,
  ac: z.number().int().min(0).max(50),
  hp: z.number().int().min(1).max(99_999),
  hitDice: z.string().trim().max(40),
  speed: z.number().min(0).max(1000),
  speedNote: short,
  abilities: z.tuple([score, score, score, score, score, score]),
  cr: z.string().trim().max(8),
  bonuses: z.record(z.string().max(40), z.number().int().min(-20).max(40)),
  senses: short,
  languages: short,
  traits: z
    .array(z.object({ name: z.string().trim().min(1).max(80), text: z.string().max(2000) }))
    .max(20),
  actions: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(80),
        text: z.string().max(2000),
        hit: z.number().int().min(-20).max(40).nullable(),
        damage: dice,
      }),
    )
    .max(20),
  portrait: z.enum(PORTRAITS),
});

/** Felder eines eigenen Eintrags (ohne id/source). */
export const compendiumDataSchema = z.object({
  kind: z.enum(COMPENDIUM_KINDS),
  name: z.string().trim().min(1).max(80),
  nameEn: z.string().trim().max(80),
  meta: short,
  text: z.string().max(5000),
  roll: dice,
  level: z.number().int().min(0).max(9).nullable(),
  uses: z.number().int().min(0).max(999).nullable(),
  monster: monsterSchema.nullable(),
  assetId: id.nullable(),
});
export type CompendiumData = z.infer<typeof compendiumDataSchema>;

export const compendiumMessages = [
  z.object({ type: z.literal('compendium.create'), entry: compendiumDataSchema }),
  z.object({ type: z.literal('compendium.update'), id, entry: compendiumDataSchema }),
  z.object({ type: z.literal('compendium.delete'), id }),
  /** Monster aus dem Kompendium auf die Karte setzen: Bogen (NSC) + verknüpfte Figur. */
  z.object({
    type: z.literal('compendium.spawn'),
    entryId: id,
    sceneId: id,
    x: z.number().finite().min(-100_000).max(100_000),
    y: z.number().finite().min(-100_000).max(100_000),
    hidden: z.boolean(),
    /** Porträt-Bild (vorher per HTTP angelegt); null = ohne Bild. */
    assetId: id.nullable(),
  }),
] as const;

/** Attributsmodifikator nach D&D: ⌊(Wert − 10) / 2⌋. */
export const abilityMod = (score: number): number => Math.floor((score - 10) / 2);

/** Anzahl Rasterfelder je Größe (aus dem Typ-Text gelesen). */
export function monsterSize(type: string): number {
  const t = type.toLowerCase();
  if (/gargantuan|gigantisch/.test(t)) return 4;
  if (/huge|riesig/.test(t)) return 3;
  if (/large|groß/.test(t)) return 2;
  return 1;
}

/** Monster-Aktionen als Schnellwürfe (Angriff und Schaden je Aktion). */
export function monsterQuickRolls(m: MonsterStats): { label: string; expression: string }[] {
  const out: { label: string; expression: string }[] = [];
  for (const a of m.actions) {
    if (a.hit !== null)
      out.push({
        label: a.name.slice(0, 40),
        expression: a.hit < 0 ? `d20${a.hit}` : `d20+${a.hit}`,
      });
    if (a.damage) out.push({ label: `${a.name.slice(0, 30)} ⚔`, expression: a.damage });
  }
  return out.slice(0, 30);
}

/** Bogenwerte (D&D 5e) für ein Monster. */
export function monsterSheetValues(
  m: MonsterStats,
  crLabel: string,
): Record<string, string | number> {
  const values: Record<string, string | number> = {
    class: `${crLabel} ${m.cr}`,
    species: m.type,
    alignment: m.alignment,
    ac: m.ac,
    speed: m.speed,
    hpMax: m.hp,
    hp: m.hp,
    hitDice: m.hitDice,
    skills: [m.speedNote, m.senses, m.languages].filter(Boolean).join('\n'),
    features: m.traits.map((t) => `${t.name}: ${t.text}`).join('\n\n'),
    attacks: m.actions.map((a) => `${a.name}: ${a.text}`).join('\n\n'),
  };
  ABILITY_KEYS.forEach((k, i) => (values[k] = m.abilities[i]!));
  for (const [k, v] of Object.entries(m.bonuses)) values[k] = v;
  return values;
}

/** Eintrag als Inventar- bzw. Fähigkeitszeile für einen Bogen. */
export function entryToSheetItem(e: CompendiumEntry): SheetItem {
  const note = [e.meta, e.text].filter(Boolean).join(' – ').slice(0, 1000);
  return {
    kind: e.kind === 'item' ? 'item' : 'ability',
    name: e.name.slice(0, 80),
    qty: 1,
    note,
    roll: e.roll,
    uses: e.uses,
    usesMax: e.uses,
  };
}

/** Normalisiert für die Suche: klein, ohne Akzente/Umlaute-Zeichen. */
const fold = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss');

/** Treffer, wenn alle Suchwörter in Name, engl. Name, Kurzinfo oder Typ vorkommen. */
export function matchesQuery(e: CompendiumEntry, query: string): boolean {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const hay = fold(
    [
      e.name,
      e.nameEn,
      e.meta,
      e.monster?.type ?? '',
      e.monster ? `hg ${e.monster.cr} cr ${e.monster.cr}` : '',
    ].join(' '),
  );
  return words.every((w) => hay.includes(w));
}

/** Herausforderungsgrad als Zahl (für Sortierung). */
export function crValue(cr: string): number {
  const [a, b] = cr.split('/');
  const n = Number(a);
  return b ? n / Number(b) : Number.isFinite(n) ? n : 0;
}
