import type { EffectMods } from '@vtt/shared';
import { diceExpr, t, type TextKey } from '../i18n';
import { damageTypeName } from '../components/DamageType';

/** Dauer in den Einheiten der Eingabe; ein Rundenwert von 6 Sekunden wie überall. */
export const DURATION_UNITS = [
  { key: 'rounds', rounds: 1 },
  { key: 'minutes', rounds: 10 },
  { key: 'hours', rounds: 600 },
] as const;
export type DurationUnit = (typeof DURATION_UNITS)[number]['key'] | 'open';

/** Runden aus der Eingabe; null = ohne Ende. */
export function toRounds(n: number, unit: DurationUnit): number | null {
  const found = DURATION_UNITS.find((u) => u.key === unit);
  return found ? n * found.rounds : null;
}

/** Größte Einheit, in der die Dauer glatt aufgeht. */
export function fromRounds(rounds: number | null): { n: number; unit: DurationUnit } {
  if (rounds === null) return { n: 1, unit: 'open' };
  const unit = DURATION_UNITS.findLast((u) => rounds % u.rounds === 0)!;
  return { n: rounds / unit.rounds, unit: unit.key };
}

/** Restdauer für Marken: „7 Rd.“, „5 Min.“, „∞“. */
export function durationLeft(rounds: number | null): string {
  if (rounds === null) return '∞';
  const long = rounds >= 100;
  return long
    ? t('effectMinutesLeft', { n: Math.ceil(rounds / 10) })
    : t('effectLeft', { n: rounds });
}

const sign = (n: number): string => `${n < 0 ? '−' : '+'}${String(Math.abs(n))}`;
const bonus = (s: string): string => diceExpr(s).replace(/-/g, '−');

/** Folgen eines Effekts als kurze Liste („Angriff +1W4, RK +2“). */
export function effectSummary(mods: EffectMods): string {
  const rolls = (['attack', 'damage', 'save', 'check'] as const).flatMap((f) => {
    const value = mods[f];
    return value ? [`${t(`effectMod_${f}` as TextKey)} ${bonus(value)}`] : [];
  });
  const modes = (['attack', 'save', 'check'] as const).flatMap((f) => {
    const mode = mods[`${f}Mode`];
    if (!mode) return [];
    const word = t(mode === 'advantage' ? 'advAdvantage' : 'advDisadvantage');
    return [`${t(`effectMod_${f}` as TextKey)}: ${word}`];
  });
  const { ac, speed, turn } = mods;
  return [
    ...rolls,
    ...modes,
    ...(ac ? [`${t('effectMod_ac')} ${sign(ac)}`] : []),
    ...(speed ? [`${t('effectMod_speed')} ${sign(speed)} m`] : []),
    ...(turn
      ? [
          t(turn.kind === 'heal' ? 'effectTurnHeals' : 'effectTurnHurts', {
            dice: diceExpr(turn.roll),
            type: turn.damageType ? ` ${damageTypeName(turn.damageType)}` : '',
          }),
        ]
      : []),
  ].join(', ');
}
