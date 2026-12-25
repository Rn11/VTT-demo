import { Fragment } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  bardicDie,
  holdsLuck,
  luckOf,
  mbMayEase,
  mbRescues,
  type LuckKind,
  type LuckUse,
  type Message,
  type RollResult,
  type TraitKey,
} from '@vtt/shared';
import { send } from '../lib/socket';
import { actorId } from '../lib/rights';
import { editionOf, editionText } from '../lib/edition';
import { useGame } from '../lib/store';
import { t, type TextKey } from '../i18n';

export const LUCK_NAME: Record<LuckUse, TextKey> = {
  inspiration: 'inspiration',
  luck: 'luck',
  omens: 'omens',
  bardic: 'bardic',
  gift: 'mbGift',
  seeking: 'boostSeek',
};
const LUCK_HINT: Record<LuckUse, TextKey> = {
  inspiration: 'inspirationHint',
  luck: 'luckHint',
  omens: 'luckHint',
  bardic: 'bardicHint',
  gift: 'mbGiftHint',
  seeking: 'boostSeekHint',
};

const ICON: Record<LuckUse, string> = {
  inspiration: '✨',
  luck: '✨',
  omens: '✨',
  bardic: '🎵',
  gift: '🎁',
  seeking: '🎯',
};

/** Hinweis am Wurf: Augen echter Würfel, vom Spieler eingetragen. */
function HandTag({ roll }: { roll: RollResult | null | undefined }) {
  if (!roll?.hand) return null;
  return (
    <span className="luck-tag" title={t('handTagHint')} data-testid="hand-tag">
      ✋ {t('handTag')}
    </span>
  );
}

/** Merkmal, das von selbst zählt (Magieresistenz, Entrinnen …). */
export function TraitTag({ trait }: { trait: TraitKey }) {
  return (
    <span className="luck-tag" title={t('traitHint')} data-testid="trait-tag">
      🧬 {t(`trait_${trait}`)}
    </span>
  );
}

/** Hinweise am Wurf: Merkmale; von Hand eingetragen; Inspiration, Glücksmarke oder Bardische Inspiration wurde eingesetzt. */
export function LuckTag({ roll }: { roll: RollResult | null | undefined }) {
  const edition = useGame(editionOf);
  return (
    <>
      <HandTag roll={roll} />
      {roll?.traits?.map((x) => (
        <TraitTag key={x.key} trait={x.key} />
      ))}
      {roll?.luck && (
        <span
          className="luck-tag"
          title={t(editionText(LUCK_HINT[roll.luck], edition))}
          data-testid="luck-used"
        >
          {ICON[roll.luck]} {t(editionText(LUCK_NAME[roll.luck], edition))}
        </span>
      )}
    </>
  );
}

/**
 * Knöpfe am letzten Wurf (Besitzer und SL): Marke einsetzen und den W20 neu würfeln oder den
 * Würfel der Bardischen Inspiration addieren.
 */
export function LuckReroll({ m }: { m: Message }) {
  const isGm = useGame((s) => s.me?.role === 'gm');
  const edition = useGame(editionOf);
  const sheets = useGame(
    useShallow((s) => {
      const me = actorId(s.me);
      return (m.reroll ?? []).flatMap((id) => {
        const c = s.characters[id];
        const mine = isGm || (!!me && c?.ownerPlayerId === me);
        return c && mine && (holdsLuck(c) || bardicDie(c) || mbRescues(c, m).length) ? [c] : [];
      });
    }),
  );
  if (!sheets.length) return null;
  const who = (name: string) => (isGm || sheets.length > 1 ? `${name}: ` : '');
  return (
    <div className="luck-actions">
      {sheets.map((c) => {
        const kind: LuckKind | null = holdsLuck(c) ? luckOf(c.templateId) : null;
        const die = bardicDie(c);
        const spend = { type: 'luck.spend', messageId: m.id, characterId: c.id } as const;
        return (
          <Fragment key={c.id}>
            {kind && (
              <button
                type="button"
                className="small secondary"
                data-testid="luck-reroll"
                title={t(editionText(LUCK_HINT[kind], edition))}
                onClick={() => send(spend)}
              >
                {ICON[kind]} {who(c.name)}
                {t('luckReroll', { luck: t(editionText(LUCK_NAME[kind], edition)) })}
              </button>
            )}
            {kind === 'omens' && mbMayEase(c, m) && (
              <button
                type="button"
                className="small secondary"
                data-testid="omen-ease"
                title={t('mbEaseHint')}
                onClick={() => send({ ...spend, ease: true })}
              >
                {ICON.omens} {who(c.name)}
                {t('mbOmenEase')}
              </button>
            )}
            {mbRescues(c, m).map((it) => (
              <button
                key={it.name}
                type="button"
                className="small secondary"
                data-testid="gift-rescue"
                title={it.note || t('mbGiftHint')}
                onClick={() => send({ ...spend, gift: it.name })}
              >
                {ICON.gift} {who(c.name)}
                {t('mbGiftRescue', { item: it.name })}
              </button>
            ))}
            {die && (
              <button
                type="button"
                className="small secondary"
                data-testid="bardic-add"
                title={t('bardicHint')}
                onClick={() => send({ ...spend, bardic: true })}
              >
                {ICON.bardic} {who(c.name)}
                {t('bardicAdd', { die })}
              </button>
            )}
          </Fragment>
        );
      })}
    </div>
  );
}
