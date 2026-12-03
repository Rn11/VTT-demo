import {
  CREATURE_LAYOUT,
  creatureCoreFields,
  creatureExtraFields,
  getTemplate,
  type CreatureAttack,
  type CreatureStats,
  type CreatureSystem,
  type SheetField,
} from '@vtt/shared';
import { sheetText, t } from '../i18n';
import { NumField } from './NumField';
import { PortraitPicker } from './PortraitPicker';

/** Größte Figur in Rasterfeldern. */
const SIZES = [1, 2, 3, 4] as const;
const ATTACKS_MAX = 20;

type Props = { system: CreatureSystem; c: CreatureStats; set: (c: CreatureStats) => void };

const label = (system: CreatureSystem, key: string) =>
  sheetText(
    getTemplate(system)
      .sections.flatMap((s) => s.fields)
      .find((f) => f.key === key)?.label ?? key,
  );

/** Ein Bogenfeld als Eingabe (Zahl, Text oder Textfeld). */
function ValueField({
  f,
  c,
  set,
}: {
  f: SheetField;
  c: CreatureStats;
  set: (c: CreatureStats) => void;
}) {
  const v = c.values[f.key];
  const put = (value: string | number | null) => {
    const { [f.key]: _old, ...rest } = c.values;
    set({ ...c, values: value === null || value === '' ? rest : { ...rest, [f.key]: value } });
  };
  if (f.type === 'number')
    return (
      <label title={sheetText(f.label)}>
        {sheetText(f.label)}
        <NumField
          nullable
          value={typeof v === 'number' ? v : null}
          min={-999}
          max={9999}
          onCommit={put}
        />
      </label>
    );
  const text = typeof v === 'string' ? v : '';
  return (
    <label className="grow">
      {sheetText(f.label)}
      {f.type === 'textarea' ? (
        <textarea rows={2} value={text} maxLength={5000} onChange={(e) => put(e.target.value)} />
      ) : (
        <input value={text} maxLength={200} onChange={(e) => put(e.target.value)} />
      )}
    </label>
  );
}

/** Werte einer Kreatur für CoC, Delta Green, Shadowdark oder Mörk Borg (Felder der Bogenvorlage). */
export function CreatureFields({ system, c, set }: Props) {
  const layout = CREATURE_LAYOUT[system];
  const extra = creatureExtraFields(system);
  const setText = (key: string, value: string) => {
    const { [key]: _old, ...rest } = c.values;
    set({ ...c, values: value ? { ...rest, [key]: value } : rest });
  };
  const setAttack = (i: number, p: Partial<CreatureAttack>) =>
    set({ ...c, attacks: c.attacks.map((a, j) => (j === i ? { ...a, ...p } : a)) });
  const skillLabel = layout.attack === 'percent' ? t('compSkillPct') : t('compHit');
  return (
    <>
      <div className="row wrap">
        <label className="grow">
          {t('compCreatureType')}
          <input
            value={String(c.values[layout.type] ?? '')}
            maxLength={120}
            onChange={(e) => setText(layout.type, e.target.value)}
          />
        </label>
        <label>
          {t('compSize')}
          <select value={c.size} onChange={(e) => set({ ...c, size: Number(e.target.value) })}>
            {SIZES.map((n) => (
              <option key={n} value={n}>
                {n} × {n}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="row wrap comp-nums" data-testid="creature-core">
        {creatureCoreFields(system).map((f) => (
          <ValueField key={f.key} f={f} c={c} set={set} />
        ))}
      </div>
      <label>
        {label(system, layout.notes)}
        <textarea
          rows={3}
          value={String(c.values[layout.notes] ?? '')}
          maxLength={5000}
          placeholder={t('compNotesHint')}
          onChange={(e) => setText(layout.notes, e.target.value)}
        />
      </label>
      {extra.length > 0 && (
        <details className="comp-more">
          <summary>{t('compMoreValues')}</summary>
          <div className="row wrap comp-nums">
            {extra.map((f) => (
              <ValueField key={f.key} f={f} c={c} set={set} />
            ))}
          </div>
        </details>
      )}
      <PortraitPicker value={c.portrait} onChange={(portrait) => set({ ...c, portrait })} />
      <fieldset className="stack">
        <legend>{t('compAttacks')}</legend>
        {c.attacks.map((a, i) => (
          <div key={i} className="stack comp-action-edit">
            <div className="row">
              <input
                className="grow"
                aria-label={t('name')}
                placeholder={t('name')}
                value={a.name}
                maxLength={80}
                onChange={(e) => setAttack(i, { name: e.target.value })}
              />
              {layout.attack !== 'none' && (
                <NumField
                  className="num"
                  aria-label={skillLabel}
                  title={skillLabel}
                  placeholder={layout.attack === 'percent' ? '40' : '+2'}
                  nullable
                  value={a.skill}
                  min={layout.attack === 'percent' ? 0 : -20}
                  max={layout.attack === 'percent' ? 200 : 40}
                  onCommit={(skill) => setAttack(i, { skill })}
                />
              )}
              <input
                className="roll-expr"
                aria-label={t('compDamage')}
                placeholder={t('compDamage')}
                value={a.damage}
                maxLength={200}
                onChange={(e) => setAttack(i, { damage: e.target.value })}
              />
              <button
                type="button"
                className="icon"
                aria-label={`${t('delete')}: ${a.name || i + 1}`}
                onClick={() => set({ ...c, attacks: c.attacks.filter((_, j) => j !== i) })}
              >
                ✕
              </button>
            </div>
            <input
              aria-label={t('compEffect')}
              placeholder={t('compEffect')}
              value={a.text}
              maxLength={2000}
              onChange={(e) => setAttack(i, { text: e.target.value })}
            />
          </div>
        ))}
        {c.attacks.length < ATTACKS_MAX && (
          <button
            type="button"
            className="link"
            onClick={() =>
              set({
                ...c,
                attacks: [...c.attacks, { name: '', text: '', skill: null, damage: '' }],
              })
            }
          >
            + {t('compAttackAdd')}
          </button>
        )}
      </fieldset>
    </>
  );
}
