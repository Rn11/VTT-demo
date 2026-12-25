import { mentionsConcentration } from './concentration';
import { BUILD_KINDS, SPELL_CLASSES_MAX, buildSchema, classRefSchema, type Build } from './builds';
import { z } from 'zod';
import type { Edition } from './edition';
import type { ItemSpell, QuickRoll, SheetItem, WeaponAbility } from './types';
import { itemSpellsSchema } from './item-spell-schema';
import { spellSaveOf } from './item-spell-of';
import { parseAttackRange } from './range';
import { SENSES, senseMeters } from './lighting';
import { flyMeters } from './movement';
import { creaturePercentAttack, percentSystem } from './percentWeapons';
import { WEAPON_TEMPLATES, weaponAbilityFromMeta } from './weapons';
import { SAVE_TEMPLATES, parseItemSave, parseSave, saveEffectOf } from './save';
import { parseUsesCost } from './uses';
import { parseRider, type AttackRider } from './attack';
import { parseHitEffect } from './hit-effect';
import { attackRiderSchema } from './rider-schema';
import { armorByName, armorFromMeta } from './armor';
import { magicFromText, type MagicProps } from './magic';
import { SCALE_MAX_LENGTH } from './upcast';
import {
  DAMAGE_TYPES,
  damageTypeSchema,
  defenseSheetValues,
  parseDamageType,
  type DamageType,
} from './damage';

/**
 * Kompendium: durchsuchbare Bibliothek aus Monstern, Gegenständen und Zaubern.
 * Eingebaute Einträge (SRD 5.1, siehe srd.ts) liegen im Code, eigene Einträge der SL in der DB.
 * Monster sind SL-Sache, Gegenstände und Zauber sehen auch Spieler (für ihre Bögen).
 */

/** Bauteile für Charaktere (Klassen, Völker …) gibt es nur als eigene Einträge, siehe builds.ts. */
export const COMPENDIUM_KINDS = ['monster', 'item', 'spell', ...BUILD_KINDS] as const;
export type CompendiumKind = (typeof COMPENDIUM_KINDS)[number];

/** Porträts, die der Server im Code malt (siehe portraits.ts). */
export const PORTRAITS = [
  'monster',
  'skeleton',
  'npc',
  'dwarf',
  'hero',
  'beast',
  'dragon',
  'ooze',
  'zombie',
  'horror',
  'agent',
] as const;
export type Portrait = (typeof PORTRAITS)[number];

/** Spielsysteme im Kompendium (= IDs der Bogenvorlagen, siehe sheets.ts). */
export const COMPENDIUM_SYSTEMS = [
  'dnd5e',
  'coc7',
  'deltagreen',
  'shadowdark',
  'morkborg',
] as const;
export type CompendiumSystem = (typeof COMPENDIUM_SYSTEMS)[number];

/** Angriff einer Kreatur anderer Systeme; `skill` = Prozentwert (CoC/DG) bzw. Angriffsbonus (Shadowdark); Mörk Borg ohne. */
export interface CreatureAttack {
  name: string;
  text: string;
  skill: number | null;
  damage: string;
}

/** Kreatur für CoC, Delta Green, Shadowdark: Werte direkt im Format der Bogenvorlage des Systems. */
export interface CreatureStats {
  /** Bogenwerte (Schlüssel der Vorlage `system`). */
  values: Record<string, string | number>;
  attacks: CreatureAttack[];
  portrait: Portrait;
  /** Rasterfelder der Figur (1–4). */
  size: number;
}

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
  /** Zusatzwirkung bei Treffer (im Editor eingestellt); fehlt = aus dem Text gelesen. */
  onHit?: AttackRider;
  /** Kosten im Kampf statt der Aktion (nur Aktionen mit Rettungswurf); `free` = zählt nicht. */
  cost?: 'bonus' | 'free';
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
  /** Resistenzen, Immunitäten, Verwundbarkeiten gegen Schadensarten. */
  resist?: DamageType[];
  immune?: DamageType[];
  vulnerable?: DamageType[];
}

