import { mbGiftRule } from './mb-gifts';
import type { Character, SheetItem } from './types';
import { abilityModifier, fieldNumber } from './sheets';
import { slotKey, spellSlots } from './uses';
import { dawnRecharge } from './recharge';
import { DND_CLASSES, pactSlots } from './levelup-data';
import { castKey, parseClasses } from './levelup';
import { srdBook, type Rulebook } from './rulebook';
import { rulesOf, type Edition } from './edition';
import { SMITE_FREE_KEY } from './class-features';
import { EXHAUSTION_MAX, effectiveHpMax } from './exhaustion';
import { reopenLent } from './lent-spells';
import { openPreparation } from './prepare';
import { MAGE_ARMOR_KEY, computeAc } from './armor';
import { DEATH_TIMER_KEY } from './sd-dying';
import { restSpell } from './sd-magic';
import { forgetRead } from './scrolls';
import { RAGE_KEY, clearedRage } from './rage';
import { SACRED_KEY, clearedSacred } from './sacred-weapon';
import { hungerDays, restsHungry } from './hunger';
import { BARDIC_KEY, bardicOnShortRest, clearedBardic } from './bardic';

/**
 * Rast (kurz/lang) und Trefferwürfel (D&D 5e, SRD 5.1).
 * Ausgegebene Trefferwürfel liegen je Würfelgröße in `values` (`hdSpent8` …), fehlend = 0,
 * damit bestehende Bögen ohne Migration voll starten. Gesamtzahl aus dem Feld „Trefferwürfel“
 * („3W10 + 2W8“), sonst aus „Klasse & Stufe“.
 */

export type RestKind = 'short' | 'long';
type Values = Character['values'];
type Sheet = Pick<Character, 'templateId' | 'values' | 'items'>;

/** Vorlagen, in denen die lange Rast die Trefferpunkte auffüllt. */
export const REST_HEAL_TEMPLATES: ReadonlySet<string> = new Set(['dnd5e', 'shadowdark']);
/** Vorlagen mit Trefferwürfeln und Erschöpfung. */
export const HIT_DICE_TEMPLATES: ReadonlySet<string> = new Set(['dnd5e']);
export const HIT_DIE_SIZES = [6, 8, 10, 12] as const;
export type HitDieSize = (typeof HIT_DIE_SIZES)[number];

export const hdSpentKey = (die: number): string => `hdSpent${die}`;

export interface HitDicePool {
  die: HitDieSize;
  left: number;
  max: number;
}

const nonNeg = (v: unknown): number => Math.max(0, fieldNumber(v) ?? 0);

/** „3W10 + 2W8“, „1d8“ → Anzahl je Würfelgröße. Modifikatoren („+2“) zählen nicht. */
const isHitDie = (n: number): n is HitDieSize => (HIT_DIE_SIZES as readonly number[]).includes(n);

function parseHitDiceText(text: string): Map<HitDieSize, number> {
  const out = new Map<HitDieSize, number>();
  for (const m of text.matchAll(/(\d*)\s*[wd]\s*(\d+)/gi)) {
    const die = Number(m[2]);
    if (!isHitDie(die)) continue;
    out.set(die, (out.get(die) ?? 0) + (m[1] ? Number(m[1]) : 1));
  }
  return out;
}

function fromClasses(text: string): Map<HitDieSize, number> {
  const out = new Map<HitDieSize, number>();
  for (const p of parseClasses(text)) {
    if (!p.key || p.level <= 0) continue;
    const die = DND_CLASSES[p.key].die;
    if (!isHitDie(die)) continue;
    out.set(die, (out.get(die) ?? 0) + p.level);
  }
  return out;
}

/** Trefferwürfel je Größe (große zuerst); leer, wenn die Vorlage keine kennt. */
export function hitDicePools(c: Pick<Character, 'templateId' | 'values'>): HitDicePool[] {
  if (!HIT_DICE_TEMPLATES.has(c.templateId)) return [];
  const text = String(c.values['hitDice'] ?? '');
  let total = parseHitDiceText(text);
  if (total.size === 0) total = fromClasses(String(c.values['class'] ?? ''));
  return [...total]
    .sort((a, b) => b[0] - a[0])
    .map(([die, max]) => ({
      die,
      max,
      left: Math.max(0, max - Math.min(nonNeg(c.values[hdSpentKey(die)]), max)),
    }));
}

