import { useShallow } from 'zustand/react/shallow';
import { holdsLuck, luckOf, type LuckKind, type Message, type RollResult } from '@vtt/shared';
import { send } from '../lib/socket';
import { actorId } from '../lib/rights';
import { useGame } from '../lib/store';
import { t, type TextKey } from '../i18n';

export const LUCK_NAME: Record<LuckKind, TextKey> = {
  inspiration: 'inspiration',
  luck: 'luck',
  omens: 'omens',
};
const LUCK_HINT: Record<LuckKind, TextKey> = {
  inspiration: 'inspirationHint',
  luck: 'luckHint',
  omens: 'luckHint',
};

/** Hinweis am Wurf: Inspiration bzw. Glücksmarke wurde eingesetzt. */
export function LuckTag({ roll }: { roll: RollResult | null | undefined }) {
  if (!roll?.luck) return null;
  return (
    <span className="luck-tag" title={t(LUCK_HINT[roll.luck])} data-testid="luck-used">
      ✨ {t(LUCK_NAME[roll.luck])}
    </span>
  );
}

/** Knöpfe am letzten Wurf: Marke einsetzen und den W20 neu würfeln (Besitzer und SL). */
export function LuckReroll({ m }: { m: Message }) {
  const isGm = useGame((s) => s.me?.role === 'gm');
  const sheets = useGame(
    useShallow((s) => {
      const me = actorId(s.me);
      return (m.reroll ?? []).flatMap((id) => {
        const c = s.characters[id];
        const mine = isGm || (!!me && c?.ownerPlayerId === me);
        return c && mine && holdsLuck(c) ? [c] : [];
      });
    }),
  );
  if (!sheets.length) return null;
  return (
    <div className="luck-actions">
      {sheets.map((c) => {
        const kind = luckOf(c.templateId)!;
        return (
          <button
            key={c.id}
            type="button"
            className="small secondary"
            data-testid="luck-reroll"
            title={t(LUCK_HINT[kind])}
            onClick={() => send({ type: 'luck.spend', messageId: m.id, characterId: c.id })}
          >
            ✨ {(isGm || sheets.length > 1) && `${c.name}: `}
            {t('luckReroll', { luck: t(LUCK_NAME[kind]) })}
          </button>
        );
      })}
    </div>
  );
}
