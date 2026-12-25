import { z } from 'zod';
import { BUFFS, type BuffKey } from './buffs';
import { classLevel } from './class-features';
import type { DamageType } from './damage';
import { rulesOf, type Edition } from './edition';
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
  'transmuted',
  'twinned',
] as const;
export type CastMetamagic = (typeof CAST_METAMAGICS)[number];

export const METAMAGICS = [...CAST_METAMAGICS, 'empowered', 'seeking'] as const;
export type Metamagic = (typeof METAMAGICS)[number];

/** Erst seit dem Regelstand 2024. */
const LATE: readonly Metamagic[] = ['seeking', 'transmuted'];
/** Arten, die der Regelstand kennt. */
export const metamagicsOf = (edition: Edition): Metamagic[] =>
  METAMAGICS.filter((m) => rulesOf(edition).metamagic.more || !LATE.includes(m));

/** Verwandelter Zauber: diese Schadensarten lassen sich gegeneinander tauschen. */
export const TRANSMUTE_TYPES = [
  'acid',
  'cold',
  'fire',
  'lightning',
  'poison',
  'thunder',
] as const satisfies readonly DamageType[];
export type TransmuteType = (typeof TRANSMUTE_TYPES)[number];
export const canTransmute = (type: DamageType | undefined): type is TransmuteType =>
  (TRANSMUTE_TYPES as readonly unknown[]).includes(type);
export const metaTypeSchema = z.enum(TRANSMUTE_TYPES);

export const METAMAGIC_KEYS = [
  'metamagic1',
  'metamagic2',
  'metamagic3',
  'metamagic4',
  'metamagic5',
  'metamagic6',
] as const;

export const metaSchema = z.enum(CAST_METAMAGICS);

type Sheet = Pick<Character, 'templateId' | 'values'>;

const FIXED_COST: Readonly<Record<Exclude<Metamagic, 'twinned' | 'heightened'>, number>> = {
  careful: 1,
  distant: 1,
  empowered: 1,
  extended: 1,
  quickened: 2,
  seeking: 1,
  subtle: 1,
  transmuted: 1,
};

/** Kosten in Zauberpunkten; Zwilling 2014: Grad des Zaubers, Zaubertrick 1. */
export function metaCost(edition: Edition, meta: Metamagic, level: number): number {
  const { heightened, twin } = rulesOf(edition).metamagic;
  if (meta === 'heightened') return heightened;
  if (meta === 'twinned') return twin === 'upcast' ? 1 : Math.max(1, level);
  return FIXED_COST[meta];
}

/** Wie viele Metamagie-Arten der Bogen kennt. */
export function metaSlots(edition: Edition, c: Sheet): number {
  const level = classLevel(c, 'sorcerer');
  return rulesOf(edition).metamagic.slots.find(([from]) => level >= from)?.[1] ?? 0;
}

/** Gewählte Metamagie, die zur Stufe passt. */
export function knownMetamagic(edition: Edition, c: Sheet): Metamagic[] {
  const chosen = METAMAGIC_KEYS.slice(0, metaSlots(edition, c)).flatMap((k) =>
    metamagicsOf(edition).filter((m) => m === c.values[k]),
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

/** Höhere Plätze treffen weitere Ziele („+1 Ziel je höherem Grad“). */
const MORE_TARGETS = /\+\s*(?:1|ein|one)\w*\s+(?:\p{L}+\s+)?(?:ziel|target|kreatur|creature)/iu;

const SELF = /\bselbst\b|\bself\b/i;
/** Trifft schon von sich aus mehrere. */
const SEVERAL =
  /^(sengender strahl|scorching ray|magisches geschoss|magic missile|säurespritzer|acid splash|schauerlicher strahl|eldritch blast)\b/i;

/** Warum die Metamagie hier nicht geht. */
export type MetaProblem =
  'metaAction' | 'metaTwin' | 'metaTwinUpcast' | 'metaDuration' | 'metaSave' | 'metaTransmute';

export interface MetaCast {
  /** Zahl der Ziele. */
  targets: number;
  /** Verlangt der Zauber einen Rettungswurf? */
  save: boolean;
  /** Dauer in Runden; fehlt = keine. */
  rounds?: number;
  buff?: BuffKey;
  damageType?: DamageType;
  /** Verwandelter Zauber: gewünschte Art. */
  into?: TransmuteType;
}

/** Passt die Metamagie zum Zauber? null = ja. */
export function metaProblem(
  edition: Edition,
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
    case 'transmuted':
      return canTransmute(cast.damageType) && cast.into && cast.into !== cast.damageType
        ? null
        : 'metaTransmute';
    case 'extended':
      return (cast.rounds ?? 0) >= ROUNDS_PER_MINUTE ? null : 'metaDuration';
    case 'twinned': {
      const def = cast.buff && BUFFS[cast.buff];
      if (rulesOf(edition).metamagic.twin === 'upcast') {
        const more = def ? def.targetsPerLevel > 0 : MORE_TARGETS.test(it.note);
        return more && cast.targets >= 2 ? null : 'metaTwinUpcast';
      }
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

/** Die niedrigsten Schadenswürfel (höchstens `count`, nur unter dem Durchschnitt). */
function lowDice(roll: RollResult, count: number): { term: number; die: number; sides: number }[] {
  const plain = (t: RollResult['terms'][number]): t is RolledDiceTerm =>
    t.type === 'dice' && t.sign === 1 && !t.keep && !t.success && !t.explode && !t.tens;
  return roll.terms
    .flatMap((t, term) =>
      plain(t)
        ? t.rolls.flatMap((d, die) =>
            d.kept && isLow(d.value, t.sides)
              ? [{ term, die, sides: t.sides, lost: t.sides / 2 - d.value }]
              : [],
          )
        : [],
    )
    .sort((a, b) => b.lost - a.lost)
    .slice(0, count);
}

/** Welche Würfel dabei neu fallen, in der Reihenfolge von `empowerRoll`; null = keine. */
export function empowerDice(roll: RollResult, count: number): string | null {
  const low = lowDice(roll, count);
  const parts = roll.terms.flatMap((_, term) => {
    const mine = low.filter((x) => x.term === term);
    return mine.length ? [`${mine.length}d${mine[0]!.sides}`] : [];
  });
  return parts.length ? parts.join('+') : null;
}

/**
 * Verstärkter Zauber: die niedrigsten Schadenswürfel neu würfeln; das neue Ergebnis gilt.
 * `own` = auch die neuen fielen am Tisch. null = nichts zu verbessern.
 */
export function empowerRoll(
  roll: RollResult,
  count: number,
  rng: Rng,
  own = false,
): { roll: RollResult; dice: number } | null {
  const low = lowDice(roll, count);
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
  // Wirft der Server die neuen, ist es nicht mehr nur der Wurf vom Tisch.
  const { hand, ...rest } = roll;
  return {
    roll: { ...rest, ...(hand && own ? { hand } : {}), terms, total: sumTerms(terms) },
    dice: low.length,
  };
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
