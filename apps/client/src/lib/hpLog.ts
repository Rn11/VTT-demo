import type { HpLog, HpLogTarget, Message } from '@vtt/shared';
import { t } from '../i18n';

/** „Ork: −7 TP“ bzw. „Ork: +5 TP“. */
export const hpLogLine = (x: HpLogTarget): string =>
  t('hpLogLine', { name: x.name, n: `${x.delta < 0 ? '−' : '+'}${Math.abs(x.delta)}` });

/** Ganzer Eintrag als Text (Protokoll-Datei). */
export const hpLogText = (hp: HpLog): string =>
  hp.targets.map(hpLogLine).join(', ') + (hp.undone ? ` (${t('hpUndone')})` : '');

/** Figuren, an denen der Server diesen Wurf von selbst gebucht hat (nur SL: Spieler kennen die Quelle nicht). */
export const autoBooked = (messages: readonly Message[], messageId: string): string[] =>
  messages.flatMap(({ hp }) =>
    hp?.source === messageId && hp.auto && !hp.undone ? hp.targets.map((x) => x.tokenId) : [],
  );

/** Einträge je Figur über angewendeten Schaden dieses Zaubers: alle und noch gültige. */
export function appliedFrom(
  messages: readonly Message[],
  messageId: string,
): Record<string, { all: number; open: number }> {
  return messages.reduce<Record<string, { all: number; open: number }>>((acc, m) => {
    if (m.hp?.source !== messageId) return acc;
    const { undone } = m.hp;
    return m.hp.targets.reduce((sum, { tokenId }) => {
      const { all, open } = sum[tokenId] ?? { all: 0, open: 0 };
      return { ...sum, [tokenId]: { all: all + 1, open: open + (undone ? 0 : 1) } };
    }, acc);
  }, {});
}
