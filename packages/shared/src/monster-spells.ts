import { crValue, fold, type MonsterStats } from './compendium';
import { findSpellItem, type CatalogOptions } from './catalog';
import type { Edition } from './edition';
import { SLOT_TABLE } from './levelup-data';
import { CASTER_LEVEL_KEY, CHARACTER_LEVEL_MAX, spellRoll } from './upcast';
import { SPELL_LEVEL_MAX, slotKey, slotMaxKey } from './uses';
import { SPELL_ATTACK_KEY, isSpellAttack } from './weapons';
import { areaForSpell } from './areas';
import { buffForSpell } from './buffs';
import { isHealing } from './heal';
import { summonForSpell } from './summons';
import { lightForSpell } from './torches';
import type { Character, QuickRoll, SheetItem } from './types';

/**
 * Zauber der Monster (D&D 5e): Das Merkmal „Zauberwirken“ wird zu Bogenzeilen wie bei Spielern, mit
 * SG, Angriffsbonus, Plätzen, „3/Tag“ und „beliebig oft“. Gelesen werden die Schreibweise des
 * Kompendiums, die der Bücher (2014 und 2024) und ihre deutschen Fassungen. Was das Kompendium nicht
 * kennt, bleibt im Merkmal stehen und kommt als `unknown` zurück.
 */

/** Wie oft ein Zauber geht: Platz, Nutzungen je Tag oder beliebig oft. */
type Supply = { kind: 'slot' } | { kind: 'daily'; uses: number } | { kind: 'atWill' };

interface ListedSpell {
  name: string;
  supply: Supply;
  /** Fester höherer Grad („Fireball (level 5 version)“). */
  at?: number;
}

export interface Spellcasting {
  dc: number | null;
  attack: number | null;
  /** Zauberstufe; null = nicht genannt. */
  level: number | null;
  /** Zauberplätze je Grad (Index 0 = Grad 1). */
  slots: number[];
  spells: ListedSpell[];
}

/** Mehr liest niemand aus einem Merkmal (der Lich hat 26). */
const SPELLS_MAX = 60;
const NAME_MAX = 60;
/** Längere Merkmale liest niemand ganz; die Muster unten brauchen quadratisch Zeit. */
const TEXT_MAX = 6000;
/** Übungsbonus und Modifikator stecken schon im SG: Zauberangriff = SG − 8. */
const DC_BASE = 8;

const TITLE = /zauberwirken|spellcasting/i;
const NUMBER_WORDS: Record<string, number> = {
  ...{ one: 1, two: 2, three: 3, four: 4 },
  ...{ ein: 1, einen: 1, zwei: 2, drei: 3, vier: 4 },
};
const COUNT = '(\\d|one|two|three|four|einen?|zwei|drei|vier)';
const countOf = (s: string): number => NUMBER_WORDS[s.toLowerCase()] ?? Number(s);

type Header = { supply: Supply; slots?: { level: number; count: number }; examples?: boolean };

/** Köpfe der Listen; der längste Treffer an einer Stelle zählt, darum Paktmagie zuerst. */
const HEADERS: readonly [RegExp, (m: RegExpMatchArray) => Header][] = [
  [
    // „1st–5th level (3 5th-level slots):“, „1.–5. Grad (drei Zauberplätze des 5. Grades):“
    new RegExp(
      `\\d(?:st|nd|rd|th|\\.)?\\s*[–-]\\s*(\\d)(?:st|nd|rd|th|\\.)?[- ](?:level|grad)\\s*\\(${COUNT}\\b[^)]*\\)\\s*:`,
      'gi',
    ),
    (m) => ({ supply: { kind: 'slot' }, slots: { level: Number(m[1]), count: countOf(m[2]!) } }),
  ],
  [
    // „1st level (4 slots):“, „1. Grad (4 Plätze):“
    new RegExp(`(\\d)(?:st|nd|rd|th|\\.)[- ](?:level|grad)\\s*\\(${COUNT}\\b[^)]*\\)\\s*:`, 'gi'),
    (m) => ({ supply: { kind: 'slot' }, slots: { level: Number(m[1]), count: countOf(m[2]!) } }),
  ],
  [
    // „Grad 1 (4):“, „Level 1 (4 slots):“
    new RegExp(`\\b(?:level|grad)\\s+(\\d)\\s*\\(${COUNT}\\b[^)]*\\)\\s*:`, 'gi'),
    (m) => ({ supply: { kind: 'slot' }, slots: { level: Number(m[1]), count: countOf(m[2]!) } }),
  ],
  [
    /(?:\bje(?:weils)?\s+)?\b(\d)(?:\s*\/\s*(?:day|tag)|[\s-]*mal\s+(?:täglich|(?:am|pro)\s+tag))(?:\s+(?:each|je(?:weils|der)?))?\s*:/gi,
    (m) => ({ supply: { kind: 'daily', uses: Number(m[1]) } }),
  ],
  [
    /\b(?:cantrips?|zaubertricks?|at will|beliebig oft|nach belieben|unbegrenzt)(?:\s*\([^)]*\))?\s*:/gi,
    () => ({ supply: { kind: 'atWill' } }),
  ],
  // Kurzform ohne Plätze: „Stufe 9, … Z. B. Feuerpfeil, …“ → Plätze nach der Tabelle.
  [/\b(?:z\.\s?b\.|e\.\s?g\.)/gi, () => ({ supply: { kind: 'slot' }, examples: true })],
];

