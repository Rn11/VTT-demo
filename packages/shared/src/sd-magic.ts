import { healSchema } from './heal';
import { z } from 'zod';
import { handShape } from './hand-schema';
import { applyAdvantage, type Rng, type RollResult } from './dice';
import { attackD20 } from './attack';
import { abilityModifier, fieldNumber, signed } from './sheets';
import type { Character, SheetItem } from './types';

/**
 * Shadowdark-Zauberprobe: W20 + Attribut gegen SG 10 + Zauberstufe. Misslungen = Zauber weg bis zur
 * langen Rast, natürliche 1 = Missgeschick (Magier) bzw. Buße (Priester), natürliche 20 = doppelte
 * Würfel. Nur die Mechanik; Tabellen und Texte sind selbst geschrieben.
 */

export const SHADOWDARK_TEMPLATE = 'shadowdark';
const SPELL_DC_BASE = 10;
/** Bogenfeld: Bonus auf Zauberproben (Talente). */
export const CAST_BONUS_KEY = 'castBonus';

/** Wie lange ein misslungener Zauber weg ist: bis zur langen Rast bzw. bis zur Buße (Priester). */
export const LOST_SPELL = ['rest', 'penance'] as const;
export type LostSpell = (typeof LOST_SPELL)[number];
export const lostSpellSchema = z.enum(LOST_SPELL);

type Sheet = Pick<Character, 'templateId' | 'values'>;

/** Zauber mit Stufe auf einem Shadowdark-Bogen (alles andere wirkt ohne Zauberprobe)? */
export const isSdSpell = (
  c: Pick<Character, 'templateId'>,
  it: Pick<SheetItem, 'kind' | 'level'>,
): boolean => c.templateId === SHADOWDARK_TEMPLATE && it.kind === 'ability' && (it.level ?? 0) >= 1;

export const sdSpellDc = (tier: number): number => SPELL_DC_BASE + tier;

const PRIEST = /priester|priest|kleriker|cleric|druid/i;
const WIZARD = /magier|wizard|mage|zauberer|hexe|witch|warlock/i;

const abilityMod = (c: Sheet, key: 'int' | 'wis'): number =>
  abilityModifier(fieldNumber(c.values[key]) ?? 10);

const isPriest = (c: Sheet): boolean => PRIEST.test(String(c.values['class'] ?? ''));

/** Priester zaubern mit Weisheit, Magier mit Intelligenz, eigene Klassen mit dem besseren Wert. */
function castModifier(c: Sheet): number {
  if (isPriest(c)) return abilityMod(c, 'wis');
  if (WIZARD.test(String(c.values['class'] ?? ''))) return abilityMod(c, 'int');
  return Math.max(abilityMod(c, 'int'), abilityMod(c, 'wis'));
}

/** Zauberprobe des Bogens, z. B. `1d20+3`. */
export function sdCastExpression(
  c: Sheet,
  mode: 'normal' | 'advantage' | 'disadvantage' = 'normal',
) {
  const bonus = castModifier(c) + (fieldNumber(c.values[CAST_BONUS_KEY]) ?? 0);
  return applyAdvantage(bonus ? `1d20${signed(bonus)}` : '1d20', mode);
}

export const SD_MISHAP_SIDES = 8;
type Bi = readonly [string, string];

/** Missgeschicke der Magier (1W8), eigene Texte: Stufe 1–2 lästig, ab Stufe 3 gefährlich. */
const MISHAPS: Readonly<Record<'low' | 'high', readonly Bi[]>> = {
  low: [
    ['Rückschlag: Du nimmst 1W4 Schaden.', 'Backlash: you take 1d4 damage.'],
    [
      'Alle Fackeln und Laternen in der Nähe flackern und gehen aus.',
      'All torches and lanterns nearby sputter and go out.',
    ],
    [
      'Deine Stimme ist weg: Bis zu deinem übernächsten Zug kannst du weder sprechen noch zaubern.',
      'Your voice is gone: until the end of your next turn you can neither speak nor cast.',
    ],
    [
      'Ein Donnerschlag hallt durch die Gänge. Die SL würfelt sofort auf eine Zufallsbegegnung.',
      'A thunderclap echoes through the halls. The GM checks for a random encounter at once.',
    ],
    [
      'Der Zauber trifft das falsche Ziel: Die SL bestimmt jemanden in der Nähe.',
      'The spell hits the wrong target: the GM picks someone nearby.',
    ],
    [
      'Deine Haare und Hände leuchten eine Stunde lang schwach; Verstecken misslingt.',
      'Your hair and hands glow faintly for an hour; hiding fails.',
    ],
    [
      'Der Boden kippt: Du fällst hin und lässt fallen, was du in den Händen hältst.',
      'The floor tilts: you fall over and drop whatever you are holding.',
    ],
    [
      'Ein zweiter Zauber entgleitet dir. Auch er ist bis zur Rast weg; du wählst, welcher.',
      'A second spell slips away. It is gone until you rest, too; you choose which.',
    ],
  ],
  high: [
    [
      'Die Kraft entlädt sich in dir: Du nimmst 3W6 Schaden.',
      'The power discharges inside you: you take 3d6 damage.',
    ],
    [
      'Eine Explosion wirft alle in deiner Nähe um, auch dich: je 2W6 Schaden.',
      'A blast knocks down everyone near you, including you: 2d6 damage each.',
    ],
    [
      'Etwas hat dich bemerkt. Ein feindliches Wesen aus einer anderen Welt tritt in der Nähe heraus.',
      'Something has noticed you. A hostile being from another world steps out nearby.',
    ],
    [
      'Du bist zu Stein erstarrt und kannst drei Runden lang nichts tun.',
      'You are frozen like stone and can do nothing for three rounds.',
    ],
    [
      'Du tauschst den Platz mit dem Gegner, der dir am nächsten ist.',
      'You trade places with the enemy closest to you.',
    ],
    [
      'Alle deine Zauber dieser Stufe sind bis zur Rast weg.',
      'All your spells of this tier are gone until you rest.',
    ],
    [
      'Völlige Dunkelheit legt sich für fünf Runden über den nahen Umkreis. Kein Licht brennt darin.',
      'Total darkness covers the area around you for five rounds. No light burns in it.',
    ],
    [
      'Der Zauber zehrt an dir: Bis zur nächsten Rast hast du Nachteil auf alle Zauberproben.',
      'The spell drains you: until your next rest you have disadvantage on all spellcasting checks.',
    ],
  ],
};

