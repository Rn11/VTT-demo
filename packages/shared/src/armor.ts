import { z } from 'zod';
import type { Character, SheetItem } from './types';
import { abilityModifier, fieldNumber } from './sheets';
import { parseClasses, subclassData, subclassOf, type ClassPart } from './levelup';
import { slotKey, spellSlots } from './uses';
import { isReady } from './prep-flags';
import { sheetEdition, type Edition } from './edition';
import { hasOwnRule } from './own-rules';
import { DEFENSE_STYLE_AC, hasStyle } from './fighting-styles';
import { magicActive, magicEffects, magicOf, magicValues, type MagicSource } from './magic';

/**
 * Rüstungsklasse aus angelegter Ausrüstung (D&D 5e, SRD 5.1): Rüstung + GES (leicht voll,
 * mittelschwer max. +2, schwer ohne), Schild +2, ohne Rüstung Ungerüstete Verteidigung
 * (Barbar 10 + GES + KON, Mönch 10 + GES + WEI ohne Schild, Drachenblut 13 + GES).
 * Shadowdark: eigene Rüstungsliste, GES voll außer bei Plattenpanzer, keine Stärke-Hürde,
 * Nachteil auf Heimlichkeit/Schwimmen, Talent-Bonus über das Bogenfeld `acBonus`.
 * Automatik nur mit `acAuto` im Bogen; wer die RK selbst einträgt, schaltet sie ab.
 */

export const ARMOR_CATEGORIES = ['light', 'medium', 'heavy', 'shield'] as const;
export type ArmorCategory = (typeof ARMOR_CATEGORIES)[number];

/** Rüstungswerte eines Gegenstands; bei Schilden ist `base` der Bonus. */
export interface ArmorStats {
  category: ArmorCategory;
  base: number;
  /** Mindest-Stärke (schwere Rüstung), sonst −3 m Bewegung. */
  str?: number;
  /** Nachteil auf Heimlichkeit. */
  stealth?: boolean;
  /** Shadowdark: Nachteil auf Schwimmen (`dis`) bzw. Schwimmen unmöglich (`no`). */
  swim?: SwimPenalty;
}

export const SWIM_PENALTIES = ['dis', 'no'] as const;
export type SwimPenalty = (typeof SWIM_PENALTIES)[number];

export const ARMOR_BASE_MAX = 30;
export const armorStatsSchema = z.object({
  category: z.enum(ARMOR_CATEGORIES),
  base: z.number().int().min(0).max(ARMOR_BASE_MAX),
  str: z.number().int().min(1).max(30).optional(),
  stealth: z.boolean().optional(),
  swim: z.enum(SWIM_PENALTIES).optional(),
});

/** Vorlagen mit Rüstungsautomatik. */
export const ARMOR_TEMPLATES: ReadonlySet<string> = new Set(['dnd5e', 'shadowdark']);
const SHADOWDARK = 'shadowdark';
const isSd = (templateId?: string) => templateId === SHADOWDARK;
/** Bewegungsabzug bei zu geringer Stärke (10 Fuß). */
export const ARMOR_STR_SPEED_PENALTY_M = 3;
const MEDIUM_DEX_MAX = 2;
const UNARMORED_BASE = 10;
const DRACONIC_BASE = 13;

type Row = readonly [de: string, en: string, stats: ArmorStats];
const a = (category: ArmorCategory, base: number, str?: number, stealth?: boolean): ArmorStats => ({
  category,
  base,
  ...(str ? { str } : {}),
  ...(stealth ? { stealth } : {}),
});

/** SRD-5.1-Rüstungen (Namen wie im Kompendium). */
export const SRD_ARMOR: readonly Row[] = [
  ['Gepolsterte Rüstung', 'Padded Armor', a('light', 11, undefined, true)],
  ['Lederrüstung', 'Leather Armor', a('light', 11)],
  ['Beschlagenes Leder', 'Studded Leather', a('light', 12)],
  ['Fellrüstung', 'Hide Armor', a('medium', 12)],
  ['Kettenhemd', 'Chain Shirt', a('medium', 13)],
  ['Schuppenpanzer', 'Scale Mail', a('medium', 14, undefined, true)],
  ['Brustplatte', 'Breastplate', a('medium', 14)],
  ['Halbplattenpanzer', 'Half Plate', a('medium', 15, undefined, true)],
  ['Ringpanzer', 'Ring Mail', a('heavy', 14, undefined, true)],
  ['Kettenpanzer', 'Chain Mail', a('heavy', 16, 13, true)],
  ['Schienenpanzer', 'Splint', a('heavy', 17, 15, true)],
  ['Plattenpanzer', 'Plate', a('heavy', 18, 15, true)],
  ['Schild', 'Shield', a('shield', 2)],
];

