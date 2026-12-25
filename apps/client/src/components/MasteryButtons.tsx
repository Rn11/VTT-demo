import type { AttackFeatures, HitEffect } from '@vtt/shared';
import { attackTargets, targetNames } from '../lib/attack';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { lang, t } from '../i18n';

const ICON: Readonly<Record<HitEffect, string>> = {
  topple: '⤵',
  push: '👐',
  cleave: '🪓',
  forceful: '💥',
  swapPush: '🔁',
  swapSap: '🔁',
  swapSlow: '🔁',
};

/** Folgen am Treffer: Umstoßen, Stoßen, Spalten (Waffenbeherrschung), Kraftvoller Hieb, Taktischer Meister. */
export function MasteryButtons(props: {
  messageId: string;
  f: AttackFeatures;
  /** Getroffene Figur: Spalten braucht eine andere. */
  hitId: string | undefined;
}) {
  const { messageId, f, hitId } = props;
  const second = useGame((s) => attackTargets(s, f.as).find((id) => id !== hitId));
  const name = useGame((s) => (second ? targetNames(s, [second]) : ''));
  const cleaved = useGame(
    (s) => s.combat.active && !!s.combat.combatants.find((c) => c.characterId === f.as)?.cleaved,
  );
  const open = (f.effects ?? []).filter((x) => x !== 'cleave' || !cleaved);
  return open.map((effect) => {
    const aim = effect === 'cleave';
    return (
      <button
        key={effect}
        type="button"
        className="small"
        data-testid={`mastery-${effect}`}
        title={t(`masteryHint_${effect}`)}
        disabled={aim && !second}
        onClick={() =>
          send({
            type: 'feature.mastery',
            messageId,
            effect,
            lang,
            ...(aim && second ? { targetId: second } : {}),
          })
        }
      >
        {ICON[effect]} {t(`mastery_${effect}`)}
        {aim && name && ` → ${name}`}
      </button>
    );
  });
}
