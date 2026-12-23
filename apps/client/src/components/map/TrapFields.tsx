import { SAVE_ABILITIES, type RegionTrap, type SaveAbility } from '@vtt/shared';
import { SAVE_ABILITY_KEY } from '../../lib/save';
import { t } from '../../i18n';
import { DamageTypeSelect } from '../DamageType';
import { SpellCondition } from '../SheetSpell';
import { NumField } from '../NumField';
import { DcField } from './DcField';

/** Attribut und SG eines Rettungswurfs. */
export function SaveRow(props: {
  ability: SaveAbility;
  dc: number;
  onChange(patch: { ability?: SaveAbility; dc?: number }): void;
}) {
  const { ability, dc, onChange } = props;
  return (
    <div className="flyout-row">
      <select
        aria-label={t('regionTrapSave')}
        value={ability}
        onChange={(e) => onChange({ ability: e.target.value as SaveAbility })}
      >
        {SAVE_ABILITIES.map((a) => (
          <option key={a} value={a}>
            {t(SAVE_ABILITY_KEY[a])}
          </option>
        ))}
      </select>
      <label className="flyout-check">
        {t('regionTrapDc')}
        <NumField
          className="num-small"
          aria-label={t('regionTrapDc')}
          value={dc}
          min={1}
          max={40}
          onCommit={(v) => v !== null && onChange({ dc: v })}
        />
      </label>
    </div>
  );
}

type TrapMode = 'once' | 'enter' | 'turn';
const TRAP_MODES: Record<TrapMode, Pick<RegionTrap, 'once' | 'everyTurn'>> = {
  once: { once: true, everyTurn: false },
  enter: { once: false, everyTurn: false },
  turn: { once: false, everyTurn: true },
};
const trapMode = (trap: RegionTrap): TrapMode =>
  trap.once ? 'once' : trap.everyTurn ? 'turn' : 'enter';

/** Werte einer Falle: als Region oder in einer Truhe (`chest`: löst beim Öffnen aus). */
export function TrapFields(props: {
  trap: RegionTrap;
  chest?: boolean;
  onChange: (t: RegionTrap) => void;
}) {
  const { trap, chest, onChange } = props;
  const set = (patch: Partial<RegionTrap>) => onChange({ ...trap, ...patch });
  return (
    <>
      <SaveRow ability={trap.ability} dc={trap.dc} onChange={set} />
      <div className="flyout-row">
        <input
          key={`dmg:${trap.damage}`}
          className="num-small"
          aria-label={t('regionTrapDamage')}
          placeholder={t('regionTrapDamage')}
          defaultValue={trap.damage}
          maxLength={60}
          onBlur={(e) =>
            e.target.value.trim() !== trap.damage && set({ damage: e.target.value.trim() })
          }
        />
        <DamageTypeSelect
          value={trap.damageType ?? undefined}
          label={t('regionTrap')}
          onChange={(damageType) => set({ damageType: damageType ?? null })}
        />
      </div>
      <label className="flyout-check">
        <input
          type="checkbox"
          checked={trap.half}
          onChange={(e) => set({ half: e.target.checked })}
        />
        {t('regionTrapHalf')}
      </label>
      {trap.damage && (
        <label className="flyout-check" title={t('regionTrapAutoHint')}>
          <input
            type="checkbox"
            data-testid="region-trap-auto"
            checked={trap.auto ?? false}
            onChange={(e) => set({ auto: e.target.checked })}
          />
          {t('regionTrapAuto')}
        </label>
      )}
      <div className="flyout-row region-condition">
        <SpellCondition save={trap} set={set} name={t('regionTrap')} />
      </div>
      {!chest && (
        <select
          aria-label={t('regionTrapMode')}
          title={t('regionTrapMode')}
          data-testid="region-trap-mode"
          value={trapMode(trap)}
          onChange={(e) => set(TRAP_MODES[e.target.value as TrapMode])}
        >
          <option value="once">{t('regionTrapOnce')}</option>
          <option value="enter">{t('regionTrapEnter')}</option>
          <option value="turn">{t('regionTrapTurn')}</option>
        </select>
      )}
      <label className="flyout-check">
        <input
          type="checkbox"
          checked={trap.armed}
          onChange={(e) => set({ armed: e.target.checked })}
        />
        {t('regionTrapArmed')}
      </label>
      <DcField
        label={t('doorFindDc')}
        hint={t('regionFindHint')}
        value={trap.findDc ?? null}
        onCommit={(v) => set({ findDc: v ?? undefined })}
      />
      <DcField
        label={t('regionDisarmDc')}
        hint={t('regionDisarmHint')}
        value={trap.disarmDc ?? null}
        onCommit={(v) => set({ disarmDc: v ?? undefined })}
      />
    </>
  );
}
