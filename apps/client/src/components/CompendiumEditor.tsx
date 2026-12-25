import { useState, type ReactNode } from 'react';
import {
  COMPENDIUM_KINDS,
  COMPENDIUM_SYSTEMS,
  SCALE_MAX_LENGTH,
  blankBuild,
  blankCreature,
  buildNameTaken,
  buildNamesOk,
  blankMonster,
  compendiumDataSchema,
  isBuildKind,
  isCreatureSystem,
  localizeError,
  switchCreatureSystem,
  type BuildFeature,
  type CompendiumData,
  type CompendiumEntry,
  type CompendiumKind,
  type CompendiumSystem,
} from '@vtt/shared';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { lang, t } from '../i18n';
import { ImagePicker, Modal } from './ui';
import { KIND_LABEL, SYSTEM_LABEL, suggestMeta } from '../lib/compendium';
import { SpellClasses } from './SpellClasses';
import { ItemSpellEditor } from './ItemSpellEditor';
import { NumField } from './NumField';
import { BuildFields } from './BuildFields';
import { MonsterFields } from './MonsterFields';
import { CreatureFields } from './CreatureFields';
import { CompendiumPreview } from './CompendiumDetail';

/** Leerer eigener Eintrag (id '' = neu anlegen). */
export function blankEntry(
  kind: CompendiumKind,
  system: CompendiumSystem = 'dnd5e',
): CompendiumEntry {
  const base: CompendiumEntry = {
    id: '',
    kind,
    name: '',
    nameEn: '',
    meta: '',
    text: '',
    roll: '',
    level: kind === 'spell' ? 1 : null,
    uses: null,
    monster: kind === 'monster' ? blankMonster() : null,
    system: 'dnd5e',
    creature: null,
    assetId: null,
    source: 'custom',
  };
  if (isBuildKind(kind)) return { ...base, build: blankBuild(kind, lang) };
  if (system === 'dnd5e') return base;
  const { id: _i, source: _s, ...data } = base;
  return { ...base, ...switchCreatureSystem(data, system) };
}

/** Nur ganz leere Merkmale fallen weg; eines ohne Namen meldet das Speichern. */
const featureStarted = (f: BuildFeature): boolean =>
  Boolean(f.name.trim() || f.text.trim() || f.roll.trim() || f.uses || f.spells.length);

/** Eintrag für Speichern und Vorschau: leere Angriffe weg, Kurzinfo vorschlagen. */
function cleaned(data: CompendiumData): CompendiumData {
  const named = <T extends { name: string }>(list: T[]) => list.filter((a) => a.name.trim());
  const d: CompendiumData = {
    ...data,
    monster: data.monster ? { ...data.monster, actions: named(data.monster.actions) } : null,
    creature: data.creature ? { ...data.creature, attacks: named(data.creature.attacks) } : null,
    ...(data.build
      ? { build: { ...data.build, features: data.build.features.filter(featureStarted) } }
      : {}),
  };
  return d.meta.trim() ? d : { ...d, meta: suggestMeta(d) };
}