interface Found {
  from: number;
  to: number;
  header: Header;
}

function headersOf(text: string): Found[] {
  const found: Found[] = [];
  for (const [re, read] of HEADERS)
    for (const m of text.matchAll(re)) {
      const from = m.index;
      const to = from + m[0].length;
      if (!found.some((f) => from < f.to && to > f.from)) found.push({ from, to, header: read(m) });
    }
  return found.sort((a, b) => a.from - b.from);
}

/** Klammern gehören nicht zum Namen, ein höherer Grad darin zählt („level 5 version“, „5. Grad“). */
const AT_LEVEL = /(?:level|grad)\s*(\d)|(\d)(?:st|nd|rd|th|\.)[- ]*(?:level|grad)/i;

/** Zaubernamen einer Liste: bis zum Satzende, an Kommas außerhalb von Klammern getrennt. */
function namesOf(list: string): { name: string; at?: number }[] {
  // Leerzeile oder Fußnote („*Diese Zauber wirkt er vor dem Kampf“) beendet die Liste auch ohne Punkt.
  const block = list.trimStart().split(/\n[^\S\n]*(?:\n|[*†])/)[0] ?? '';
  const flat = block.replace(/\s+/g, ' ');
  const sentence = flat.split(/\.(?=\s|$)(?![^(]*\))/)[0] ?? '';
  return sentence.split(/[,;](?![^(]*\))/).flatMap((part) => {
    const level = AT_LEVEL.exec(/\(([^)]*)\)/.exec(part)?.[1] ?? '');
    const name = part
      .replace(/\([^)]*\)/g, ' ')
      .replace(/^\s*(?:and|und)\s+/i, '')
      .replace(/[*†•]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!name || name.length > NAME_MAX) return [];
    return [{ name, ...(level ? { at: Number(level[1] ?? level[2]) } : {}) }];
  });
}

const firstNumber = (text: string, ...patterns: RegExp[]): number | null => {
  for (const re of patterns) {
    const m = re.exec(text);
    if (m) return Number(m[1]);
  }
  return null;
};

/** Merkmal „Zauberwirken“ lesen; null = keine Zauberliste. */
export function parseSpellcasting(source: string): Spellcasting | null {
  const text = source.slice(0, TEXT_MAX);
  const heads = headersOf(text);
  if (!heads.length) return null;
  const intro = text.slice(0, heads[0]!.from);
  const level = firstNumber(
    intro,
    /\b(\d{1,2})(?:st|nd|rd|th)[- ]level/i,
    /\b(\d{1,2})\.\s*stufe/i,
    /\b(?:level|stufe)\s+(\d{1,2})\b/i,
  );
  const slots: number[] = Array<number>(SPELL_LEVEL_MAX).fill(0);
  const spells: ListedSpell[] = [];
  heads.forEach(({ to, header }, i) => {
    if (header.slots && header.slots.level >= 1) slots[header.slots.level - 1] = header.slots.count;
    if (header.examples)
      (SLOT_TABLE[Math.min(level ?? 1, CHARACTER_LEVEL_MAX)] ?? []).forEach(
        (n, k) => (slots[k] = n),
      );
    for (const s of namesOf(text.slice(to, heads[i + 1]?.from)))
      spells.push({ ...s, supply: header.supply });
  });
  if (!spells.length) return null;
  return {
    dc: firstNumber(intro, /\b(?:SG|DC)\b[^\d.;]{0,40}(\d{1,2})\b/),
    attack: firstNumber(
      intro,
      /([+-]\d{1,2})\s*(?:to hit|auf\s+(?:\p{L}+\s+)?(?:zauber)?(?:angriff|treffer)|zum treffen|bei\s+(?:zauber)?angriff)/iu,
    ),
    level: level === null ? null : Math.min(level, CHARACTER_LEVEL_MAX),
    slots,
    spells: spells.slice(0, SPELLS_MAX),
  };
}