const sd = (category: ArmorCategory, base: number, stealth?: boolean, swim?: SwimPenalty) => ({
  ...a(category, base, undefined, stealth),
  ...(swim ? { swim } : {}),
});

/**
 * Shadowdark-Rüstungen (nur Spielwerte, Namen eigene Übersetzung). Kategorie steuert nur
 * Schild/Körper und GES (schwer = ohne GES); Mithril hebt die Nachteile auf.
 */
export const SD_ARMOR: readonly Row[] = [
  ['Lederrüstung', 'Leather armor', sd('light', 11)],
  ['Kettenhemd', 'Chainmail', sd('medium', 13, true, 'dis')],
  ['Plattenpanzer', 'Plate mail', sd('heavy', 15, true, 'no')],
  ['Schild', 'Shield', sd('shield', 2)],
];
/** Mithril-Variante („Mithril-Kettenhemd“, „Mithral chainmail“): ohne Nachteile. */
const MITHRAL = /^(mithril|mithral)[-\s]+/i;

const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ß/g, 'ss')
    .replace(/\s+/g, ' ')
    .trim();

const byName = (rows: readonly Row[]) =>
  new Map<string, ArmorStats>(
    rows.flatMap(([de, en, s]) => [
      [fold(de), s],
      [fold(en), s],
      [fold(en.replace(/ (armor|mail)$/i, '')), s],
    ]),
  );
const BY_NAME = byName(SRD_ARMOR);
const SD_BY_NAME = byName(SD_ARMOR);
const MAGIC_BONUS_MAX = 3;

/** Shadowdark-Rüstung am Namen (Mithril ohne Heimlichkeits-/Schwimm-Nachteil). */
function sdArmorByName(name: string): ArmorStats | null {
  const plain = name.replace(MITHRAL, '');
  const stats = SD_BY_NAME.get(fold(plain));
  if (!stats || plain === name) return stats ?? null;
  return { category: stats.category, base: stats.base };
}

/**
 * Rüstung am Namen erkennen (SRD bzw. Shadowdark je Vorlage), auch mit magischem Bonus
 * („Plattenpanzer +1“).
 */
export function armorByName(name: string, templateId?: string): ArmorStats | null {
  const m = /^(.*?)\s*\+([1-3])$/.exec(name.trim());
  const plain = m ? m[1]! : name.trim();
  const stats = isSd(templateId) ? sdArmorByName(plain) : (BY_NAME.get(fold(plain)) ?? null);
  if (!stats) return null;
  const bonus = m ? Math.min(Number(m[2]), MAGIC_BONUS_MAX) : 0;
  return bonus ? { ...stats, base: stats.base + bonus } : stats;
}

/** Kurzinfo eines Kompendium-Eintrags lesen: „Mittelschwere Rüstung · RK 14 + GE (max. 2)“, „Schild · +2 RK“. */
export function armorFromMeta(meta: string): ArmorStats | null {
  const shield = /^(schild|shield)\b.*?\+(\d+)\s*(rk|ac)\b/i.exec(meta);
  if (shield) return { category: 'shield', base: Number(shield[2]) };
  const m =
    /^(leichte|mittelschwere|schwere|light|medium|heavy)\s+(rüstung|armor)\s*·\s*(?:rk|ac)\s*(\d+)/i.exec(
      meta,
    );
  if (!m) return null;
  const word = m[1]!.toLowerCase();
  const category: ArmorCategory =
    word === 'leichte' || word === 'light'
      ? 'light'
      : word === 'schwere' || word === 'heavy'
        ? 'heavy'
        : 'medium';
  const str = /\b(?:st|str)\s*(\d+)/i.exec(meta.slice(m[0].length));
  const stealth = /heimlichkeit|stealth/i.test(meta);
  return a(category, Number(m[3]), str ? Number(str[1]) : undefined, stealth);
}

/** Rüstungswerte eines Bogen-Gegenstands: eigene Angabe, sonst Name (SRD bzw. Shadowdark). */
export const armorOf = (it: SheetItem, templateId?: string): ArmorStats | null =>
  it.kind === 'item' ? (it.armor ?? armorByName(it.name, templateId)) : null;

const isShield = (s: ArmorStats) => s.category === 'shield';

