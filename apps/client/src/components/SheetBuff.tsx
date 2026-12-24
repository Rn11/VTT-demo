import {
  BUFFS,
  SAVE_MAX_TARGETS,
  buffForSpell,
  buffMaxTargets,
  type Character,
  type ItemUse,
  type SheetItem,
} from '@vtt/shared';
import { useShallow } from 'zustand/react/shallow';
import { useGame, type GameState } from '../lib/store';
import { emptyHint, slotLabel } from '../lib/uses';
import { useCastHidden } from '../lib/castHidden';
import { targetNames } from '../lib/attack';
import { castBuff } from '../lib/save';
import { t, type TextKey } from '../i18n';

interface Props {
  c: Character;
  it: SheetItem;
  editable: boolean;
  use?: ItemUse;
  usable?: boolean;
  /** Verdeckt wirken; fehlt = nur, wenn die Figur selbst verborgen ist. */
  hidden?: boolean;
}

/** Ziele einer Dauerwirkung: ausgewählte Figuren, der Wirker selbst darf dabei sein. */
const buffTargets = (s: GameState): string[] =>
  s.selectedTokenIds.filter((id) => !!s.tokens[id]).slice(0, SAVE_MAX_TARGETS);

/** Zauber mit Dauerwirkung ohne Rettungswurf (Segnen, Hast …): Wirken auf ausgewählte Figuren. */
export function SheetBuff({ c, it, editable, use, usable = true, hidden }: Props) {
  const secret = useCastHidden(c, hidden);
  const targets = useGame(useShallow((s) => (editable ? buffTargets(s) : [])));
  const names = useGame((s) => targetNames(s, targets));
  const key = it.kind === 'ability' ? buffForSpell(it.name) : null;
  if (!key || BUFFS[key].save || !editable) return null;
  const def = BUFFS[key];
  const max = buffMaxTargets(key, use?.slot);
  const tooMany = targets.length > max;
  const cast = () =>
    castBuff({
      label: slotLabel(it.name, use?.slot),
      as: c.id,
      buff: key,
      targetIds: targets,
      use,
      hidden: secret || undefined,
      cost: def.reaction ? 'reaction' : def.bonus ? 'bonus' : 'action',
    });
  const hint = !usable
    ? emptyHint(use)
    : targets.length === 0
      ? t('buffNoTargets', { max })
      : tooMany
        ? t('buffTooMany', { max })
        : t('buffCastHint', { names });
  return (
    <div className="row sheet-weapon sheet-spell" data-testid={`buff-${it.name}`}>
      <span className="small weapon-stats">
        {def.icon} {t(`buffEffect_${key}` as TextKey)} · {t('buffRounds', { n: def.rounds })}
      </span>
      <button
        type="button"
        className={`small ${targets.length && !tooMany ? '' : 'secondary'}`}
        disabled={!usable || targets.length === 0 || tooMany}
        title={hint}
        onClick={cast}
      >
        {t('spellCast')}
        {targets.length > 0 && ` 🎯${targets.length}`}
      </button>
    </div>
  );
}
