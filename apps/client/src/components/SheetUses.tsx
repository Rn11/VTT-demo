import { dawnRecharge, germanExpression, type SheetItem } from '@vtt/shared';
import { t } from '../i18n';
import { CommitInput, parseCount } from './CommitInput';

export const USES_MAX = 999;

/** Hinweis „lädt bei Morgendämmerung auf“ samt Würfel (z. B. 1W6+1). */
function dawnTitle(roll: string | null): string {
  return roll ? `${t('itemDawnRecharge')} (+${germanExpression(roll)})` : t('itemDawnRecharge');
}

interface Props {
  it: SheetItem;
  editable: boolean;
  onChange: (p: Pick<Partial<SheetItem>, 'uses' | 'usesMax'>) => void;
}

/** Nutzungen einer Fähigkeit bzw. Ladungen eines Gegenstands: übrig / höchstens, −, auffüllen. */
export function SheetUses({ it, editable, onChange }: Props) {
  const { uses, usesMax } = it;
  const dawn = dawnRecharge(it);
  const cost = it.usesCost ?? 1;
  const useLabel = cost > 1 ? t('itemUseN', { n: cost }) : t('itemUse');
  return (
    <span className="uses">
      <CommitInput
        className="num"
        aria-label={t('itemUses')}
        title={t('itemUses')}
        inputMode="numeric"
        value={uses === null ? '' : String(uses)}
        disabled={!editable}
        onCommit={(v) => onChange({ uses: parseCount(v, USES_MAX) })}
      />
      /
      <CommitInput
        className="num"
        aria-label={t('itemUsesMax')}
        title={t('itemUsesMax')}
        inputMode="numeric"
        value={usesMax === null ? '' : String(usesMax)}
        disabled={!editable}
        onCommit={(v) => {
          const max = parseCount(v, USES_MAX);
          // Neues Maximum ohne Stand: gleich voll.
          onChange({ usesMax: max, ...(uses === null ? { uses: max } : {}) });
        }}
      />
      {dawn && (
        <span
          className="dawn"
          role="img"
          title={dawnTitle(dawn.roll)}
          aria-label={dawnTitle(dawn.roll)}
        >
          🌅
        </span>
      )}
      {editable && uses !== null && (
        <>
          <button
            type="button"
            className="icon"
            title={useLabel}
            aria-label={`${useLabel}: ${it.name}`}
            disabled={uses < cost}
            onClick={() => onChange({ uses: uses - cost })}
          >
            −
          </button>
          {usesMax !== null && (
            <button
              type="button"
              className="icon"
              title={t('itemRestore')}
              aria-label={`${t('itemRestore')}: ${it.name}`}
              disabled={uses >= usesMax}
              onClick={() => onChange({ uses: usesMax })}
            >
              ↺
            </button>
          )}
        </>
      )}
    </span>
  );
}
