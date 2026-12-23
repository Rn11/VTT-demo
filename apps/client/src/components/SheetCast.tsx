import {
  germanExpression,
  isSdSpell,
  sdCastExpression,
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

/** Shadowdark-Zauber: Zauberprobe gegen SG 10 + Stufe, Sperre nach Misserfolg. */
export function SheetCast({ c, it, editable, onRestore }: Props) {
  const mayRoll = useAllowed('dice');
  if (!isSdSpell(c, it)) return null;
  return (
    <div className="row sheet-weapon sheet-spell" data-testid={`cast-${it.name}`}>
      <span className="small weapon-stats">
        🔮 {germanExpression(sdCastExpression(c))} · {t('checkDc', { dc: sdSpellDc(it.level!) })}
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
        mayRoll && (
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
