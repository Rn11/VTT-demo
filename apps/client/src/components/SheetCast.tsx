import {
  germanExpression,
  isSdScroll,
  isSdSpell,
  sdCastExpression,
  scrollSpell,
  sdSpellDc,
  type Character,
  type SheetItem,
} from '@vtt/shared';
import { useAllowed } from '../lib/rights';
import { castSpellCheck } from '../lib/spellCheck';
import { t } from '../i18n';
import { RollButtons } from './RollButtons';

interface Props {
  c: Character;
  it: SheetItem;
  editable: boolean;
  /** Verlorenen Zauber von Hand freigeben (Buße, Talent, Entscheidung der SL). */
  onRestore: () => void;
}

/** Shadowdark-Zauber (auch aus einer Schriftrolle): Zauberprobe gegen SG 10 + Stufe, Sperre nach Misserfolg. */
export function SheetCast({ c, it, editable, onRestore }: Props) {
  const mayRoll = useAllowed('dice');
  const scroll = isSdScroll(c, it) ? scrollSpell(it) : null;
  if (!scroll && !isSdSpell(c, it)) return null;
  const tier = scroll?.level ?? it.level!;
  return (
    <div className="row sheet-weapon sheet-spell" data-testid={`cast-${it.name}`}>
      <span className="small weapon-stats">
        🔮 {germanExpression(sdCastExpression(c))} · {t('checkDc', { dc: sdSpellDc(tier) })}
      </span>
      {it.lost ? (
        <>
          <span className="outcome failure" data-testid="spell-lost">
            {t(it.lost === 'penance' ? 'sdLostPenance' : 'sdLostRest')}
          </span>
          {editable && (
            <button
              type="button"
              className="small secondary"
              title={t('sdRestoreHint')}
              onClick={onRestore}
            >
              {t('sdRestore')}
            </button>
          )}
        </>
      ) : (
        editable &&
        mayRoll &&
        it.qty > 0 && (
          <RollButtons
            label={t('spellCast')}
            testId="spell-check"
            onRoll={(advantage) => castSpellCheck(c.id, it.name, { advantage })}
          />
        )
      )}
    </div>
  );
}
