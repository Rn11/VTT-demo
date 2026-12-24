import { z } from 'zod';
import { BUFFS, type BuffKey } from './buffs';
import { classLevel } from './class-features';
import { sumTerms, type RolledDiceTerm, type RollResult, type Rng } from './dice';
import { castingCost } from './economy';
import { ROUNDS_PER_MINUTE } from './save';
import { abilityModifier, fieldNumber } from './sheets';
import type { Character, SheetItem } from './types';

/**
 * Metamagie (D&D 5e, SRD 5.1): Der Zauberer verändert einen Zauber beim Wirken und zahlt mit
 * Zauberpunkten. Gewählt im Bogen (`metamagic1` …); „Verstärkt“ wirkt erst am gewürfelten Schaden.
 */

/** Beim Wirken wählbar (höchstens eine je Zauber). */
export const CAST_METAMAGICS = [
  'careful',
  'distant',
  'extended',
  'heightened',
  'quickened',
  'subtle',
  'twinned',
] as const;
export type CastMetamagic = (typeof CAST_METAMAGICS)[number];

export const METAMAGICS = [...CAST_METAMAGICS, 'empowered'] as const;
export type Metamagic = (typeof METAMAGICS)[number];

export const METAMAGIC_KEYS = ['metamagic1', 'metamagic2', 'metamagic3', 'metamagic4'] as const;

export const metaSchema = z.enum(CAST_METAMAGICS);

type Sheet = Pick<Character, 'templateId' | 'values'>;

const FIXED_COST: Readonly<Record<Exclude<Metamagic, 'twinned'>, number>> = {
  careful: 1,
  distant: 1,
  empowered: 1,
  extended: 1,
  heightened: 3,
  quickened: 2,
  subtle: 1,
};

/** Kosten in Zauberpunkten; Zwilling: Grad des Zaubers, Zaubertrick 1. */
export const metaCost = (meta: Metamagic, level: number): number =>
  meta === 'twinned' ? Math.max(1, level) : FIXED_COST[meta];

/** Wie viele Metamagie-Arten der Bogen kennt. */
export function metaSlots(c: Sheet): number {
  const level = classLevel(c, 'sorcerer');
  return level >= 17 ? 4 : level >= 10 ? 3 : level >= 3 ? 2 : 0;
}

/** Gewählte Metamagie, die zur Stufe passt. */
export function knownMetamagic(c: Sheet): Metamagic[] {
  const chosen = METAMAGIC_KEYS.slice(0, metaSlots(c)).flatMap((k) =>
    METAMAGICS.filter((m) => m === c.values[k]),
  );
  return [...new Set(chosen)];
}

/** Charisma-Modifikator, mindestens 1: verschonte Ziele bzw. neu gewürfelte Würfel. */
export const metaCount = (c: Sheet): number =>
  Math.max(1, abilityModifier(fieldNumber(c.values['cha']) ?? 10));

/** Zauber im Bogen zum Namen eines Wurfs („Feuerball (Grad 4)“); null = kein Zauber. */
export function spellByLabel(
  c: Pick<Character, 'templateId' | 'items'> | null | undefined,
  label: string | undefined,
): SheetItem | null {
  if (!c || c.templateId !== 'dnd5e' || !label) return null;
  const plain = label.trim().replace(/ ⚔$/, '');
  const spells = c.items.filter((it) => it.kind === 'ability' && it.level !== undefined);
  return (
    spells.find((it) => it.name === plain) ??
    spells.find((it) => plain.replace(/ \([^()]*\d\)$/, '') === it.name) ??
    null
  );
}

const AREA =
  /radius|kegel|\bcone\b|kugel|sphere|linie|\bline\b|zylinder|cylinder|würfel \d|\bcube\b/i;

const SELF = /\bselbst\b|\bself\b/i;
/** Trifft schon von sich aus mehrere. */
const SEVERAL =
  /^(sengender strahl|scorching ray|magisches geschoss|magic missile|säurespritzer|acid splash|schauerlicher strahl|eldritch blast)\b/i;

