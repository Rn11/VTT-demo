import { useEffect, useState, type InputHTMLAttributes } from 'react';
import {
  COMPENDIUM_KINDS,
  COMPENDIUM_SYSTEMS,
  PORTRAITS,
  compendiumDataSchema,
  type CompendiumData,
  type CompendiumEntry,
  type CompendiumKind,
  type CompendiumSystem,
  type MonsterAction,
  type MonsterStats,
  type Portrait,
} from '@vtt/shared';
import { send } from '../lib/socket';
import { t, type TextKey } from '../i18n';
import { ImagePicker, Modal } from './ui';
import { SYSTEM_LABEL } from '../lib/compendium';

const KIND_LABEL: Record<CompendiumKind, TextKey> = {
  monster: 'compMonsters',
  item: 'compItems',
  spell: 'compSpells',
};
const PORTRAIT_LABEL: Record<Portrait, TextKey> = {
  monster: 'portraitMonster',
  skeleton: 'portraitSkeleton',
  npc: 'portraitNpc',
  dwarf: 'portraitDwarf',
  hero: 'portraitHero',
  beast: 'portraitBeast',
  dragon: 'portraitDragon',
  ooze: 'portraitOoze',
  zombie: 'portraitZombie',
  horror: 'portraitHorror',
  agent: 'portraitAgent',
};

const blankMonster = (): MonsterStats => ({
  type: '',
  alignment: '',
  ac: 12,
  hp: 10,
  hitDice: '',
  speed: 9,
  speedNote: '',
  abilities: [10, 10, 10, 10, 10, 10],
  cr: '1',
  bonuses: {},
  senses: '',
  languages: '',
  traits: [],
  actions: [],
  portrait: 'monster',
});

/** Leerer eigener Eintrag (id '' = neu anlegen). */
export function blankEntry(kind: CompendiumKind): CompendiumEntry {
  return {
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
}

/** Merkmale als Text: ein Absatz je Merkmal, „Name: Text“. */
const traitsToText = (m: MonsterStats) => m.traits.map((x) => `${x.name}: ${x.text}`).join('\n\n');
function textToTraits(text: string): MonsterStats['traits'] {
  return text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .slice(0, 20)
    .map((p) => {
      const i = p.indexOf(':');
      return i > 0
        ? {
            name: p.slice(0, i).trim().slice(0, 80),
            text: p
              .slice(i + 1)
              .trim()
              .slice(0, 2000),
          }
        : { name: p.slice(0, 80), text: '' };
    });
}

type NumFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
  value: number | null;
  onCommit: (v: number | null) => void;
  min: number;
  max: number;
  /** Dezimalzahlen erlauben (z. B. 4,5 m). */
  decimal?: boolean;
  /** Leeres Feld = null statt alter Wert. */
  nullable?: boolean;
};

/** Zahlenfeld mit lokalem Text: Zwischenstände wie „-“ oder „4,“ bleiben stehen, gespeichert wird beim Verlassen. */
function NumField({ value, onCommit, min, max, decimal, nullable, ...rest }: NumFieldProps) {
  const shown = value === null ? '' : String(value).replace('.', decimal ? ',' : '.');
  const [text, setText] = useState(shown);
  useEffect(() => setText(shown), [shown]);
  const commit = () => {
    const v = text.trim();
    if (v === '' && nullable) return onCommit(null);
    const n = Number(v.replace(',', '.').replace(/^\+/, ''));
    if (v === '' || !Number.isFinite(n)) return setText(shown);
    const clamped = Math.min(max, Math.max(min, decimal ? n : Math.trunc(n)));
    onCommit(clamped);
    setText(String(clamped).replace('.', decimal ? ',' : '.'));
  };
  return (
    <input
      {...rest}
      inputMode={decimal ? 'decimal' : 'numeric'}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
    />
  );
}