export interface CompendiumEntry {
  id: string;
  kind: CompendiumKind;
  name: string;
  /** Englischer Name (für die Suche und englische Oberfläche); leer = wie `name`. */
  nameEn: string;
  /** Frühere Namen, nur für die Suche. */
  aliases?: readonly string[];
  /** Kurzinfo unter dem Namen, z. B. „Grad 3 · Hervorrufung“ oder „Waffe · 1W8 Hieb“. */
  meta: string;
  text: string;
  /** Würfelausdruck für Gegenstand/Zauber (leer = kein Wurf). */
  roll: string;
  /** Zaubergrad 0–9 (0 = Zaubertrick); sonst null. */
  level: number | null;
  /** Zauber: Würfel je höherem Grad bzw. (Zaubertrick) je Stufe 5/11/17; fehlt = skaliert nicht. */
  scale?: string;
  /** Zauber mit Konzentration; fehlt = aus der Kurzinfo („Konzentration“) abgeleitet. */
  concentration?: boolean;
  /** Ladungen/Nutzungen (z. B. Zauberstab); null = unbegrenzt. */
  uses: number | null;
  /** Eigener Zauber (D&D 5e): Klassen, auf deren Liste er steht (class-spells.ts). */
  classes?: string[];
  /** Gegenstand (D&D 5e): Zauber mit eigenen Kosten in Ladungen. */
  spells?: ItemSpell[];
  monster: MonsterStats | null;
  /** Spielsystem; Monster mit `monster`-Werten sind immer D&D 5e. */
  system: CompendiumSystem;
  /** Kreatur anderer Systeme (statt `monster`). */
  creature: CreatureStats | null;
  /** Eigene Klasse, Unterklasse, Volk oder Hintergrund (gleiche Art wie `kind`). */
  build?: Build;
  /** D&D 5e: gilt nur in diesem Regelstand; fehlt = in beiden. */
  edition?: Edition;
  /** Eigenes Bild (nur eigene Einträge). */
  assetId: string | null;
  /** srd = SRD 5.1, builtin = eigene eingebaute Inhalte (andere Systeme), custom = SL. */
  source: 'srd' | 'builtin' | 'custom';
}

export const COMPENDIUM_MAX = 1000;

const id = z.string().min(1).max(64);
const short = z.string().trim().max(120);
const dice = z.string().trim().max(200);
const score = z.number().int().min(0).max(30);

const damageTypeList = z.array(damageTypeSchema).max(DAMAGE_TYPES.length).optional();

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
        onHit: attackRiderSchema.optional(),
      }),
    )
    .max(20),
  portrait: z.enum(PORTRAITS),
  resist: damageTypeList,
  immune: damageTypeList,
  vulnerable: damageTypeList,
});

export const creatureSchema = z.object({
  values: z
    .record(z.string().max(40), z.union([z.string().max(5000), z.number().finite()]))
    .refine((v) => Object.keys(v).length <= 60, 'too many values'),
  attacks: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(80),
        text: z.string().max(2000),
        skill: z.number().int().min(-20).max(200).nullable(),
        damage: dice,
      }),
    )
    .max(20),
  portrait: z.enum(PORTRAITS),
  size: z.number().int().min(1).max(4),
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
  scale: z.string().trim().max(SCALE_MAX_LENGTH).optional(),
  concentration: z.boolean().optional(),
  classes: z.array(classRefSchema).max(SPELL_CLASSES_MAX).optional(),
  uses: z.number().int().min(0).max(999).nullable(),
  spells: itemSpellsSchema.optional(),
  monster: monsterSchema.nullable(),
  system: z.enum(COMPENDIUM_SYSTEMS).default('dnd5e'),
  creature: creatureSchema.nullable().default(null),
  assetId: id.nullable(),
  build: buildSchema.optional(),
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
    /** Sprache der Oberfläche: Bogen bekommt englische Texte (eingebaute Einträge). */
    lang: z.enum(['de', 'en']).optional(),
    /** TP aus den Trefferwürfeln statt Durchschnitt. */
    rollHp: z.boolean().optional(),
  }),
  /** Zauber aus dem Merkmal „Zauberwirken“ eines vorhandenen Monsterbogens übernehmen (nur SL). */
  z.object({
    type: z.literal('compendium.spells'),
    characterId: id,
    lang: z.enum(['de', 'en']).optional(),
  }),
  /**
   * Gegenstand/Zauber in einen Bogen legen (Ziehen aufs Kompendium-Ziel): Bogen direkt oder über
   * die verknüpfte Figur. Spieler nur in eigene Bögen (Server prüft), Monster gehen nicht.
   */
  z.object({
    type: z.literal('compendium.give'),
    entryId: id,
    /** Zauber als Schriftrolle statt als eigenen Zauber. */
    scroll: z.boolean().optional(),
    target: z.discriminatedUnion('kind', [
      z.object({ kind: z.literal('character'), id }),
      z.object({ kind: z.literal('token'), id }),
    ]),
    lang: z.enum(['de', 'en']).optional(),
  }),
] as const;

