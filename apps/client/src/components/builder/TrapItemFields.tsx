import {
  SAVE_ABILITIES,
  SAVE_CONDITIONS,
  SAVE_MAX_ROUNDS,
  type SaveAbility,
  type SaveCondition,
} from '@vtt/shared';
import { TRAP_KINDS, type LayoutTrap, type TrapKind } from '@vtt/shared/mapgen';
import { trapItem } from '../../lib/dungeon';
import { SAVE_ABILITY_KEY } from '../../lib/save';
import { t, type TextKey } from '../../i18n';
import { DamageTypeSelect } from '../DamageType';
import { NumField } from '../NumField';
import { TextField } from './TextField';
import type { ItemEdit } from './itemEdit';

const trapName = (kind: TrapKind) => t(`dungeonTrap_${kind}` as TextKey);

/** Werte einer Falle; die Vorlage füllt alles passend zur Stufe der Gruppe. */
export function TrapItemFields({ item, party, onChange }: ItemEdit<LayoutTrap>) {
  const kind = TRAP_KINDS.find((k) => trapName(k) === item.name) ?? '';
  // Reihenfolge der Felder bleibt: Sonst gälte bloßes Verlassen als Änderung.
  const { rounds: _rounds, ...endless } = item;
  const { condition: _condition, ...plain } = endless;
  return (
    <>
      <label className="builder-field">
        {t('builderTrapKind')}
        <select
          value={kind}
          onChange={(e) =>
            e.target.value && onChange(trapItem(e.target.value as TrapKind, item, party))
          }
        >
          <option value="">{t('builderTrapOwn')}</option>
          {TRAP_KINDS.map((k) => (
            <option key={k} value={k}>
              {trapName(k)}
            </option>
          ))}
        </select>
      </label>
      <label className="builder-field">
        {t('regionTrapSave')}
        <select
          value={item.ability}
          onChange={(e) => onChange({ ...item, ability: e.target.value as SaveAbility })}
        >
          {SAVE_ABILITIES.map((a) => (
            <option key={a} value={a}>
              {t(SAVE_ABILITY_KEY[a])}
            </option>
          ))}
        </select>
      </label>
      <label className="row">
        <span className="grow">{t('regionTrapDc')}</span>
        <NumField
          className="narrow"
          value={item.dc}
          min={1}
          max={40}
          onCommit={(v) => v !== null && onChange({ ...item, dc: v })}
        />
      </label>
      <label className="builder-field">
        {t('regionTrapDamage')}
        <TextField
          value={item.damage}
          maxLength={60}
          onCommit={(damage) => onChange({ ...item, damage })}
        />
      </label>
      <DamageTypeSelect
        value={item.damageType ?? undefined}
        label={t('regionTrap')}
        onChange={(damageType) => onChange({ ...item, damageType: damageType ?? null })}
      />
      <label className="builder-field">
        {t('saveCondition')}
        <select
          value={item.condition ?? ''}
          onChange={(e) =>
            onChange(
              e.target.value ? { ...item, condition: e.target.value as SaveCondition } : plain,
            )
          }
        >
          <option value="">{t('saveConditionNone')}</option>
          {SAVE_CONDITIONS.map((c) => (
            <option key={c} value={c}>
              {t(`cond_${c}` as TextKey)}
            </option>
          ))}
        </select>
      </label>
      {item.condition && (
        <label className="builder-field">
          {t('saveRounds')}
          <NumField
            value={item.rounds ?? null}
            nullable
            min={1}
            max={SAVE_MAX_ROUNDS}
            onCommit={(v) => onChange(v ? { ...item, rounds: v } : endless)}
          />
        </label>
      )}
    </>
  );
}
