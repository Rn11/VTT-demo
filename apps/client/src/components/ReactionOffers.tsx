import type { Message, ReactionSpell } from '@vtt/shared';
import { send } from '../lib/socket';
import { useSpectator } from '../lib/rights';
import { useGame } from '../lib/store';
import { t, type TextKey } from '../i18n';

const LABEL: Record<ReactionSpell, { icon: string; key: TextKey }> = {
  shield: { icon: '🛡', key: 'reactionShield' },
  counterspell: { icon: '✋', key: 'reactionCounter' },
  protection: { icon: '🛡', key: 'reactionProtect' },
};

/**
 * Reaktionszauber-Angebote einer Nachricht (Schild nach Treffer, Gegenzauber nach Zauber).
 * Der Server schickt jedem nur seine Angebote; sichtbar nur in der Runde des Angebots.
 */
export function ReactionOffers({ m }: { m: Message }) {
  const round = useGame((s) => (s.combat.active ? s.combat.round : null));
  const readOnly = useSpectator();
  const offers = (m.reactions?.offers ?? []).filter((o) => o.round === round);
  if (!offers.length) return null;
  return (
    <div className="reaction-offers" data-testid="reaction-offers">
      {offers.map((o) => (
        <button
          key={`${o.spell}-${o.tokenId}`}
          type="button"
          className="small"
          disabled={readOnly}
          data-testid={`reaction-${o.spell}`}
          title={t(`${LABEL[o.spell].key}Hint` as TextKey)}
          onClick={() =>
            send({ type: 'reaction.cast', messageId: m.id, tokenId: o.tokenId, spell: o.spell })
          }
        >
          {LABEL[o.spell].icon} {t(LABEL[o.spell].key, { name: o.name })}
        </button>
      ))}
    </div>
  );
}

/** Ergebnis eines Gegenzaubers am unterbrochenen Zauber. */
export function CounteredNote({ m }: { m: Message }) {
  const c = m.reactions?.countered;
  if (!c) return null;
  return (
    <div className={`roll-note ${c.ok ? 'failure' : ''}`} data-testid="countered-note">
      ✋ {t(c.ok ? 'counteredBy' : 'counterFailedBy', { name: c.by })}
    </div>
  );
}