export type MishapTable = keyof typeof MISHAPS;
/** Gezogenes Missgeschick: Tabelle und Augenzahl des W8. */
export interface Mishap {
  table: MishapTable;
  n: number;
}

const HIGH_TIER = 3;
export const mishapText = (m: Mishap, lang: 'de' | 'en'): string =>
  MISHAPS[m.table][m.n - 1]?.[lang === 'en' ? 1 : 0] ?? '';

/** Ergebnis einer Zauberprobe (steht an der Probe im Protokoll). */
export interface SpellCheck {
  name: string;
  tier: number;
  /** Natürliche 20: Würfel des Zaubers verdoppelt. */
  crit?: true;
  lost?: LostSpell;
  mishap?: Mishap;
  /** Aus einer Schriftrolle gewirkt: Sie ist zerfallen, der Zauber selbst bleibt unberührt. */
  scroll?: true;
}

/** Wurf auswerten; natürliche 1 misslingt immer, natürliche 20 gelingt immer. */
export function resolveSpellCheck(
  c: Sheet,
  spell: { name: string; tier: number },
  roll: RollResult,
  rng: Rng,
): { ok: boolean; result: SpellCheck } {
  const natural = attackD20(roll);
  if (natural === 20) return { ok: true, result: { ...spell, crit: true } };
  if (natural === 1) {
    if (isPriest(c)) return { ok: false, result: { ...spell, lost: 'penance' } };
    const table: MishapTable = spell.tier >= HIGH_TIER ? 'high' : 'low';
    const mishap = { table, n: rng(SD_MISHAP_SIDES) };
    return { ok: false, result: { ...spell, lost: 'rest', mishap } };
  }
  if (roll.total >= sdSpellDc(spell.tier)) return { ok: true, result: spell };
  return { ok: false, result: { ...spell, lost: 'rest' } };
}

const withoutLost = ({ lost: _lost, ...it }: SheetItem): SheetItem => it;

/** Zauber sperren bzw. (ohne `lost`) wieder freigeben. */
export const markSpell = (it: SheetItem, lost: LostSpell | undefined): SheetItem =>
  lost ? { ...it, lost } : withoutLost(it);

/** Lange Rast: verlorene Zauber zurück; eine Buße leistet man erst am Tisch. */
export const restSpell = (it: SheetItem): SheetItem => (it.lost === 'rest' ? withoutLost(it) : it);

/** Zauber mit diesem Namen, lieber einer, der noch geht. */
export function findSdSpell(
  c: Pick<Character, 'templateId' | 'items'>,
  name: string,
): SheetItem | null {
  const same = c.items.filter((it) => it.name === name && isSdSpell(c, it));
  return same.find((it) => !it.lost) ?? same[0] ?? null;
}

const id = z.string().min(1).max(64);
export const sdMessages = [
  /** Shadowdark: Zauberprobe; der Server rechnet Bonus und SG vom Bogen. */
  z.object({
    type: z.literal('spell.check'),
    /** Heilender Zauber: wen er heilt; leer = sich selbst. */
    heal: healSchema.optional(),
    as: id,
    item: z.string().min(1).max(80),
    hidden: z.boolean().optional(),
    advantage: z.enum(['advantage', 'normal', 'disadvantage']).optional(),
    /** Figur, die leuchten soll (Zauber „Licht“). */
    targetId: id.optional(),
    ...handShape,
  }),
  /** Shadowdark: sterbende Figur daneben stabilisieren (Intelligenz SG 15). */
  z.object({
    type: z.literal('death.stabilize'),
    as: id,
    targetId: id,
    advantage: z.enum(['advantage', 'normal', 'disadvantage']).optional(),
    ...handShape,
  }),
] as const;
