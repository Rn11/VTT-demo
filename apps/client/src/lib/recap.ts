import {
  JOURNAL_BODY_MAX,
  STATS_GM,
  dieAverage,
  type DieStats,
  type RollerStats,
  type StatsResponse,
} from '@vtt/shared';
import { t } from '../i18n';

const num = (n: number) => n.toLocaleString(t('timeLocale'));

export const rollerName = (r: RollerStats): string => (r.id === STATS_GM ? t('asGm') : r.name);

/** Durchschnitt in der Schreibweise der Oberfläche, „–“ ohne Würfe. */
export function averageText(s: DieStats): string {
  const avg = dieAverage(s);
  return avg === null ? '–' : num(avg);
}

function rollLine(r: RollerStats): string {
  const dice = [
    { die: 20, s: r.d20 },
    { die: 100, s: r.d100 },
  ]
    .filter(({ s }) => s.count > 0)
    .map(({ die, s }) =>
      t('recapDie', {
        die: `${t('diceLetter')}${die}`,
        avg: averageText(s),
        crits: s.crits,
        fumbles: s.fumbles,
      }),
    );
  return `- ${[t('recapRolls', { name: rollerName(r), n: r.rolls }), ...dice].join('; ')}`;
}

const block = (title: string, lines: string[]) =>
  lines.length > 0 ? [`${title}\n${lines.join('\n')}`] : [];

/** Rückblick als Tagebuch-Eintrag; null = noch nichts zu berichten. */
export function recapEntry(stats: StatsResponse): { title: string; body: string } | null {
  const { session, recap: r } = stats;
  if (!session) return null;
  const locale = t('timeLocale');
  const time = (ms: number) =>
    new Date(ms).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  const body = [
    ...block(
      t('recapCombats'),
      r.combats.map((n, i) => `- ${t('recapCombat', { i: i + 1, rounds: n })}`),
    ),
    ...block(t('recapRewards'), [
      ...(r.xp > 0 ? [`- ${t('recapXp', { xp: num(r.xp) })}`] : []),
      ...(r.coins > 0 ? [`- ${t('recapCoins', { coins: num(r.coins) })}`] : []),
      ...r.loot.map((l) => `- ${l.name || t('lootParty')}: ${l.qty}× ${l.item}`),
    ]),
    ...block(
      t('recapLevelUps'),
      r.levelUps.map((l) => `- ${t('recapLevelUp', { name: l.name, level: l.level })}`),
    ),
    ...block(t('recapDice'), r.rolls.map(rollLine)),
  ];
  if (body.length === 0) return null;
  const head = t('recapTime', { from: time(session.from), to: time(session.to) });
  return {
    title: t('recapTitle', { date: new Date(session.from).toLocaleDateString(locale) }),
    body: [head, ...body].join('\n\n').slice(0, JOURNAL_BODY_MAX),
  };
}
