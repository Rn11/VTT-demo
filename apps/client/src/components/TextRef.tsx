import { createContext, useContext, type MouseEvent } from 'react';
import { germanExpression, type TextRef } from '@vtt/shared';
import { findRef, playersSee } from '../lib/refs';
import { useAllowed } from '../lib/rights';
import { sendRoll } from '../lib/rollMode';
import { openHit } from '../lib/searchJump';
import { currentSpeaker } from '../lib/speaker';
import { useGame } from '../lib/store';
import { t } from '../i18n';
import { Icon } from './Icon';

export interface TextRefScope {
  /** Text kennt nur die SL: Würfe daraus sind verdeckt, die Beschriftung könnte etwas verraten. */
  secret?: boolean;
  /** Ungespeicherter Entwurf: Verweise nur zeigen, ein Sprung ginge zu seinen Lasten. */
  inert?: boolean;
  /** Vor dem Sprung, z. B. das Fenster darüber schließen. */
  onFollow?: () => void;
}

/** Wo der Text steht (Notiz, Bühne, Fenster …). */
export const TextRefContext = createContext<TextRefScope>({});

/** Klick gilt nur dem Verweis, nicht der Fläche darunter (Bühne schließt bei Klick). */
const only = (run: () => void) => (e: MouseEvent) => {
  e.stopPropagation();
  run();
};

function LinkRef({ name, label }: { name: string; label: string | null }) {
  const { inert, onFollow } = useContext(TextRefContext);
  const isGm = useGame((s) => s.me?.role === 'gm');
  const hit = useGame((s) => findRef(s, name));
  const open = useGame((s) => hit !== null && playersSee(s, hit));
  const text = label ?? name;
  if (!hit)
    // Spieler erfahren nicht, dass hier ein Verweis steht.
    return isGm ? (
      <span className="ref-missing" title={t('refMissing', { name })}>
        {text}
      </span>
    ) : (
      text
    );
  const title = [`${t(hit.label)}: ${hit.title}`, ...(isGm && !open ? [t('refGmOnly')] : [])].join(
    ' · ',
  );
  if (inert)
    return (
      <span className="text-ref" title={title}>
        {text}
      </span>
    );
  return (
    <button
      type="button"
      className="link text-ref"
      title={title}
      data-testid="text-ref"
      onClick={only(() => {
        onFollow?.();
        openHit(hit);
      })}
    >
      {text}
    </button>
  );
}

function RollRef({ expression, label }: { expression: string; label: string | null }) {
  const { inert, secret } = useContext(TextRefContext);
  const mayRoll = useAllowed('dice');
  const isGm = useGame((s) => s.me?.role === 'gm');
  const dice = germanExpression(expression);
  const text = label ? `${label} (${dice})` : dice;
  if (inert || !mayRoll) return text;
  const hidden = isGm && secret === true;
  return (
    <button
      type="button"
      className="secondary small text-roll"
      title={t(hidden ? 'refRollHidden' : 'refRoll', { dice })}
      data-testid="text-roll"
      onClick={only(() => {
        sendRoll({
          type: 'dice.roll',
          expression,
          label: label ?? undefined,
          hidden,
          as: currentSpeaker(),
        });
      })}
    >
      <Icon name="dice" size={14} /> {text}
    </button>
  );
}

/** Verweis `[[…]]` im Text: Sprung zum Ziel oder Würfelknopf. */
export function TextRefView({ textRef: r }: { textRef: TextRef }) {
  return r.kind === 'roll' ? (
    <RollRef expression={r.expression} label={r.label} />
  ) : (
    <LinkRef name={r.name} label={r.label} />
  );
}