/** Warum die Metamagie hier nicht geht. */
export type MetaProblem = 'metaAction' | 'metaTwin' | 'metaDuration' | 'metaSave';

export interface MetaCast {
  /** Zahl der Ziele. */
  targets: number;
  /** Verlangt der Zauber einen Rettungswurf? */
  save: boolean;
  /** Dauer in Runden; fehlt = keine. */
  rounds?: number;
  buff?: BuffKey;
}

/** Passt die Metamagie zum Zauber? null = ja. */
export function metaProblem(
  meta: CastMetamagic,
  it: Pick<SheetItem, 'name' | 'note'>,
  cast: MetaCast,
): MetaProblem | null {
  const info = it.note.split(' – ')[0] ?? '';
  switch (meta) {
    case 'quickened':
      return castingCost(it.note) === 'action' ? null : 'metaAction';
    case 'heightened':
    case 'careful':
      return cast.save && cast.targets > 0 ? null : 'metaSave';
    case 'extended':
      return (cast.rounds ?? 0) >= ROUNDS_PER_MINUTE ? null : 'metaDuration';
    case 'twinned': {
      const def = cast.buff && BUFFS[cast.buff];
      const single =
        !AREA.test(info) &&
        !SELF.test(info) &&
        !SEVERAL.test(it.name) &&
        (!def || (def.targets === 1 && !def.targetsPerLevel));
      return single && cast.targets === 2 ? null : 'metaTwin';
    }
    default:
      return null;
  }
}

/** Neu würfeln lohnt sich für Augen bis zur Hälfte. */
const isLow = (value: number, sides: number): boolean => value * 2 <= sides;

/**
 * Verstärkter Zauber: die niedrigsten Schadenswürfel (höchstens `count`, nur unter dem
 * Durchschnitt) neu würfeln; das neue Ergebnis gilt. null = nichts zu verbessern.
 */
export function empowerRoll(
  roll: RollResult,
  count: number,
  rng: Rng,
): { roll: RollResult; dice: number } | null {
  const plain = (t: RollResult['terms'][number]): t is RolledDiceTerm =>
    t.type === 'dice' && t.sign === 1 && !t.keep && !t.success && !t.explode && !t.tens;
  const low = roll.terms
    .flatMap((t, term) =>
      plain(t)
        ? t.rolls.flatMap((d, die) =>
            d.kept && isLow(d.value, t.sides) ? [{ term, die, lost: t.sides / 2 - d.value }] : [],
          )
        : [],
    )
    .sort((a, b) => b.lost - a.lost)
    .slice(0, count);
  if (!low.length) return null;
  const terms = roll.terms.map((t, term) => {
    const picked = new Set(low.filter((x) => x.term === term).map((x) => x.die));
    if (t.type !== 'dice' || !picked.size) return t;
    const rolls = t.rolls.flatMap((d, i) =>
      picked.has(i)
        ? [
            { value: d.value, kept: false, rerolled: true as const },
            { value: rng(t.sides), kept: true },
          ]
        : [d],
    );
    return { ...t, rolls, subtotal: rolls.reduce((n, d) => (d.kept ? n + d.value : n), 0) };
  });
  // Ab hier zählen auch Würfel des Servers.
  const { hand: _hand, ...rest } = roll;
  return { roll: { ...rest, terms, total: sumTerms(terms) }, dice: low.length };
}

/** „Verstärkter Zauber“ steht am Schaden noch offen (nur für den Wirker und die SL). */
export interface EmpowerOffer {
  as: string;
  owner: string | null;
  /** Kampfrunde und Zug des Zaubers (Zug nur Server und SL); fehlt = außerhalb des Kampfs. */
  round?: number;
  turn?: string;
  /** Im eigenen Zug gewirkt: Mit dessen Ende verfällt das Angebot. */
  ownTurn?: boolean;
}