function MonsterFields({ m, set }: { m: MonsterStats; set: (m: MonsterStats) => void }) {
  const labels = t('compAbilities').split(' ');
  const [traits, setTraits] = useState(traitsToText(m));
  const setAction = (i: number, p: Partial<MonsterAction>) =>
    set({ ...m, actions: m.actions.map((a, j) => (j === i ? { ...a, ...p } : a)) });
  return (
    <>
      <div className="row wrap">
        <label className="grow">
          {t('compType')}
          <input
            value={m.type}
            maxLength={120}
            onChange={(e) => set({ ...m, type: e.target.value })}
          />
        </label>
        <label className="grow">
          {t('compAlignment')}
          <input
            value={m.alignment}
            maxLength={120}
            onChange={(e) => set({ ...m, alignment: e.target.value })}
          />
        </label>
      </div>
      <div className="row wrap comp-nums">
        <label>
          {t('compAc')}
          <NumField value={m.ac} min={0} max={50} onCommit={(v) => set({ ...m, ac: v ?? m.ac })} />
        </label>
        <label>
          {t('compHp')}
          <NumField
            value={m.hp}
            min={1}
            max={99_999}
            onCommit={(v) => set({ ...m, hp: v ?? m.hp })}
          />
        </label>
        <label>
          {t('compHitDice')}
          <input
            value={m.hitDice}
            maxLength={40}
            onChange={(e) => set({ ...m, hitDice: e.target.value })}
          />
        </label>
        <label>
          {t('compSpeedM')}
          <NumField
            decimal
            value={m.speed}
            min={0}
            max={1000}
            onCommit={(v) => set({ ...m, speed: v ?? m.speed })}
          />
        </label>
        <label>
          {t('compCr')}
          <input value={m.cr} maxLength={8} onChange={(e) => set({ ...m, cr: e.target.value })} />
        </label>
      </div>
      <label>
        {t('compSpeedNote')}
        <input
          value={m.speedNote}
          maxLength={120}
          onChange={(e) => set({ ...m, speedNote: e.target.value })}
        />
      </label>
      <div className="comp-abilities">
        {m.abilities.map((v, i) => (
          <label key={i} className="comp-ability">
            <span className="small muted">{labels[i]}</span>
            <NumField
              value={v}
              min={0}
              max={30}
              onCommit={(n) => {
                const abilities = [...m.abilities] as MonsterStats['abilities'];
                abilities[i] = n ?? v;
                set({ ...m, abilities });
              }}
            />
          </label>
        ))}
      </div>
      <div className="row wrap">
        <label className="grow">
          {t('compSenses')}
          <input
            value={m.senses}
            maxLength={120}
            onChange={(e) => set({ ...m, senses: e.target.value })}
          />
        </label>
        <label className="grow">
          {t('compLanguages')}
          <input
            value={m.languages}
            maxLength={120}
            onChange={(e) => set({ ...m, languages: e.target.value })}
          />
        </label>
      </div>
      <label>
        {t('compPortrait')}
        <select
          value={m.portrait}
          onChange={(e) => set({ ...m, portrait: e.target.value as Portrait })}
        >
          {PORTRAITS.map((p) => (
            <option key={p} value={p}>
              {t(PORTRAIT_LABEL[p])}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t('compTraits')}
        <textarea
          rows={4}
          value={traits}
          placeholder={t('compTraitsHint')}
          onChange={(e) => setTraits(e.target.value)}
          onBlur={() => set({ ...m, traits: textToTraits(traits) })}
        />
      </label>
      <fieldset className="stack">
        <legend>{t('compActions')}</legend>
        {m.actions.map((a, i) => (
          <div key={i} className="stack comp-action-edit">
            <div className="row">
              <input
                className="grow"
                aria-label={t('name')}
                placeholder={t('name')}
                value={a.name}
                maxLength={80}
                onChange={(e) => setAction(i, { name: e.target.value })}
              />
              <NumField
                className="num"
                aria-label={t('compHit')}
                title={t('compHit')}
                placeholder="+4"
                nullable
                value={a.hit}
                min={-20}
                max={40}
                onCommit={(hit) => setAction(i, { hit })}
              />
              <input
                className="roll-expr"
                aria-label={t('compDamage')}
                placeholder={t('compDamage')}
                value={a.damage}
                maxLength={200}
                onChange={(e) => setAction(i, { damage: e.target.value })}
              />
              <button
                type="button"
                className="icon"
                aria-label={`${t('delete')}: ${a.name}`}
                onClick={() => set({ ...m, actions: m.actions.filter((_, j) => j !== i) })}
              >
                ✕
              </button>
            </div>
            <input
              aria-label={t('compText')}
              placeholder={t('compText')}
              value={a.text}
              maxLength={2000}
              onChange={(e) => setAction(i, { text: e.target.value })}
            />
          </div>
        ))}
        {m.actions.length < 20 && (
          <button
            type="button"
            className="link"
            onClick={() =>
              set({ ...m, actions: [...m.actions, { name: '', text: '', hit: null, damage: '' }] })
            }
          >
            + {t('compActionAdd')}
          </button>
        )}
      </fieldset>
    </>
  );
}

/** Formular für eigene Einträge (neu, Kopie eines SRD-Eintrags oder bearbeiten). */
export function CompendiumEditor({
  entry,
  onClose,
}: {
  entry: CompendiumEntry;
  onClose: () => void;
}) {
  const { id: _id, source: _source, ...initial } = entry;
  const [data, setData] = useState<CompendiumData>(initial);
  const [error, setError] = useState(false);
  const isNew = entry.id === '';
  const set = (p: Partial<CompendiumData>) => setData((d) => ({ ...d, ...p }));

  const save = () => {
    // Leere Aktionen weglassen, Rest prüft das Schema (gleich wie der Server).
    const clean: CompendiumData = {
      ...data,
      monster: data.monster
        ? { ...data.monster, actions: data.monster.actions.filter((a) => a.name.trim()) }
        : null,
    };
    const parsed = compendiumDataSchema.safeParse(clean);
    if (!parsed.success) return setError(true);
    send(
      isNew
        ? { type: 'compendium.create', entry: parsed.data }
        : { type: 'compendium.update', id: entry.id, entry: parsed.data },
    );
    onClose();
  };

  return (
    <Modal title={isNew ? t('compNew') : t('edit')} onClose={onClose}>
      <div className="stack comp-editor">
        <div className="row wrap">
          <label>
            {t('compKind')}
            <select
              value={data.kind}
              disabled={!isNew}
              onChange={(e) => {
                const kind = e.target.value as CompendiumKind;
                set({
                  kind,
                  // Kreaturen anderer Systeme behalten ihre Werte (kein D&D-Monster daraus machen).
                  monster:
                    kind === 'monster' && !data.creature ? (data.monster ?? blankMonster()) : null,
                  system: kind === 'monster' && !data.creature ? 'dnd5e' : data.system,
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
          {!data.monster && (
            <label>
              {t('compSystem')}
              <select
                value={data.system}
                disabled={!!data.creature}
                onChange={(e) => set({ system: e.target.value as CompendiumSystem })}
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
        {data.kind !== 'monster' && (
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
        {data.monster && <MonsterFields m={data.monster} set={(monster) => set({ monster })} />}
        {data.creature && <p className="muted small">{t('compCreatureHint')}</p>}
        <label>
          {t('compImage')}
          <ImagePicker
            value={data.assetId}
            onChange={(assetId) => set({ assetId })}
            label={t('compImage')}
          />
        </label>
        {error && <p className="error-text">{t('compInvalid')}</p>}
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
    </Modal>
  );
}