export class RestError extends Error {
  constructor(readonly code: 'noHitDice' | 'hpFull') {
    super(code);
  }
}

export interface HitDieResult {
  values: Values;
  roll: number;
  conMod: number;
  /** Tatsächlich geheilte TP (bis TP-Maximum). */
  healed: number;
}

/**
 * Einen Trefferwürfel ausgeben: Wurf + KO-Mod (mindestens 0, 2024: 1) heilt bis zum Maximum.
 * `rng(n)` liefert 1…n. Wirft `RestError`.
 */
export function spendHitDie(
  edition: Edition,
  c: Pick<Character, 'templateId' | 'values'>,
  die: number,
  rng: (sides: number) => number,
): HitDieResult {
  const pool = hitDicePools(c).find((p) => p.die === die);
  if (!pool || pool.left <= 0) throw new RestError('noHitDice');
  const hpMax = effectiveHpMax(edition, c.values);
  const hp = nonNeg(c.values['hp']);
  if (hpMax !== null && hpMax > 0 && hp >= hpMax) throw new RestError('hpFull');
  const roll = rng(die);
  const conMod = abilityModifier(fieldNumber(c.values['con']) ?? 10);
  const gain = Math.max(rulesOf(edition).hitDieMin, roll + conMod);
  const next = hpMax !== null && hpMax > 0 ? Math.min(hpMax, hp + gain) : hp + gain;
  return {
    values: {
      ...c.values,
      hp: next,
      [hdSpentKey(die)]: pool.max - pool.left + 1,
    },
    roll,
    conMod,
    healed: next - hp,
  };
}

/** Lange Rast: die Hälfte aller Trefferwürfel (mind. 1; 2024: alle) zurück, große zuerst. */
function regainHitDice(edition: Edition, c: Pick<Character, 'templateId' | 'values'>): Values {
  const pools = hitDicePools(c);
  const total = pools.reduce((s, p) => s + p.max, 0);
  let budget = rulesOf(edition).restHitDice === 'all' ? total : Math.max(1, Math.floor(total / 2));
  const out: Values = {};
  for (const p of pools) {
    const spent = p.max - p.left;
    const back = Math.min(spent, budget);
    budget -= back;
    if (spent > 0) out[hdSpentKey(p.die)] = spent - back;
  }
  return out;
}

/**
 * Klassenmerkmale, die schon eine kurze Rast auffrischt (SRD 5.1): Notiz nennt „kurze Rast“
 * oder der Name ist ein bekanntes Kurzrast-Merkmal (Durchatmen, Tatendrang, Ki, Göttliche
 * Macht fokussieren, Tiergestalt, Überlegenheitswürfel); Bardische Inspiration ab Stufe 5: bardic.ts.
 */
const SHORT_REST_NOTE = /kurze[nr]? rast|short rest/i;
const SHORT_REST_NAME =
  /durchatmen|durchschnaufen|zweiter wind|second wind|tatendrang|action surge|^ki\b|ki-punkte|ki points|fokuspunkte|focus points|göttliche macht|channel divinity|tiergestalt|wild shape|überlegenheit|superiority|kampfüberlegenheit/i;

export function refreshesOnShortRest(it: SheetItem): boolean {
  if (it.refresh) return it.refresh === 'short';
  return SHORT_REST_NOTE.test(it.note) || SHORT_REST_NAME.test(it.name);
}

/** 2024 bringt eine kurze Rast hiervon nur eine Nutzung zurück. */
export const SHORT_REST_ONE =
  /^(?:kampfrausch|rage|durchatmen|durchschnaufen|zweiter wind|second wind|göttliche macht|channel divinity|tiergestalt|wild shape)\b/i;

/** Nutzungen nach einer kurzen Rast. */
function shortRestUses(edition: Edition, c: Sheet, it: SheetItem): number | null {
  const one = it.refresh
    ? it.refresh === 'shortOne'
    : c.templateId === 'dnd5e' && rulesOf(edition).shortRestOne && SHORT_REST_ONE.test(it.name);
  if (one) return Math.min(it.usesMax!, (it.uses ?? 0) + 1);
  return refreshesOnShortRest(it) || (!it.refresh && bardicOnShortRest(c, it))
    ? it.usesMax
    : it.uses;
}

