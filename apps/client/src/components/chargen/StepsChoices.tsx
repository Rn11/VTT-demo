import {
  ChargenError,
  SKILL_KEYS,
  SKILL_NAMES,
  buildCharacter,
  classSkillCount,
  classSkillOptions,
  classSpellOptions,
  finalScores,
  fromBook,
  gearItems,
  localizeEntry,
  localizeError,
  spellCounts,
  type BuiltCharacter,
  type CompendiumEntry,
  type Edition,
  type Rulebook,
  type SkillKey,
} from '@vtt/shared';
import { useState } from 'react';
import { lang, t } from '../../i18n';
import { useGame } from '../../lib/store';
import { useBook } from '../../lib/book';
import { editionOf } from '../../lib/edition';
import { SPELL_FILTER_MIN, visibleSpells } from '../../lib/spellPicker';
import {
  baseScores,
  fixedSkills,
  freeSkillCount,
  spellKey,
  toChoice,
  toggle,
  type Draft,
} from './draft';
import { spellName, tr, type StepProps } from './StepsBasics';

export function SkillChecks({
  legend,
  keys,
  picked,
  blocked,
  max,
  onToggle,
  testId,
}: {
  legend: string;
  keys: readonly SkillKey[];
  picked: readonly SkillKey[];
  /** Schon anderweitig gewählt bzw. vergeben. */
  blocked: readonly SkillKey[];
  max: number;
  onToggle: (s: SkillKey) => void;
  testId: string;
}) {
  return (
    <fieldset className="chargen-checks" data-testid={testId}>
      <legend>{legend}</legend>
      {keys.map((s) => {
        const on = picked.includes(s) || blocked.includes(s);
        const full = picked.length >= max && !picked.includes(s);
        return (
          <label key={s} className="check">
            <input
              type="checkbox"
              checked={on}
              disabled={blocked.includes(s) || full}
              onChange={() => onToggle(s)}
            />
            {tr(SKILL_NAMES[s])}
          </label>
        );
      })}
    </fieldset>
  );
}

export function StepSkills({ d, set }: StepProps) {
  const book = useBook();
  const cls = fromBook(book.classes, d.cls).create;
  const fixed = fixedSkills(d, book);
  const free = freeSkillCount(d, book);
  const count = classSkillCount(d.cls, [...fixed, ...d.freeSkills], book);
  const all = [...fixed, ...d.freeSkills, ...d.skills];
  return (
    <div className="stack">
      {fixed.length > 0 && (
        <p className="muted small">
          {t('chargenGranted')}: {fixed.map((s) => tr(SKILL_NAMES[s])).join(', ')}
        </p>
      )}
      <SkillChecks
        testId="chargen-class-skills"
        legend={t('chargenPickSkills', { n: count, picked: d.skills.length })}
        keys={classSkillOptions(d.cls, book)}
        picked={d.skills}
        blocked={[...fixed, ...d.freeSkills]}
        max={count}
        onToggle={(s) => set({ skills: toggle(d.skills, s, count) })}
      />
      {free > 0 && (
        <SkillChecks
          testId="chargen-free-skills"
          legend={t('chargenFreeSkills', { n: free, picked: d.freeSkills.length })}
          keys={SKILL_KEYS}
          picked={d.freeSkills}
          blocked={[...fixed, ...d.skills]}
          max={free}
          onToggle={(s) => set({ freeSkills: toggle(d.freeSkills, s, free) })}
        />
      )}
      {cls.expertise && (
        <SkillChecks
          testId="chargen-expertise"
          legend={t('chargenExpertise', { n: cls.expertise, picked: d.expertise.length })}
          keys={all}
          picked={d.expertise}
          blocked={[]}
          max={cls.expertise}
          onToggle={(s) => set({ expertise: toggle(d.expertise, s, cls.expertise!) })}
        />
      )}
    </div>
  );
}

export const itemList = (
  rows: Parameters<typeof gearItems>[0],
  { custom }: Rulebook,
  edition?: Edition,
) =>
  gearItems(rows, lang, edition, custom)
    .map((it) => (it.qty > 1 ? `${it.qty}× ${it.name}` : it.name))
    .join(', ');

export function StepEquipment({ d, set }: StepProps) {
  const book = useBook();
  const cls = fromBook(book.classes, d.cls).create;
  const bg = fromBook(book.backgrounds, d.background);
  return (
    <div className="stack">
      <div className="chargen-cards" role="radiogroup" aria-label={t('chargenStepEquipment')}>
        {cls.packs.map((p, i) => (
          <label key={i} className={`chargen-card${d.pack === i ? ' active' : ''}`}>
            <input
              type="radio"
              name="pack"
              checked={d.pack === i}
              onChange={() => set({ pack: i as 0 | 1 })}
            />
            <strong>{t('chargenPack', { n: i + 1 })}</strong>
            <span className="small">{itemList(p.items, book)}</span>
          </label>
        ))}
      </div>
      <p className="muted small">
        {t('chargenBgItems', { list: itemList(bg.items, book), gold: bg.gold })}
      </p>
    </div>
  );
}