/**
 * Gegenstand an-/ablegen. Anlegen legt andere Rüstungen bzw. Schilde ab
 * (nur eine Rüstung und ein Schild zugleich).
 */
export function equipItem(
  items: readonly SheetItem[],
  index: number,
  on: boolean,
  templateId?: string,
): SheetItem[] {
  const target = items[index];
  const stats = target && armorOf(target, templateId);
  return items.map((it, i) => {
    if (i === index) return on ? { ...it, equipped: true } : withoutEquipped(it);
    const other = armorOf(it, templateId);
    if (on && stats && other && it.equipped && isShield(other) === isShield(stats))
      return withoutEquipped(it);
    return it;
  });
}

function withoutEquipped(it: SheetItem): SheetItem {
  const { equipped: _drop, ...rest } = it;
  return rest;
}

type Sheet = Pick<Character, 'templateId' | 'values' | 'items'>;
type Values = Character['values'];

export type UnarmoredKind = 'base' | 'barbarian' | 'monk' | 'draconic' | 'mageArmor' | 'arcaneSkin';

/**
 * Bogenmerker „Magierrüstung wirkt“ (13 + GES ohne Rüstung, Schild erlaubt);
 * in Shadowdark „Arkane Haut“ (14 + GES ohne Rüstung).
 */
export const MAGE_ARMOR_KEY = 'mageArmor';
const MAGE_ARMOR_BASE = 13;
const ARCANE_SKIN_BASE = 14;

export interface AcBreakdown {
  ac: number;
  /** Angelegte Rüstung mit angerechnetem GES-Modifikator. */
  armor: { name: string; base: number; dex: number } | null;
  shield: { name: string; bonus: number } | null;
  /** Ohne Rüstung: welche Formel. */
  unarmored: UnarmoredKind | null;
  /** Zu geringe Stärke für die Rüstung: geforderter Wert. */
  strNeed: number | null;
  stealthDis: boolean;
  /** Shadowdark: Schwimmen mit Nachteil bzw. unmöglich. */
  swim: SwimPenalty | null;
  /** Shadowdark: RK-Bonus aus Talenten (Bogenfeld `acBonus`). */
  bonus: number;
  /** Kampfstil „Verteidigung“: +1 RK in Rüstung (schon in `ac`). */
  defenseStyle?: number;
  /** RK-Boni magischer Gegenstände (Schutzring, Schutzumhang, Armschienen). */
  magic: MagicSource[];
}

const DEFAULT_SCORE = 10;
const mod = (values: Values, k: string) => abilityModifier(fieldNumber(values[k]) ?? DEFAULT_SCORE);

/** Bogenfeld für sonstige RK-Boni (Shadowdark-Talente). */
export const AC_BONUS_KEY = 'acBonus';

function equipped(items: readonly SheetItem[], shield: boolean, templateId?: string) {
  let best: { it: SheetItem; s: ArmorStats } | null = null;
  for (const it of items) {
    const s = it.equipped ? armorOf(it, templateId) : null;
    if (s && isShield(s) === shield && (!best || s.base > best.s.base)) best = { it, s };
  }
  return best;
}

function dexPart(category: ArmorCategory, dex: number, templateId?: string): number {
  if (category === 'heavy') return 0;
  return category === 'medium' && !isSd(templateId) ? Math.min(dex, MEDIUM_DEX_MAX) : dex;
}

const draconicBase = (values: Values, edition: Edition): number =>
  edition === '2024' ? UNARMORED_BASE + mod(values, 'cha') : DRACONIC_BASE;

/** Drakonische Widerstandskraft: 13 + GE, „Drakonische Zauberei“ (2024) 10 + GE + CH. */
function draconicAc(values: Values, part: ClassPart): { kind: UnarmoredKind; ac: number }[] {
  const sub = subclassOf(part);
  if (sub.kind !== 'srd') return [];
  const charisma = subclassData('2024', 'sorcerer').match.test(sub.name);
  const base = draconicBase(values, charisma ? '2024' : '2014');
  return [{ kind: 'draconic', ac: base + mod(values, 'dex') }];
}