/** Attributsmodifikator nach D&D: ⌊(Wert − 10) / 2⌋. */
export const abilityMod = (score: number): number => Math.floor((score - 10) / 2);

/** Anzahl Rasterfelder je Größe (aus dem Typ-Text gelesen). */
export function monsterSize(type: string): number {
  const t = type.toLowerCase();
  if (/gargantuan|gigantisch/.test(t)) return 4;
  if (/huge|riesig/.test(t)) return 3;
  // „Mittelgroß“ enthält „groß“, belegt aber nur ein Feld.
  if (/large|groß/.test(t) && !t.includes('mittelgroß')) return 2;
  return 1;
}

/** SG in Klammern („Rettungswurf auf ST (SG 19)“): Die Folge sagt die SL an, kein eigener Knopf. */
const SAVE_ASIDE = /\((?:SG|DC) \d/;

/** Ausdruck eines Schnellwurfs, der nur einen Rettungswurf verlangt. */
export const NO_DAMAGE = '0';

/** Monster-Aktionen als Schnellwürfe (Angriff und Schaden je Aktion). */
export function monsterQuickRolls(m: MonsterStats): QuickRoll[] {
  const out: QuickRoll[] = [];
  for (const a of m.actions) {
    if (a.hit !== null) {
      // Zusatzwirkung bei Treffer (Ghul-Klaue lähmt, Wolfsbiss wirft um, Giftbiss).
      const onHit = a.onHit ?? parseRider(a.text);
      const hitEffect = parseHitEffect(a.text);
      const range = parseAttackRange(a.text);
      out.push({
        label: a.name.slice(0, 40),
        expression: a.hit < 0 ? `d20${a.hit}` : `d20+${a.hit}`,
        cost: 'attack',
        ...(onHit ? { onHit } : {}),
        ...(hitEffect ? { hitEffect } : {}),
        ...(range ? { range } : {}),
      });
    }
    // Ohne Angriffswurf mit Rettungswurf (Feuerball, Odem): Schaden samt SG.
    const save = a.hit === null ? parseSave(a.text) : null;
    const cost = a.cost === 'free' ? {} : { cost: a.cost ?? ('action' as const) };
    if (!a.damage) {
      // Furchterregende Präsenz, Schlafodem: nur Rettungswurf.
      if (save?.dc && !SAVE_ASIDE.test(a.text))
        out.push({ label: a.name.slice(0, 40), expression: NO_DAMAGE, save, ...cost });
      continue;
    }
    const damageType = parseDamageType(a.text);
    out.push({
      // Platz für „(Aufladung 5–6)“ am Ende: ohne sie ginge die Aufladung verloren.
      label: `${a.name.slice(0, 38)} ⚔`,
      expression: a.damage,
      ...(save?.dc ? { save, ...cost } : {}),
      ...(damageType ? { damageType } : {}),
    });
  }
  return out.slice(0, 30);
}

/** Würfelausdruck und Anzeige des Angriffswurfs einer Kreatur je System. */
export function creatureAttackRoll(
  system: CompendiumSystem,
  skill: number,
): { expression: string; label: string } {
  if (system === 'shadowdark' || system === 'morkborg')
    return {
      expression: skill < 0 ? `d20${skill}` : `d20+${skill}`,
      label: skill < 0 ? `${skill}` : `+${skill}`,
    };
  return { expression: 'd100', label: `${skill} %` };
}

/** Kreatur-Angriffe als Schnellwürfe. */
export function creatureQuickRolls(system: CompendiumSystem, c: CreatureStats): QuickRoll[] {
  const out: QuickRoll[] = [];
  for (const a of c.attacks) {
    if (a.skill !== null) {
      const r = creatureAttackRoll(system, a.skill);
      out.push({
        label: `${a.name.slice(0, 30)} (${r.label})`,
        expression: r.expression,
        ...(percentSystem(system)
          ? { percent: creaturePercentAttack(a.name, a.text, a.skill) }
          : {}),
      });
    }
    if (a.damage) out.push({ label: `${a.name.slice(0, 30)} ⚔`, expression: a.damage });
  }
  return out.slice(0, 30);
}

/** Porträt eines Eintrags (Monster oder Kreatur), sonst null. */
export const entryPortrait = (e: CompendiumEntry): Portrait | null =>
  e.monster?.portrait ?? e.creature?.portrait ?? null;

/** Bogenwerte (D&D 5e) für ein Monster. */
export function monsterSheetValues(
  m: MonsterStats,
  crLabel: string,
  lang: 'de' | 'en' = 'de',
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
    skills: [m.speedNote, m.senses].filter(Boolean).join('\n'),
    ...(m.languages ? { languages: m.languages } : {}),
    features: m.traits.map((t) => `${t.name}: ${t.text}`).join('\n\n'),
    attacks: m.actions.map((a) => `${a.name}: ${a.text}`).join('\n\n'),
  };
  const fly = flyMeters(m.speedNote);
  if (fly > 0) values['flySpeed'] = fly;
  for (const sense of SENSES) {
    const meters = senseMeters(m.senses, sense);
    if (meters > 0) values[sense] = meters;
  }
  ABILITY_KEYS.forEach((k, i) => (values[k] = m.abilities[i]!));
  for (const [k, v] of Object.entries(m.bonuses)) values[k] = v;
  return { ...values, ...defenseSheetValues(m, lang) };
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
    ...(e.kind === 'item' && e.roll && Object.hasOwn(WEAPON_TEMPLATES, e.system)
      ? optionalWeapon(weaponAbilityFromMeta(e.meta))
      : {}),
    ...(e.kind === 'spell' && SAVE_TEMPLATES.has(e.system) ? spellSaveOf(e.text) : {}),
    ...(e.kind === 'spell' && e.level !== null ? { level: e.level } : {}),
    ...(e.kind === 'spell' && e.level !== null && e.scale ? { scale: e.scale } : {}),
    ...itemRules(e),
    ...(entryConcentration(e) ? { concentration: true } : {}),
    ...entryDamageType(e),
    ...entryArmor(e),
    ...entryMagic(e),
    ...(e.kind === 'item' && e.spells?.length ? { spells: e.spells } : {}),
  };
}