/** Alle Zaubermerkmale zusammen (Angeborenes und erlerntes); Werte gelten vom ersten, das sie nennt. */
function mergeCasting(
  texts: readonly string[],
): (Spellcasting & { dcs: (number | null)[] }) | null {
  const all = texts.map(parseSpellcasting).filter((s): s is Spellcasting => s !== null);
  if (!all.length) return null;
  const first = <K extends 'dc' | 'attack' | 'level'>(k: K) =>
    all.find((s) => s[k] !== null)?.[k] ?? null;
  return {
    dc: first('dc'),
    attack: first('attack'),
    level: first('level'),
    slots: all[0]!.slots.map((_, i) => Math.max(...all.map((s) => s.slots[i]!))),
    spells: all.flatMap((s) => s.spells).slice(0, SPELLS_MAX),
    dcs: all.flatMap((s) => s.spells.map(() => s.dc)),
  };
}

/** Texte der Zaubermerkmale eines Monsters (Regelstand 2024 führt sie unter den Aktionen). */
const monsterTexts = (m: Pick<MonsterStats, 'traits' | 'actions'>): string[] =>
  [...m.traits, ...m.actions].filter((t) => TITLE.test(t.name)).map((t) => t.text);

/** Dasselbe aus einem Bogen, in dem Merkmale als „Name: Text“ stehen. */
function sheetTexts(values: Character['values']): string[] {
  return [values['features'], values['attacks']]
    .flatMap((v) => String(v ?? '').split(/\n{2,}/))
    .flatMap((block) => {
      const m = /^([^:\n]{1,80}):\s*([\s\S]+)$/.exec(block);
      return m && TITLE.test(m[1]!) ? [m[2]!] : [];
    });
}

export interface MonsterSpells {
  items: SheetItem[];
  /** Bogenwerte: Zauber-SG, Plätze, Zauberstufe, abweichender Angriffsbonus. */
  values: Record<string, number>;
  /** Namen, die das Kompendium nicht kennt. */
  unknown: string[];
}

function supplied(it: SheetItem, supply: Supply): SheetItem {
  if (supply.kind === 'daily') return { ...it, uses: supply.uses, usesMax: supply.uses };
  // Zaubertricks kosten ohnehin nichts.
  return supply.kind === 'atWill' && (it.level ?? 0) >= 1 ? { ...it, atWill: true } : it;
}

/** Fester höherer Grad: Der Eintrag gilt als Zauber dieses Grads mit den Würfeln dazu. */
function raised(it: SheetItem, at: number | undefined): SheetItem {
  if (at === undefined || !it.level || at <= it.level || at > SPELL_LEVEL_MAX) return it;
  return { ...it, level: at, roll: spellRoll({ values: {} }, { ...it, note: '' }, at) };
}

