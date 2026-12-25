import { useState } from 'react';
import {
  changesDamage,
  REACTION_LEVEL,
  freeSlots,
  liveReactions,
  ownSupply,
  reactionSpellItem,
  rulesOf,
  type Message,
  type ReactionOffer,
  type ReactionSpell,
} from '@vtt/shared';
import { AutoHpWait } from './AutoHp';
import { attackTargets, targetNames } from '../lib/attack';
import { editionOf } from '../lib/edition';
import { booksItself } from '../lib/hpLog';
import { send } from '../lib/socket';
import { useSpectator } from '../lib/rights';
import { useGame, type GameState } from '../lib/store';
import { lang, t, type TextKey } from '../i18n';

const LABEL: Record<ReactionSpell, { icon: string; key: TextKey }> = {
  shield: { icon: '🛡', key: 'reactionShield' },
  counterspell: { icon: '✋', key: 'reactionCounter' },
  rebuke: { icon: '🔥', key: 'reactionRebuke' },
  protection: { icon: '🛡', key: 'reactionProtect' },
  dodge: { icon: '💨', key: 'reactionDodge' },
  parry: { icon: '⚔', key: 'reactionParry' },
  deflect: { icon: '🖐', key: 'reactionDeflect' },
  redirect: { icon: '↩', key: 'reactionRedirect' },
  cutAttack: { icon: '🎵', key: 'reactionCutAttack' },
  cutDamage: { icon: '🎵', key: 'reactionCutDamage' },
};

const OWN_USE = 0;

/** Bogen der reagierenden Figur, soweit man ihn kennt. */
const sheetOf = (s: GameState, tokenId: string) =>
  s.characters[s.tokens[tokenId]?.characterId ?? ''];

function OfferButton(props: {
  o: ReactionOffer;
  hint?: TextKey;
  suffix?: string;
  disabled?: boolean;
  onUse: () => void;
}) {
  const { o, hint, suffix = '', disabled = false, onUse } = props;
  const readOnly = useSpectator();
  const { icon, key } = LABEL[o.spell];
  return (
    <button
      type="button"
      className="small"
      disabled={readOnly || disabled}
      data-testid={`reaction-${o.spell}`}
      title={t(hint ?? (`${key}Hint` as TextKey))}
      onClick={onUse}
    >
      {icon} {t(key, { name: o.name })}
      {suffix}
    </button>
  );
}

const cast = (m: Message, o: ReactionOffer) => ({
  type: 'reaction.cast' as const,
  messageId: m.id,
  tokenId: o.tokenId,
  spell: o.spell,
});

/** Höllischer Tadel: Der Grad entscheidet über den Schaden, darum die Wahl des Platzes. */
function RebukeOffer({ m, o }: { m: Message; o: ReactionOffer }) {
  const [wanted, setWanted] = useState<number | null>(null);
  const sheet = useGame((s) => sheetOf(s, o.tokenId));
  const supply = sheet && reactionSpellItem(sheet.items, 'rebuke');
  // Monster mit eigenem Vorrat zahlen nie mit Plätzen: keine Wahl.
  const fixed = !!sheet && !!supply && ownSupply(sheet, supply);
  const slots = sheet && !fixed ? freeSlots(sheet.values, REACTION_LEVEL.rebuke) : [];
  const own = supply?.uses ?? 0;
  const levels = [...(own > 0 ? [OWN_USE] : []), ...slots.map((x) => x.level)];
  const slot = wanted !== null && levels.includes(wanted) ? wanted : levels[0];
  return (
    <>
      <OfferButton
        o={o}
        onUse={() => send({ ...cast(m, o), ...(slot && slot !== OWN_USE ? { slot } : {}) })}
      />
      {levels.length > 1 && (
        <select
          aria-label={t('reactionSlot')}
          data-testid="reaction-slot"
          value={slot}
          onChange={(e) => setWanted(Number(e.target.value))}
        >
          {own > 0 && <option value={OWN_USE}>{t('reactionOwnUse')}</option>}
          {slots.map((x) => (
            <option key={x.level} value={x.level}>
              {t('strikeSlotOption', { level: x.level, left: x.left })}
            </option>
          ))}
        </select>
      )}
    </>
  );
}

