import type { Combat, Combatant } from './combat';

/**
 * Kurze Folgen von Treffern an einem Kampfteilnehmer (D&D 5e, SRD 5.2.1): Auslaugen, Plagen,
 * Verlangsamen, Schenkelhieb, erschüttert (Betäubender Schlag widerstanden), Taumelhieb (Nachteil auf
 * den nächsten Rettungswurf; keine Gelegenheitsangriffe), Trümmerhieb (+5 für den nächsten Angriff
 * eines anderen), irritiert. Sie enden mit dem Zug dessen, der sie gesetzt hat, „irritiert“ mit dem
 * nächsten Zug des Betroffenen; Spieler sehen nur die Art, nicht den Urheber.
 */

export const MARK_KINDS = [
  'sap',
  'vex',
  'slow',
  'hamstring',
  'shaken',
  'staggered',
  'offGuard',
  'sundered',
  'dazed',
] as const;
export type MarkKind = (typeof MARK_KINDS)[number];

export interface CombatMark {
  kind: MarkKind;
  /** Teilnehmer, der die Marke gesetzt hat (nur Server und SL). */
  by?: string;
  /** Nachricht des Angriffs; fällt der Treffer nachträglich weg, geht die Marke mit. */
  src?: string;
  /** Plagen bzw. Irritieren im laufenden Zug gesetzt: überdauert dessen Ende. */
  fresh?: boolean;
}

const SLOW_M = 3;
const HAMSTRING_M = 4.5;
/** Trümmerhieb: Bonus auf den nächsten Angriff eines anderen gegen das Ziel. */
export const SUNDER_BONUS = 5;

const has = (marks: readonly CombatMark[] | undefined, kind: MarkKind): boolean =>
  !!marks?.some((m) => m.kind === kind);

/** Bewegungsrate nach Marken; gleiche Marken wirken nur einmal. */
export function markedSpeed(base: number, marks: readonly CombatMark[] | undefined): number {
  if (!marks?.length) return base;
  const less = (has(marks, 'slow') ? SLOW_M : 0) + (has(marks, 'hamstring') ? HAMSTRING_M : 0);
  const left = Math.max(0, base - less);
  return has(marks, 'shaken') ? left / 2 : left;
}

const withMarks = (c: Combatant, marks: readonly CombatMark[]): Combatant => {
  const { marks: _m, ...rest } = c;
  return marks.length ? { ...rest, marks: [...marks] } : rest;
};

/** Marken der Teilnehmer filtern; unverändert dasselbe Objekt. */
function keepMarks(combat: Combat, keep: (m: CombatMark, c: Combatant) => boolean): Combat {
  let changed = false;
  const combatants = combat.combatants.map((c) => {
    const kept = c.marks?.filter((m) => keep(m, c));
    if (!kept || kept.length === c.marks!.length) return c;
    changed = true;
    return withMarks(c, kept);
  });
  return changed ? { ...combat, combatants } : combat;
}

/** Marke setzen; dieselbe Art desselben Urhebers wird ersetzt. */
export function addMark(combat: Combat, targetId: string, mark: CombatMark): Combat {
  return {
    ...combat,
    combatants: combat.combatants.map((c) =>
      c.id === targetId
        ? withMarks(c, [
            ...(c.marks ?? []).filter((m) => m.kind !== mark.kind || m.by !== mark.by),
            mark,
          ])
        : c,
    ),
  };
}

/** Marken eines Angriffs zurücknehmen, auf Wunsch nur eine Art. */
export const dropMarksOf = (combat: Combat, src: string, kind?: MarkKind): Combat =>
  keepMarks(combat, (m) => m.src !== src || (kind !== undefined && m.kind !== kind));