/** Zauber zum Ankreuzen (auch im Stufenaufstieg); `grade` zeigt den Grad dazu. */
export function SpellChecks({
  legend,
  options,
  picked,
  max,
  onToggle,
  testId,
  grade = false,
}: {
  grade?: boolean;
  legend: string;
  options: readonly CompendiumEntry[];
  picked: readonly string[];
  max: number;
  onToggle: (k: string) => void;
  testId: string;
}) {
  const [query, setQuery] = useState('');
  const filter = options.length >= SPELL_FILTER_MIN;
  return (
    <fieldset className="chargen-checks chargen-spells" data-testid={testId}>
      <legend>{legend}</legend>
      {filter && (
        <input
          type="search"
          className="chargen-spell-filter"
          aria-label={t('spellFilter')}
          placeholder={t('spellFilter')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      )}
      {visibleSpells(options, filter ? query : '', picked, lang).map((e) => {
        const k = spellKey(e.id);
        const on = picked.includes(k);
        return (
          <label key={k} className="check" title={localizeEntry(e, lang).text}>
            <input
              type="checkbox"
              checked={on}
              disabled={!on && picked.length >= max}
              onChange={() => onToggle(k)}
            />
            {spellName(e)}
            {grade && e.level ? (
              <span className="muted"> · {t('slotLevel', { level: e.level })}</span>
            ) : null}
          </label>
        );
      })}
    </fieldset>
  );
}

export function StepSpells({ d, set }: StepProps) {
  const edition = useGame(editionOf);
  const book = useBook();
  const sp = fromBook(book.classes, d.cls).create.spells;
  if (!sp) return <p className="muted">{t('chargenNoSpells')}</p>;
  const n = spellCounts(edition, d.cls, finalScores({ ...d, scores: baseScores(d) }, book), book);
  const spellsKey = sp.prep === 'book' ? 'chargenSpellsBook' : 'chargenSpells';
  return (
    <div className="stack">
      <SpellChecks
        testId="chargen-cantrips"
        legend={t('chargenCantrips', { n: n.cantrips, picked: d.cantrips.length })}
        options={classSpellOptions(edition, d.cls, 0, book).filter(
          (e) => spellKey(e.id) !== d.speciesCantrip,
        )}
        picked={d.cantrips}
        max={n.cantrips}
        onToggle={(k) => set({ cantrips: toggle(d.cantrips, k, n.cantrips) })}
      />
      <SpellChecks
        testId="chargen-spells"
        legend={t(spellsKey, { n: n.spells, picked: d.spells.length })}
        options={classSpellOptions(edition, d.cls, 1, book)}
        picked={d.spells}
        max={n.spells}
        onToggle={(k) => set({ spells: toggle(d.spells, k, n.spells) })}
      />
      {sp.prep === 'prepared' && <p className="muted small">{t('chargenPrepared')}</p>}
    </div>
  );
}

/** Vorschau des fertigen Bogens oder übersetzte Fehlermeldung. */
export function preview(d: Draft, edition: Edition, book: Rulebook): BuiltCharacter | string {
  try {
    return buildCharacter(toChoice(d, book), lang, edition, book);
  } catch (err) {
    if (err instanceof ChargenError) return localizeError({ code: err.code }, lang);
    throw err;
  }
}

export function SummaryCard({ built }: { built: BuiltCharacter | string }) {
  if (typeof built === 'string') return <p className="error">{built}</p>;
  const v = built.values;
  const facts = [
    String(v['class']),
    String(v['species']),
    String(v['background']),
    `${t('chargenSpeed', { m: Number(v['speed']).toLocaleString(lang) })}`,
  ];
  return (
    <div className="chargen-summary" data-testid="chargen-summary">
      <p>{facts.join(' · ')}</p>
      <p className="chargen-stats">
        <span>
          {t('chargenHp')} <strong>{String(v['hpMax'])}</strong>
        </span>
        <span>
          {t('chargenAc')} <strong data-testid="chargen-ac">{String(v['ac'])}</strong>
        </span>
      </p>
      <p className="small">
        {t('chargenItems', { list: built.items.map((it) => it.name).join(', ') })}
      </p>
      <p className="muted small">{t('chargenSummaryHint')}</p>
    </div>
  );
}
