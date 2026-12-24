import {
  SELF_LIGHTS,
  burnSpec,
  burnText,
  freshBurn,
  lightForSpell,
  type Character,
  type ItemUse,
  type SheetItem,
  type SpellLight,
} from '@vtt/shared';
import { useGame, type GameState } from '../lib/store';
import { emptyHint, slotLabel } from '../lib/uses';
import { useCastHidden } from '../lib/castHidden';
import { targetNames } from '../lib/attack';
import { castLight } from '../lib/save';
import { t } from '../i18n';

interface Props {
  c: Character;
  it: SheetItem;
  editable: boolean;
  use?: ItemUse;
  usable?: boolean;
  /** Verdeckt wirken; fehlt = nur, wenn die Figur selbst verborgen ist. */
  hidden?: boolean;
}

/** Wer leuchtet: die einzige ausgewählte Figur, sonst die des Wirkers auf dieser Szene. */
function lightTarget(s: GameState, c: Character, light: SpellLight): string | null {
  const picked = s.selectedTokenIds.filter((id) => !!s.tokens[id]);
  if (!SELF_LIGHTS.has(light) && picked.length === 1) return picked[0]!;
  const own = Object.values(s.tokens).filter((tok) => tok.characterId === c.id);
  return (own.find((tok) => picked.includes(tok.id)) ?? own[0])?.id ?? null;
}

/** Licht-Zauber (Licht, Tageslicht …): lässt eine Figur für die Dauer des Zaubers leuchten. */
export function SheetLight({ c, it, editable, use, usable = true, hidden }: Props) {
  const secret = useCastHidden(c, hidden);
  const light = it.kind === 'ability' && editable ? lightForSpell(it.name, c.templateId) : null;
  const target = useGame((s) => (light ? lightTarget(s, c, light) : null));
  const names = useGame((s) => (target ? targetNames(s, [target]) : ''));
  if (!light) return null;
  const hint = !usable
    ? emptyHint(use)
    : target
      ? t('buffCastHint', { names })
      : t('lightNoTarget');
  return (
    <div className="row sheet-weapon sheet-spell" data-testid={`light-${it.name}`}>
      <span className="small weapon-stats">
        ✨{' '}
        {t('lightEffect', {
          n: burnSpec(light, c.templateId).light,
          time: burnText(freshBurn(light, c.templateId)),
        })}
      </span>
      <button
        type="button"
        className={`small ${target ? '' : 'secondary'}`}
        disabled={!usable || !target}
        title={hint}
        onClick={() =>
          target &&
          castLight({
            label: slotLabel(it.name, use?.slot),
            as: c.id,
            light,
            targetId: target,
            use,
            hidden: secret || undefined,
          })
        }
      >
        {t('lightCast')}
      </button>
    </div>
  );
}
