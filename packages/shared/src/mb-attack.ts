import { z } from 'zod';
import { handShape } from './hand-schema';
import { attackD20 } from './attack';
import type { RollResult } from './dice';
import { coverChoiceSchema } from './cover';
import { MB_FIELDS, isMb, mbNumber, type MbBreak } from './mb-rules';
import { mbGiftsWith, mbSureGifts } from './mb-gifts';
import { maxOf } from './percentDuel';
import type { Character, Message, SheetItem } from './types';

/**
 * Kampf in Mörk Borg: Es würfeln nur die Spieler. Greifen sie an, würfeln sie gegen die DR des
 * Gegners; greift ein Gegner an, wehren sie sich mit Gewandtheit. Omen ändern den letzten Wurf,
 * solange der Schaden nicht angewendet ist.
 */

export const MB_OMEN_USES = ['max', 'reroll', 'less', 'calm', 'ease'] as const;
/** Höchster Schaden, neu würfeln, 1W6 weniger Schaden, Krit/Patzer aufheben, DR −4. */
export type MbOmenUse = (typeof MB_OMEN_USES)[number];
export const MB_EASE = 4;

const id = z.string().min(1).max(64);
const itemName = z.string().min(1).max(80);
export const mbMessages = [
  /** Angriff mit einer Waffe (Schnellwurf `label`) des eigenen Bogens auf eine Figur. */
  z.object({
    type: z.literal('mb.attack'),
    as: id,
    label: z.string().trim().min(1).max(120),
    targetId: id,
    hidden: z.boolean().optional(),
    cover: coverChoiceSchema.optional(),
    ...handShape,
  }),
  /** Angriff eines Gegners abwehren. */
  z.object({ type: z.literal('mb.defend'), messageId: id, ...handShape }),
  /** Schild opfern: Der Treffer richtet keinen Schaden an. */
  z.object({ type: z.literal('mb.shield'), messageId: id }),
  /** Omen am Wurf einsetzen. */
  z.object({
    type: z.literal('mb.omen'),
    messageId: id,
    characterId: id,
    use: z.enum(MB_OMEN_USES),
    ...handShape,
  }),
  /** Gabe am Treffer: mehr Schaden (Angreifer) oder nur 1 Schaden (Getroffener). */
  z.object({ type: z.literal('mb.strike'), messageId: id, characterId: id, item: itemName }),
  /** Gabe oder Heilmittel anwenden, auf sich oder die Figur `targetId` direkt daneben. */
  z.object({ type: z.literal('mb.use'), as: id, item: itemName, targetId: id.optional() }),
  /** Verbessern nach dem Abenteuer (SL): ein Bogen oder alle Spielercharaktere. */
  z.object({
    type: z.literal('mb.improve'),
    characterId: id.optional(),
    lang: z.enum(['de', 'en']).optional(),
  }),
  /** Moral prüfen (SL): ein Gegner oder alle im Kampf. */
  z.object({ type: z.literal('mb.morale'), characterId: id.optional() }),
] as const;

export interface MbAttack {
  /** Wer würfelt: der Angreifer oder der Verteidiger. */
  side: 'attack' | 'defense';
  /** Ansage: wartet auf den Abwehrwurf (true) bzw. ist abgewehrt (false); fehlt = ausgewürfelt. */
  open?: boolean;
  dr: number;
  /** Bögen der Beteiligten; Spieler sehen nur die von Spielercharakteren. */
  attacker?: string;
  defender?: string;
  /** Angreifer bzw. Ziel führt die SL. */
  gmAttacker?: true;
  gmDefender?: true;
  /** Spieler, dem das Ziel gehört (nur Server): Er sieht den Angriff auch im Dunkeln. */
  owner?: string;
  /** Wehrloses Ziel: trifft immer. */
  helpless?: true;
  crit?: true;
  fumble?: true;
  /** Schaden verdoppelt. */
  doubled?: true;
  /** Rüstung des Getroffenen: Würfel und Ergebnis. */
  armor?: { die: number; value: number };
  /** Schild zählt mit (1 Schaden weniger) bzw. wurde geopfert. */
  shield?: true;
  sacrificed?: true;
  /** Die Rüstung des Getroffenen verliert mit dem Schaden eine Stufe. */
  worn?: true;
  /** Schaden ist angewendet: Schild und Omen kommen zu spät. */
  applied?: true;
  /** Eingesetzte Omen. */
  calmed?: true;
  eased?: true;
  maxed?: true;
  less?: number;
  /** Zusatzschaden und „nur 1 Schaden“ aus Gaben. */
  extra?: number;
  thick?: true;
  /** Angaben zum Auflösen (nur Server). */
  source?: { as: string; label: string; damage: string; broke?: MbBreak };
}

export interface MbVerdict {
  hit: boolean;
  crit: boolean;
  fumble: boolean;
  doubled: boolean;
}

/** Wurf auswerten: Natürliche 20 gelingt, natürliche 1 misslingt immer. */
export function mbVerdict(
  mb: Pick<MbAttack, 'side' | 'dr' | 'helpless' | 'calmed' | 'eased'>,
  roll: RollResult,
): MbVerdict {
  if (mb.helpless) return { hit: true, crit: false, fumble: false, doubled: false };
  const natural = attackD20(roll);
  const dr = mb.dr - (mb.eased ? MB_EASE : 0);
  const success = natural === 20 || (natural !== 1 && roll.total >= dr);
  const crit = natural === 20 && !mb.calmed;
  const fumble = natural === 1 && !mb.calmed;
  const attacking = mb.side === 'attack';
  return {
    hit: attacking ? success : !success,
    crit,
    fumble,
    doubled: attacking ? crit : fumble,
  };
}