/** Ungerüstete Verteidigung: beste Formel der Klassen (Mönch nur ohne Schild). */
function unarmored(
  values: Values,
  withShield: boolean,
  templateId?: string,
): { kind: UnarmoredKind; ac: number } {
  const dex = mod(values, 'dex');
  const options: { kind: UnarmoredKind; ac: number }[] = [
    { kind: 'base', ac: UNARMORED_BASE + dex },
  ];
  const mage = values[MAGE_ARMOR_KEY] === true;
  if (isSd(templateId)) {
    if (mage) options.push({ kind: 'arcaneSkin', ac: ARCANE_SKIN_BASE + dex });
    return options.reduce((x, y) => (y.ac > x.ac ? y : x));
  }
  if (mage) options.push({ kind: 'mageArmor', ac: MAGE_ARMOR_BASE + dex });
  for (const part of parseClasses(String(values['class'] ?? ''))) {
    if (part.key === 'barbarian')
      options.push({ kind: 'barbarian', ac: UNARMORED_BASE + dex + mod(values, 'con') });
    if (part.key === 'monk' && !withShield)
      options.push({ kind: 'monk', ac: UNARMORED_BASE + dex + mod(values, 'wis') });
    if (part.key === 'sorcerer') options.push(...draconicAc(values, part));
  }
  if (hasOwnRule(values, 'unarmoredCon'))
    options.push({ kind: 'barbarian', ac: UNARMORED_BASE + dex + mod(values, 'con') });
  if (hasOwnRule(values, 'unarmoredWis') && !withShield)
    options.push({ kind: 'monk', ac: UNARMORED_BASE + dex + mod(values, 'wis') });
  if (hasOwnRule(values, 'draconicArmor'))
    options.push({ kind: 'draconic', ac: draconicBase(values, sheetEdition({ values })) + dex });
  return options.reduce((x, y) => (y.ac > x.ac ? y : x));
}

/** Rüstungsklasse aus Bogenwerten und angelegten Gegenständen. */
export function computeAc(
  sheet: Pick<Sheet, 'values' | 'items'> & { templateId?: string },
): AcBreakdown {
  const tpl = sheet.templateId;
  const c = { ...sheet, values: magicValues({ templateId: 'dnd5e', ...sheet }) };
  const body = equipped(c.items, false, tpl);
  const shieldItem = equipped(c.items, true, tpl);
  const shield = shieldItem ? { name: shieldItem.it.name, bonus: shieldItem.s.base } : null;
  const magic = magicEffects(c.items.filter((it) => !armorOf(it, tpl)))
    .ac.filter((m) => !m.noArmor || (!body && !shield))
    .map(({ name, bonus }) => ({ name, bonus }));
  const extra = isSd(tpl) ? (fieldNumber(c.values[AC_BONUS_KEY]) ?? 0) : 0;
  const bonus = (shield?.bonus ?? 0) + magic.reduce((s, m) => s + m.bonus, 0) + extra;
  if (!body) {
    const u = unarmored(c.values, shield !== null, tpl);
    return {
      magic,
      ac: u.ac + bonus,
      armor: null,
      shield,
      unarmored: u.kind,
      strNeed: null,
      stealthDis: false,
      swim: null,
      bonus: extra,
    };
  }
  const dex = dexPart(body.s.category, mod(c.values, 'dex'), tpl);
  const str = fieldNumber(c.values['str']) ?? DEFAULT_SCORE;
  const style = !isSd(tpl) && hasStyle(sheet, 'defense') ? DEFENSE_STYLE_AC : 0;
  return {
    magic,
    ac: body.s.base + dex + bonus + style,
    ...(style ? { defenseStyle: style } : {}),
    armor: { name: body.it.name, base: body.s.base, dex },
    shield,
    unarmored: null,
    strNeed: body.s.str && str < body.s.str ? body.s.str : null,
    stealthDis: Boolean(body.s.stealth),
    swim: body.s.swim ?? null,
    bonus: extra,
  };
}

/** Angelegt-Zustand der Rüstungen, zum Vergleich vor/nach einer Änderung. */
const equipKey = (items: readonly SheetItem[], templateId?: string) =>
  items
    .filter(
      (it) => (it.equipped && armorOf(it, templateId)) || (magicOf(it)?.ac && magicActive(it)),
    )
    .map((it) => it.name)
    .join('\n');

/**
 * Bogenwerte, die nach einer Änderung zur RK hinzukommen: Erstes An-/Ablegen schaltet die
 * Automatik ein (solange nie abgeschaltet); eine selbst eingetragene RK schaltet sie ab;
 * sonst folgt `ac` der Berechnung (GES, KON, WEI, Klasse, Ausrüstung).
 */