/** Abgewehrten Angriff umlenken: Ziel ist die ausgewählte Figur. */
function RedirectOffer({ m, o }: { m: Message; o: ReactionOffer }) {
  const target = useGame((s) =>
    attackTargets(s, sheetOf(s, o.tokenId)?.id ?? o.tokenId).find((id) => id !== o.tokenId),
  );
  const name = useGame((s) => (target ? targetNames(s, [target]) : ''));
  const saves = useGame((s) => rulesOf(editionOf(s)).reactions.redirect === 'save');
  return (
    <>
      <OfferButton
        o={o}
        hint={saves ? 'reactionRedirectSaveHint' : 'reactionRedirectHint'}
        disabled={!target}
        suffix={name && ` → ${name}`}
        onUse={() => target && send({ ...cast(m, o), targetId: target, lang })}
      />
      {!target && <span className="muted small">{t('reactionRedirectPick')}</span>}
    </>
  );
}

/** Auf alles verzichten, was den Schaden noch ändern könnte: Dann bucht der Server sofort. */
function PassButtons({ m, offers }: { m: Message; offers: readonly ReactionOffer[] }) {
  const readOnly = useSpectator();
  const auto = useGame((s) => booksItself(s, m));
  if (!auto) return null;
  const open = offers.filter((o) => changesDamage(o.spell));
  const figures = new Map(open.map((o) => [o.tokenId, o.name]));
  return [...figures].map(([tokenId, name]) => (
    <button
      key={tokenId}
      type="button"
      className="small secondary"
      disabled={readOnly}
      data-testid="reaction-pass"
      title={t('reactionPassHint')}
      onClick={() => send({ type: 'reaction.pass', messageId: m.id, tokenId })}
    >
      {t('reactionPass', { name })}
    </button>
  ));
}

/**
 * Angebote einer Nachricht (Schild nach Treffer, Gegenzauber nach Zauber, Ausweichen …).
 * Der Server schickt jedem nur seine Angebote; sichtbar nur in der Runde des Angebots.
 */
export function ReactionOffers({ m }: { m: Message }) {
  const combat = useGame((s) => s.combat);
  const offers = liveReactions(m, combat);
  if (!offers.length || m.reactions?.saving) return null;
  return (
    <div className="reaction-offers" data-testid="reaction-offers">
      {offers.map((o) => {
        const key = `${o.spell}-${o.tokenId}`;
        if (o.spell === 'rebuke') return <RebukeOffer key={key} m={m} o={o} />;
        if (o.spell === 'redirect') return <RedirectOffer key={key} m={m} o={o} />;
        return <OfferButton key={key} o={o} onUse={() => send(cast(m, o))} />;
      })}
      <PassButtons m={m} offers={offers} />
      <AutoHpWait m={m} />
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

/** Gegenzauber 2024 gegen jemanden mit echten Würfeln: Er (oder die SL) wirft den KO-Rettungswurf. */
export function CounterSave({ m }: { m: Message }) {
  const readOnly = useSpectator();
  const saving = m.reactions?.saving;
  if (!saving) return null;
  return (
    <div className="reaction-offers" data-testid="counter-save">
      <span className="roll-note">✋ {t('counterSaveWait')}</span>
      <button
        type="button"
        className="small"
        disabled={readOnly}
        data-testid="counter-save-roll"
        title={t('counterSaveHint')}
        onClick={() => send({ type: 'reaction.save', messageId: m.id })}
      >
        🎲 {t('counterSaveRoll', { dc: saving.dc })}
      </button>
    </div>
  );
}