/** Gegenstand (D&D 5e): Rettungswurf der Ziele samt SG und Ladungen je Einsatz aus dem Text. */
function itemRules(e: CompendiumEntry): Pick<SheetItem, 'save' | 'usesCost'> {
  if (e.kind !== 'item' || !SAVE_TEMPLATES.has(e.system)) return {};
  // Stäbe: SG und Kosten stehen an jedem Zauber selbst.
  if (e.spells?.length) return {};
  const s = parseItemSave(e.text);
  const usesCost = e.uses !== null ? parseUsesCost(e.text) : undefined;
  return {
    ...(s
      ? {
          save: {
            ...{ ability: s.ability, half: s.half },
            ...(s.dc ? { dc: s.dc } : {}),
            ...saveEffectOf(s),
          },
        }
      : {}),
    ...(usesCost ? { usesCost } : {}),
  };
}

/** Magie aus Kurzinfo/Text (nur D&D-5e-Gegenstände); Rüstung/Schild tragen ihren Bonus selbst. */
function entryMagic(e: CompendiumEntry): { magic?: MagicProps } {
  if (e.kind !== 'item' || e.system !== 'dnd5e') return {};
  const found = magicFromText(e.meta, e.text);
  if (!found) return {};
  const { ac: _ac, noArmor: _no, ...rest } = found;
  const magic = entryArmor(e).armor ? rest : found;
  return Object.keys(magic).length ? { magic } : {};
}

/** Rüstung/Schild aus Name bzw. Kurzinfo (D&D 5e; Shadowdark nur am Namen). */
function entryArmor(e: CompendiumEntry): Pick<SheetItem, 'armor'> {
  if (e.kind !== 'item') return {};
  if (e.system === 'shadowdark') {
    const sd = armorByName(e.nameEn, e.system) ?? armorByName(e.name, e.system);
    return sd ? { armor: sd } : {};
  }
  if (e.system !== 'dnd5e') return {};
  const armor =
    armorByName(e.nameEn) ?? armorByName(e.name) ?? armorFromMeta(`${e.meta} · ${e.text}`);
  return armor ? { armor } : {};
}