/** Paktmagie: eine kurze Rast füllt die Plätze des Hexenmeisters auf (Grad + Anzahl aus Stufe). */
function pactRefill(values: Values, book: Rulebook): Values {
  const warlock = parseClasses(String(values['class'] ?? ''), book).find(
    (p) => castKey(p) === 'warlock',
  );
  const pact = warlock ? pactSlots(warlock.level) : null;
  if (!pact) return {};
  const [count, level] = pact;
  const slot = spellSlots(values).find((s) => s.level === level);
  if (!slot || slot.left >= slot.max) return {};
  return { [slotKey(level)]: Math.min(slot.max, slot.left + count) };
}

/**
 * Rast. Kurz: Kurzrast-Merkmale, Paktmagie. Lang: alle Nutzungen (außer Gegenständen, die bei
 * Morgendämmerung aufladen – recharge.ts) und Zauberplätze,
 * TP voll, temporäre TP weg, halbe (2024: alle) Trefferwürfel zurück, Erschöpfung −1, Todesrettungen auf 0.
 * Hungrig baut niemand Erschöpfung ab, in Shadowdark bringt die lange Rast dann gar nichts.
 */
export function restSheet(
  edition: Edition,
  c: Sheet,
  kind: RestKind,
  book: Rulebook = srdBook(),
): { items: SheetItem[]; values: Values } {
  if (kind === 'long' && c.templateId === 'shadowdark' && restsHungry(c))
    return { items: c.items, values: c.values };
  const items = c.items
    .map(forgetRead)
    .map((it) =>
      it.usesMax !== null &&
      it.uses !== it.usesMax &&
      !dawnRecharge(it) &&
      !mbGiftRule(c, it).consumable
        ? { ...it, uses: kind === 'long' ? it.usesMax : shortRestUses(edition, c, it) }
        : it,
    );
  const dnd = HIT_DICE_TEMPLATES.has(c.templateId);
  // Ein gehaltener Inspirationswürfel hält nur 10 Minuten, Kampfrausch und Geheiligte Waffe eine.
  const faded = {
    ...(c.values[BARDIC_KEY] ? clearedBardic : {}),
    ...(c.values[RAGE_KEY] ? clearedRage : {}),
    ...(c.values[SACRED_KEY] ? clearedSacred : {}),
  };
  if (kind === 'short') {
    const pact = {
      ...(dnd ? { ...pactRefill(c.values, book), ...reopenLent(edition, c, false, book) } : {}),
      ...faded,
    };
    return { items, values: Object.keys(pact).length ? { ...c.values, ...pact } : c.values };
  }
  const values: Values = { ...c.values, ...faded };
  const rested = items.map(restSpell);
  for (const s of spellSlots(c.values)) values[slotKey(s.level)] = s.max;
  if (dnd) {
    Object.assign(values, regainHitDice(edition, c));
    const ex = nonNeg(c.values['exhaustion']);
    if (ex > 0 && hungerDays(c.values) === 0)
      values['exhaustion'] = Math.min(EXHAUSTION_MAX, ex) - 1;
    if (values[SMITE_FREE_KEY]) values[SMITE_FREE_KEY] = false;
    if (nonNeg(c.values['deathSuccess'])) values['deathSuccess'] = 0;
    if (nonNeg(c.values['deathFail'])) values['deathFail'] = 0;
  }
  // Magierrüstung und Arkane Haut halten höchstens 8 Stunden: nach der langen Rast sind sie verflogen.
  if (values[MAGE_ARMOR_KEY] === true) {
    values[MAGE_ARMOR_KEY] = false;
    if (values['acAuto'] === true) values['ac'] = computeAc({ ...c, values }).ac;
  }
  if (values[DEATH_TIMER_KEY]) values[DEATH_TIMER_KEY] = '';
  if (REST_HEAL_TEMPLATES.has(c.templateId)) {
    // Nach dem Abbau der Erschöpfung: TP bis zum dann wirksamen Maximum.
    const hpMax = effectiveHpMax(edition, values);
    if (hpMax !== null && hpMax > 0) values['hp'] = hpMax;
    if (nonNeg(c.values['hpTemp'])) values['hpTemp'] = 0;
  }
  const open = { ...values, ...(dnd ? reopenLent(edition, c, true, book) : {}) };
  return { items: rested, values: dnd ? openPreparation(edition, c, open, book) : values };
}