function buildSpells(
  texts: readonly string[],
  cr: string,
  o: CatalogOptions,
): MonsterSpells | null {
  const cast = mergeCasting(texts);
  if (!cast) return null;
  const items: SheetItem[] = [];
  const unknown: string[] = [];
  cast.spells.forEach((s, i) => {
    const found = findSpellItem(s.name, o);
    if (!found) {
      if (!unknown.includes(s.name)) unknown.push(s.name);
      return;
    }
    if (items.some((it) => it.name === found.name)) return;
    const it = supplied(raised(found, s.at), s.supply);
    const dc = cast.dcs[i];
    // Zweites Merkmal mit eigenem SG: Er steht am Zauber.
    items.push(it.save && dc && dc !== cast.dc ? { ...it, save: { ...it.save, dc } } : it);
  });
  const { dc, attack } = cast;
  // Ohne genannte Zauberstufe zählt bei Zaubertricks der Herausforderungsgrad (SRD 5.1).
  const level = cast.level ?? Math.max(1, Math.floor(crValue(cr)));
  return {
    items,
    unknown,
    values: {
      [CASTER_LEVEL_KEY]: level,
      ...(dc !== null ? { spellDc: dc } : {}),
      ...(attack !== null && (dc === null || attack !== dc - DC_BASE)
        ? { [SPELL_ATTACK_KEY]: attack }
        : {}),
      ...Object.fromEntries(
        cast.slots.flatMap((n, i) =>
          n > 0
            ? [
                [slotMaxKey(i + 1), n],
                [slotKey(i + 1), n],
              ]
            : [],
        ),
      ),
    },
  };
}

/** Zauber eines Monsters aus dem Kompendium; null = zaubert nicht. */
export const monsterSpells = (
  m: Pick<MonsterStats, 'traits' | 'actions' | 'cr'>,
  o: CatalogOptions = {},
): MonsterSpells | null => buildSpells(monsterTexts(m), m.cr, o);

/** Zauber aus dem Text eines vorhandenen Bogens; null = kein Zaubermerkmal. */
export function sheetSpells(
  c: Pick<Character, 'templateId' | 'values'>,
  o: CatalogOptions = {},
): MonsterSpells | null {
  if (c.templateId !== 'dnd5e') return null;
  const cr = /\b(?:HG|CR)\s+([\d/]+)/i.exec(String(c.values['class'] ?? ''))?.[1] ?? '1';
  return buildSpells(sheetTexts(c.values), cr, o);
}

/** Zauberzeile eines Bogens (Fähigkeit mit Grad). */
export const isSpellItem = (it: Pick<SheetItem, 'kind' | 'level'>): boolean =>
  it.kind === 'ability' && it.level !== undefined;

/** Aktionen, die nur einen der Zauber beschreiben („Feuerball“), weichen dem Zauber selbst. */
export function withoutSpellRolls(
  rolls: readonly QuickRoll[],
  items: readonly SheetItem[],
): QuickRoll[] {
  const spells = new Set(items.filter(isSpellItem).map((it) => fold(it.name)));
  return rolls.filter((q) => !spells.has(fold(q.label.replace(/ ⚔$/, ''))));
}

/** Zauber in einen Bogen übernehmen: Vorhandenes bleibt, nur Fehlendes kommt dazu. */
export function addMonsterSpells<C extends Pick<Character, 'values' | 'items' | 'quickRolls'>>(
  c: C,
  spells: MonsterSpells,
): Pick<Character, 'values' | 'items' | 'quickRolls'> {
  const names = new Set(c.items.map((it) => it.name));
  const items = [...c.items, ...spells.items.filter((it) => !names.has(it.name))];
  const blank = (v: unknown) => v === undefined || v === null || v === '';
  const added = Object.entries(spells.values).filter(([k]) => blank(c.values[k]));
  return {
    items,
    values: { ...c.values, ...Object.fromEntries(added) },
    quickRolls: withoutSpellRolls(c.quickRolls, spells.items),
  };
}

/** Zauber, der nur angesagt wird: kein Wurf, keine Rettung, keine eigene Regel. */
export const isPlainSpell = (
  edition: Edition,
  c: Pick<Character, 'templateId'>,
  it: SheetItem,
): boolean =>
  c.templateId === 'dnd5e' &&
  isSpellItem(it) &&
  !it.save &&
  !it.roll &&
  !isHealing(it) &&
  !isSpellAttack(c, it) &&
  !hasSpellRule(edition, it.name, c.templateId);

/** Hat der Zauber eine eigene Regel am Tisch (Dauerwirkung, Licht, Fläche, Beschwörung)? */
export const hasSpellRule = (edition: Edition, name: string, templateId: string): boolean =>
  !!(
    buffForSpell(name) ??
    lightForSpell(name, templateId) ??
    areaForSpell(edition, name) ??
    summonForSpell(edition, name)
  );