const scale = (roll: RollResult, by: number): RollResult => ({ ...roll, total: roll.total * by });
/** Schaden verdoppeln bzw. die Verdopplung aufheben; die Würfel bleiben, wie sie liegen. */
export const mbDouble = (roll: RollResult, on: boolean): RollResult => scale(roll, on ? 2 : 0.5);

/** Höchster Schaden der Waffe. */
export const mbMaxDamage = (expression: string): number => Math.max(0, maxOf(expression));

type Attacked = Pick<Message, 'roll' | 'attack'>;

/** Omen, die dieser Bogen an diesem Angriff sinnvoll einsetzen kann (Schaden noch nicht angewendet). */
export function mbOmenUses(
  c: Pick<Character, 'id' | 'templateId' | 'values'>,
  { roll, attack }: Attacked,
): MbOmenUse[] {
  const mb = attack?.mb;
  if (!mb || !attack || !roll || mb.open || mb.sacrificed || mb.applied) return [];
  if (mbNumber(c, MB_FIELDS.omens) <= 0) return [];
  const isAttacker = mb.attacker === c.id;
  const isDefender = mb.defender === c.id;
  if (!isAttacker && !isDefender) return [];
  const rolled = mb.side === 'attack' ? isAttacker : isDefender;
  const hit = attack.targets.some((x) => x.outcome !== 'miss');
  const { doubled } = mb;
  const max = attack.damage ? mbMaxDamage(attack.damage.expression) * (doubled ? 2 : 1) : 0;
  const good = mb.side === 'attack' ? hit : !hit;
  const natural = attackD20(roll);
  const free = !mb.helpless;
  return [
    ...(isAttacker &&
    hit &&
    attack.damage &&
    !mb.maxed &&
    !mb.thick &&
    attack.damage.total - (mb.extra ?? 0) < max
      ? (['max'] as const)
      : []),
    ...(rolled && free ? (['reroll'] as const) : []),
    ...(isDefender && hit && attack.damage && !mb.thick ? (['less'] as const) : []),
    ...(free && (mb.crit || mb.fumble) ? (['calm'] as const) : []),
    ...(rolled &&
    free &&
    !good &&
    !mb.eased &&
    natural !== 1 &&
    natural !== 20 &&
    roll.total >= mb.dr - MB_EASE
      ? (['ease'] as const)
      : []),
  ];
}

/** Kann der Getroffene noch seinen Schild opfern? */
export const mbCanSacrifice = ({ attack }: Attacked): boolean =>
  !!attack?.mb?.shield &&
  !attack.mb.sacrificed &&
  !attack.mb.applied &&
  !!attack.damage &&
  attack.targets.some((x) => x.outcome !== 'miss');

/** Gaben, die dieser Bogen am Treffer einsetzen kann: je Angriff eine auf jeder Seite. */
export function mbStrikeGifts(
  c: Pick<Character, 'id' | 'templateId' | 'items'>,
  { attack }: Attacked,
): SheetItem[] {
  const mb = attack?.mb;
  if (!mb || !attack?.damage || mb.open || mb.sacrificed || mb.applied) return [];
  if (attack.targets.every((x) => x.outcome === 'miss')) return [];
  if (mb.attacker === c.id && !mb.extra) return mbGiftsWith(c, 'boost');
  // Dämpfen Rüstung und Schild schon auf 1, brächte die Gabe nichts.
  const taken = attack.damage.total - (attack.targets[0]?.armor ?? 0);
  return mb.defender === c.id && !mb.thick && taken > 1 ? mbGiftsWith(c, 'thick') : [];
}

// ---------------------------------------------------------------------------------------------
// Freie Proben und Kräfte

type Rolled = Partial<Pick<Message, 'roll' | 'attack' | 'save' | 'check'>>;

/** Misslungene Probe dieses Bogens; `roll` fehlt nicht mehr. */
function failedCheck({ check }: Rolled, characterId: string) {
  const x = check?.targets.find((t) => t.characterId === characterId);
  return check && x?.roll && x.outcome === 'fail' ? { check, roll: x.roll } : null;
}

/**
 * Kann ein Omen diesen Wurf erleichtern (DR −4)? Nur, wenn es den Fehlschlag rettet; bei
 * verdeckter DR immer, sonst verriete das Angebot sie. Wurf ohne DR: immer, der Tisch entscheidet.
 */
export function mbMayEase(c: Pick<Character, 'id' | 'templateId'>, m: Rolled): boolean {
  if (!isMb(c)) return false;
  if (!m.check) return !!m.roll && !m.attack && !m.save && attackD20(m.roll) !== null;
  const failed = failedCheck(m, c.id);
  if (!failed) return false;
  const { check, roll } = failed;
  if (check.power && attackD20(roll) === 1) return false;
  return check.dc === undefined || check.dcHidden === true || roll.total + MB_EASE >= check.dc;
}

/** Gleichwertig zu „DR −4“: 4 mehr auf den Wurf. */
export const mbEased = (roll: RollResult): RollResult => ({
  ...roll,
  expression: `${roll.expression}+${MB_EASE}`,
  terms: [...roll.terms, { type: 'number', sign: 1, value: MB_EASE }],
  total: roll.total + MB_EASE,
  luck: 'omens',
});

/** Gaben, mit denen diese misslungene Probe doch gelingt (nicht bei Kräften, Schlössern, Fallen). */
export function mbRescues(
  c: Pick<Character, 'id' | 'templateId' | 'items'>,
  m: Rolled,
): SheetItem[] {
  const check = failedCheck(m, c.id)?.check;
  return check && !check.power && !check.deed && !check.spell ? mbSureGifts(c, check.field) : [];
}
