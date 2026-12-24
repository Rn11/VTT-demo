import { useState } from 'react';
import {
  DEFENSES,
  formatBonuses,
  parseBonuses,
  parseDamageTypes,
  type Defense,
  type MonsterAction,
  type MonsterStats,
} from '@vtt/shared';
import { lang, t } from '../i18n';
import { DEFENSE_LABEL, damageTypeName } from './DamageType';
import { NumField } from './NumField';
import { PortraitPicker } from './PortraitPicker';
import { SheetRider } from './SheetRider';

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

/** Abwehr-Liste als Text eintippen („Feuer, Gift“), beim Verlassen in Schadensarten lesen. */
function DefenseInput({
  m,
  k,
  set,
}: {
  m: MonsterStats;
  k: Defense;
  set: (m: MonsterStats) => void;
}) {
  const shown = (m[k] ?? []).map(damageTypeName).join(', ');
  const [text, setText] = useState(shown);
  return (
    <label className="grow">
      {t(DEFENSE_LABEL[k])}
      <input
        value={text}
        maxLength={200}
        title={t('defenseHint')}
        data-testid={`monster-${k}`}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          const list = parseDamageTypes(text);
          setText(list.map(damageTypeName).join(', '));
          set({ ...m, [k]: list.length ? list : undefined });
        }}
      />
    </label>
  );
}

/** Rettungswürfe und Fertigkeiten als Text („GES +6, Wahrnehmung +13“), beim Verlassen gelesen. */
function BonusInput({ m, set }: { m: MonsterStats; set: (m: MonsterStats) => void }) {
  const [text, setText] = useState(formatBonuses(m.bonuses, lang));
  return (
    <label>
      {t('compBonuses')}
      <input
        value={text}
        maxLength={400}
        placeholder={t('compBonusesHint')}
        data-testid="monster-bonuses"
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          const { bonuses } = parseBonuses(text);
          setText(formatBonuses(bonuses, lang));
          set({ ...m, bonuses });
        }}
      />
    </label>
  );
}

export function MonsterFields({ m, set }: { m: MonsterStats; set: (m: MonsterStats) => void }) {
  const labels = t('compAbilities').split(' ');
  const [traits, setTraits] = useState(traitsToText(m));
  // Ohne Angriffswurf keine Zusatzwirkung (sonst bliebe sie unsichtbar gespeichert).
  const setAction = (i: number, p: Partial<MonsterAction>) =>
    set({
      ...m,
      actions: m.actions.map((a, j) =>
        j === i ? { ...a, ...p, ...(p.hit === null ? { onHit: undefined } : {}) } : a,
      ),
    });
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
      <BonusInput m={m} set={set} />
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
      <div className="row wrap">
        {DEFENSES.map((k) => (
          <DefenseInput key={k} m={m} k={k} set={set} />
        ))}
      </div>
      <PortraitPicker value={m.portrait} onChange={(portrait) => set({ ...m, portrait })} />
      <label>
        {t('compTraits')}
        <textarea
          rows={4}
          value={traits}
          placeholder={t('compTraitsHint')}
          onChange={(e) => setTraits(e.target.value)}
          onBlur={() => traits !== traitsToText(m) && set({ ...m, traits: textToTraits(traits) })}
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
                aria-label={`${t('delete')}: ${a.name || i + 1}`}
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
            {a.hit !== null && (
              <SheetRider
                editable
                name={a.name || String(i + 1)}
                rider={a.onHit}
                onChange={(onHit) => setAction(i, { onHit })}
              />
            )}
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