/** Schadensart aus Kurzinfo/Text (nur Einträge mit Würfel, nur D&D 5e). */
function entryDamageType(e: CompendiumEntry): Pick<SheetItem, 'damageType'> {
  if (!e.roll || e.system !== 'dnd5e') return {};
  const type = parseDamageType(`${e.text} ${e.meta}`);
  return type ? { damageType: type } : {};
}

/** Zauber mit Konzentration: eigenes Flag, sonst Kurzinfo („Konzentration“). */
export function entryConcentration(
  e: Pick<CompendiumEntry, 'kind' | 'meta' | 'concentration'>,
): boolean {
  if (e.kind !== 'spell') return false;
  return e.concentration ?? mentionsConcentration(e.meta);
}

/** Höchstanzahl eines Gegenstands in einer Zeile. */
const QTY_MAX = 99_999;

/** Eintrag zum Inventar hinzufügen: gleicher Gegenstand erhöht die Anzahl, sonst neue Zeile. */
export const addEntryToItems = (items: readonly SheetItem[], e: CompendiumEntry): SheetItem[] =>
  addToItems(items, entryToSheetItem(e));

/** Wie `addEntryToItems` mit fertiger Bogenzeile (Schriftrolle). */
export function addToItems(items: readonly SheetItem[], add: SheetItem): SheetItem[] {
  const same = items.findIndex(
    (i) => i.kind === 'item' && add.kind === 'item' && i.name === add.name && !i.secret,
  );
  return same >= 0
    ? items.map((i, j) => (j === same ? { ...i, qty: Math.min(i.qty + 1, QTY_MAX) } : i))
    : [...items, add];
}

const optionalWeapon = (w: WeaponAbility | undefined): { weapon?: WeaponAbility } =>
  w ? { weapon: w } : {};

/** Normalisiert für die Suche: klein, ohne Akzente/Umlaute-Zeichen. */
export const fold = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss');

/** Treffer, wenn alle Suchwörter in Name, engl. Name, Kurzinfo oder Typ vorkommen. */
export function matchesQuery(e: CompendiumEntry, query: string): boolean {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const hay = fold(
    [
      e.name,
      e.nameEn,
      ...(e.aliases ?? []),
      e.meta,
      e.monster?.type ?? '',
      e.monster ? `hg ${e.monster.cr} cr ${e.monster.cr}` : '',
    ].join(' '),
  );
  return words.every((w) => hay.includes(w));
}

/** Rang eines Treffers: 0 = genau dieser Name, 1 = am Wortanfang im Namen („Lich“ vor „Irrlicht“), 2 = sonst. */
export function nameRank(name: string, query: string): number {
  const q = fold(query).trim();
  const n = fold(name);
  if (!q || n === q) return 0;
  return ` ${n}`.includes(` ${q}`) ? 1 : 2;
}

/** Herausforderungsgrad als Zahl (für Sortierung). */
export function crValue(cr: string): number {
  const [a, b] = cr.split('/');
  const n = Number(a);
  return b ? n / Number(b) : Number.isFinite(n) ? n : 0;
}

/**
 * Spielsystem des Abenteuers, abgeleitet aus den Bogenvorlagen der Charaktere: häufigste
 * Kompendium-Vorlage, Spielercharaktere zählen vor SL-Bögen (Monster sind immer D&D-Bögen).
 * Keine passende Vorlage → null.
 */
export function adventureSystem(
  characters: readonly { templateId: string; ownerPlayerId: string | null }[],
): CompendiumSystem | null {
  const count = (list: readonly { templateId: string }[]) => {
    const n = new Map<CompendiumSystem, number>();
    for (const c of list) {
      const s = COMPENDIUM_SYSTEMS.find((x) => x === c.templateId);
      if (s) n.set(s, (n.get(s) ?? 0) + 1);
    }
    let best: CompendiumSystem | null = null;
    for (const [s, k] of n) if (!best || k > n.get(best)!) best = s;
    return best;
  };
  return count(characters.filter((c) => c.ownerPlayerId !== null)) ?? count(characters);
}