/** Angriff verbraucht: Auslaugen am Angreifer, Plagen, erschüttert und ein Trümmerhieb am Ziel. */
export function consumeMarks(
  combat: Combat,
  attackerId: string | undefined,
  targetId: string | undefined,
): Combat {
  // Ein Angriff bekommt höchstens einen Bonus: Der zweite Trümmerhieb bleibt stehen.
  const sundered = sunderOn(
    combat.combatants.find((c) => c.id === targetId),
    attackerId,
  );
  return keepMarks(combat, (m, c) => {
    if (c.id === attackerId && m.kind === 'sap') return false;
    if (c.id !== targetId) return true;
    if (m === sundered) return false;
    return !(m.kind === 'shaken' || (m.kind === 'vex' && m.by === attackerId));
  });
}

/** Trümmerhieb, der einem Angriff gegen den Teilnehmer hilft: nie dem, der ihn gesetzt hat. */
const sunderOn = (
  target: Combatant | undefined,
  attackerId: string | undefined,
): CombatMark | undefined =>
  target?.marks?.find((m) => m.kind === 'sundered' && m.by !== attackerId);
export const isSunderedFor = (
  target: Combatant | undefined,
  attackerId: string | undefined,
): boolean => !!sunderOn(target, attackerId);

/** Rettungswurf gewürfelt: „taumelnd“ ist verbraucht. */
export const consumeStagger = (combat: Combat, ids: ReadonlySet<string>): Combat =>
  keepMarks(combat, (m, c) => m.kind !== 'staggered' || !ids.has(c.id));

export const isStaggered = (c: Combatant | undefined): boolean => has(c?.marks, 'staggered');
/** Keine Gelegenheitsangriffe bis zum nächsten Zug dessen, der den Taumelhieb setzte. */
export const isOffGuard = (c: Combatant | undefined): boolean => has(c?.marks, 'offGuard');
/** Im Zug nur eines: Bewegung, Aktion oder Bonusaktion. Im laufenden Zug gesetzt, zählt es ab dem nächsten. */
export const isDazed = (c: Combatant | undefined): boolean =>
  !!c?.marks?.some((m) => m.kind === 'dazed' && !m.fresh) || !!c?.effects.some((e) => e.daze);
/** Irritiert und schon gehandelt: keine Bewegung mehr in diesem Zug. */
export const dazedStill = (c: Combatant | undefined): boolean =>
  isDazed(c) && !!(c?.action || c?.bonus);
export const isSapped = (c: Combatant | undefined): boolean => has(c?.marks, 'sap');
export const isShaken = (c: Combatant | undefined): boolean => has(c?.marks, 'shaken');
export const isVexedBy = (c: Combatant | undefined, attackerId: string | undefined): boolean =>
  !!attackerId && !!c?.marks?.some((m) => m.kind === 'vex' && m.by === attackerId);

/**
 * Zugwechsel: Beginnt der Zug des Urhebers, enden seine Marken; Plagen endet erst mit dem Ende
 * seines nächsten Zugs. Marken ohne Urheber im Kampf fallen weg.
 */
export function ageMarks(
  combat: Combat,
  leaving: ReadonlySet<string>,
  acting: ReadonlySet<string>,
): Combat {
  if (!combat.combatants.some((c) => c.marks)) return combat;
  const present = new Set(combat.combatants.map((c) => c.id));
  const aged: Combat = {
    ...combat,
    combatants: combat.combatants.map((c) =>
      c.marks
        ? withMarks(
            c,
            c.marks.flatMap((m): CombatMark[] => {
              if (m.kind === 'dazed') {
                if (!leaving.has(c.id)) return [m];
                const { fresh, ...rest } = m;
                return fresh ? [rest] : [];
              }
              if (!m.by || !present.has(m.by)) return [];
              if (m.kind !== 'vex') return acting.has(m.by) ? [] : [m];
              if (!leaving.has(m.by)) return [m];
              const { fresh, ...rest } = m;
              return fresh ? [rest] : [];
            }),
          )
        : c,
    ),
  };
  return aged;
}