/** Formular für eigene Einträge (neu, Kopie eines SRD-Eintrags oder bearbeiten). */
export function CompendiumEditor({
  entry,
  onClose,
  note,
}: {
  entry: CompendiumEntry;
  onClose: () => void;
  /** Hinweis über dem Formular (z. B. nach dem Einfügen aus Text). */
  note?: ReactNode;
}) {
  const { id: _id, source: _source, ...initial } = entry;
  const [data, setData] = useState<CompendiumData>(initial);
  const [error, setError] = useState<string | null>(null);
  const building = isBuildKind(data.kind);
  const isNew = entry.id === '';
  const set = (p: Partial<CompendiumData>) => setData((d) => ({ ...d, ...p }));

  const clean = cleaned(data);
  const save = () => {
    // Gleiches Schema wie der Server.
    if (clean.build?.features.some((f) => !f.name.trim())) return setError(t('buildFeatureNoName'));
    const parsed = compendiumDataSchema.safeParse(clean);
    if (!parsed.success) return setError(t('compInvalid'));
    if (!buildNamesOk(parsed.data)) return setError(localizeError({ code: 'className' }, lang));
    const others = Object.values(useGame.getState().compendium).filter((e) => e.id !== entry.id);
    if (buildNameTaken(parsed.data, others))
      return setError(localizeError({ code: 'buildNameTaken' }, lang));
    send(
      isNew
        ? { type: 'compendium.create', entry: parsed.data }
        : { type: 'compendium.update', id: entry.id, entry: parsed.data },
    );
    onClose();
  };

  return (
    <Modal title={isNew ? t('compNew') : t('edit')} onClose={onClose}>
      {note}
      <div className="comp-editor-grid">
        <div className="stack comp-editor">
          <div className="row wrap">
            <label>
              {t('compKind')}
              <select
                value={data.kind}
                disabled={!isNew}
                onChange={(e) => {
                  const kind = e.target.value as CompendiumKind;
                  if (data.build?.features.length && !window.confirm(t('buildKindAsk'))) return;
                  const isMonster = kind === 'monster';
                  if (isBuildKind(kind)) {
                    const { meta, text, name, nameEn, assetId } = data;
                    const { id: _i, source: _s, ...blank } = blankEntry(kind);
                    setData({ ...blank, meta, text, name, nameEn, assetId });
                    return;
                  }
                  set({
                    kind,
                    build: undefined,
                    monster:
                      isMonster && data.system === 'dnd5e'
                        ? (data.monster ?? blankMonster())
                        : null,
                    creature:
                      isMonster && isCreatureSystem(data.system)
                        ? (data.creature ?? blankCreature(data.system))
                        : null,
                    level: kind === 'spell' ? (data.level ?? 1) : null,
                  });
                }}
              >
                {COMPENDIUM_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {t(KIND_LABEL[k])}
                  </option>
                ))}
              </select>
            </label>
            {!building && (
              <label>
                {t('compSystem')}
                <select
                  value={data.system}
                  onChange={(e) =>
                    setData((d) => switchCreatureSystem(d, e.target.value as CompendiumSystem))
                  }
                >
                  {COMPENDIUM_SYSTEMS.map((sys) => (
                    <option key={sys} value={sys}>
                      {SYSTEM_LABEL[sys]}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="grow">
              {t('name')}
              <input
                value={data.name}
                maxLength={80}
                autoFocus
                onChange={(e) => set({ name: e.target.value })}
              />
            </label>
            <label className="grow">
              {t('compNameEn')}
              <input
                value={data.nameEn}
                maxLength={80}
                onChange={(e) => set({ nameEn: e.target.value })}
              />
            </label>
          </div>
          <label>
            {t('compMeta')}
            <input
              value={data.meta}
              maxLength={120}
              placeholder={suggestMeta(data)}
              onChange={(e) => set({ meta: e.target.value })}
            />
          </label>
          <label>
            {t('compText')}
            <textarea
              rows={3}
              value={data.text}
              maxLength={5000}
              onChange={(e) => set({ text: e.target.value })}
            />
          </label>
          {data.kind === 'spell' && data.system === 'dnd5e' && (
            <SpellClasses
              value={data.classes ?? []}
              onChange={(classes) => set({ classes: classes.length ? classes : undefined })}
            />
          )}
          {data.kind !== 'monster' && !building && (
            <div className="row wrap">
              <label className="grow">
                {t('compRoll')}
                <input
                  value={data.roll}
                  maxLength={200}
                  onChange={(e) => set({ roll: e.target.value })}
                />
              </label>
              {data.kind === 'spell' && (
                <label>
                  {t('compLevel')}
                  <NumField
                    value={data.level ?? 0}
                    min={0}
                    max={9}
                    onCommit={(level) => set({ level: level ?? 0 })}
                  />
                </label>
              )}
              {data.kind === 'spell' && (
                <label>
                  {t('spellScale')}
                  <input
                    className="num"
                    title={t('spellScaleHint')}
                    value={data.scale ?? ''}
                    maxLength={SCALE_MAX_LENGTH}
                    onChange={(e) => set({ scale: e.target.value || undefined })}
                  />
                </label>
              )}
              <label>
                {t('compUses')}
                <NumField
                  nullable
                  value={data.uses}
                  min={0}
                  max={999}
                  onCommit={(uses) => set({ uses })}
                />
              </label>
            </div>
          )}
          {data.kind === 'item' && data.system === 'dnd5e' && (
            <ItemSpellEditor
              spells={data.spells ?? []}
              onChange={(spells) => set({ spells: spells.length ? spells : undefined })}
            />
          )}
          {data.build && (
            <BuildFields build={data.build} isNew={isNew} set={(build) => set({ build })} />
          )}
          {data.monster && <MonsterFields m={data.monster} set={(monster) => set({ monster })} />}
          {data.creature && isCreatureSystem(data.system) && (
            <CreatureFields
              system={data.system}
              c={data.creature}
              set={(creature) => set({ creature })}
            />
          )}
          <label>
            {t('compImage')}
            <ImagePicker
              value={data.assetId}
              onChange={(assetId) => set({ assetId })}
              label={t('compImage')}
            />
          </label>
          {error && (
            <p className="error-text" role="alert">
              {error}
            </p>
          )}
          <div className="row">
            <span className="grow" />
            <button type="button" className="secondary" onClick={onClose}>
              {t('cancel')}
            </button>
            <button type="button" disabled={!data.name.trim()} onClick={save}>
              {t('save')}
            </button>
          </div>
        </div>
        <aside className="comp-preview" aria-label={t('compPreview')}>
          <h3 className="small muted">{t('compPreview')}</h3>
          <CompendiumPreview entry={{ ...clean, id: entry.id || 'preview', source: 'custom' }} />
        </aside>
      </div>
    </Modal>
  );
}