export function acAfterUpdate(before: Sheet, after: Sheet, sent?: Values): Values {
  if (!ARMOR_TEMPLATES.has(after.templateId)) return {};
  const auto = after.values['acAuto'];
  if (sent && 'ac' in sent && !('acAuto' in sent) && auto === true) return { acAuto: false };
  const patch: Values = {};
  // Magierrüstung endet, sobald eine Rüstung angelegt wird.
  if (after.values[MAGE_ARMOR_KEY] === true && equipped(after.items, false, after.templateId))
    patch[MAGE_ARMOR_KEY] = false;
  let on = auto === true;
  const mageToggled = sent !== undefined && MAGE_ARMOR_KEY in sent;
  const tpl = after.templateId;
  if (
    auto === undefined &&
    (mageToggled || equipKey(before.items, tpl) !== equipKey(after.items, tpl))
  ) {
    patch['acAuto'] = true;
    on = true;
  }
  if (!on) return patch;
  const ac = computeAc({ ...after, values: { ...after.values, ...patch } }).ac;
  if (fieldNumber(after.values['ac']) !== ac) patch['ac'] = ac;
  return patch;
}

/** Zwerge: schwere Rüstung senkt die Bewegung nicht (Volk im Bogen). */
const DWARF = /zwerg|dwarf/i;

type ArmorSheet = Pick<Character, 'templateId' | 'values' | 'items'>;

/** Angelegte Rüstung gibt Nachteil auf Heimlichkeit (nur Vorlagen mit Rüstungsautomatik). */
export function armorStealthDisadvantage(c: ArmorSheet | undefined | null): boolean {
  return Boolean(c && ARMOR_TEMPLATES.has(c.templateId) && computeAc(c).stealthDis);
}

/** Bewegungsabzug (m) durch zu geringe Stärke für die angelegte Rüstung; Zwerge ausgenommen. */
export function armorSpeedPenalty(c: ArmorSheet | undefined | null): number {
  if (!c || !ARMOR_TEMPLATES.has(c.templateId)) return 0;
  if (DWARF.test(String(c.values['species'] ?? ''))) return 0;
  return computeAc(c).strNeed !== null ? ARMOR_STR_SPEED_PENALTY_M : 0;
}

/** Bogenfeld der Heimlichkeit (D&D 5e, Shadowdark). */
export const STEALTH_KEY = 'stealth';
/** Bogenfeld fürs Schwimmen (Shadowdark). */
export const SWIM_KEY = 'swim';

/**
 * Bogenfelder, deren Proben die angelegte Rüstung mit Nachteil würfeln lässt
 * (Heimlichkeit; in Shadowdark auch Schwimmen).
 */
export function armorDisadvantageFields(c: ArmorSheet | undefined | null): string[] {
  if (!c || !ARMOR_TEMPLATES.has(c.templateId)) return [];
  const ac = computeAc(c);
  return [...(ac.stealthDis ? [STEALTH_KEY] : []), ...(ac.swim ? [SWIM_KEY] : [])];
}

/** Gibt die angelegte Rüstung Nachteil auf die Probe dieses Bogenfelds? */
export const armorCheckDisadvantage = (
  c: ArmorSheet | undefined | null,
  key: string | undefined,
): boolean => key !== undefined && armorDisadvantageFields(c).includes(key);

/** Zauber „Magierrüstung“ bzw. Shadowdark „Arkane Haut“ im Bogen erkennen (deutsch/englisch). */
const MAGE_ARMOR_NAME = /^(magierrüstung|mage armou?r)$/i;
const ARCANE_SKIN_NAME = /^(arkane haut|arcane skin)$/i;

/** Einsatzbereiter Zauber „Magierrüstung“/„Arkane Haut“ im Bogen (vorbereitet bzw. bekannt)? */
export function mageArmorSpell(c: ArmorSheet): SheetItem | null {
  const re = isSd(c.templateId) ? ARCANE_SKIN_NAME : MAGE_ARMOR_NAME;
  return (
    c.items.find((it) => it.kind === 'ability' && re.test(it.name.trim()) && isReady(c, it)) ?? null
  );
}

/**
 * Bogenwerte für „Magierrüstung wirken“: Merker setzen, niedrigsten freien Zauberplatz verbrauchen.
 * null = kein Platz frei (ohne eingetragene Plätze wirkt es ohne Verbrauch, z. B. Schriftrolle).
 */
export function mageArmorCast(c: ArmorSheet): Character['values'] | null {
  const slots = spellSlots(c.values);
  if (!slots.length) return { [MAGE_ARMOR_KEY]: true };
  const free = slots.find((s) => s.left > 0);
  return free ? { [MAGE_ARMOR_KEY]: true, [slotKey(free.level)]: free.left - 1 } : null;
}
