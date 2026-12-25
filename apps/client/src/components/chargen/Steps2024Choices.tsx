import {
  BACKGROUND_GOLD,
  ChargenError,
  LANGUAGES_2024,
  LANGUAGE_2024_KEYS,
  ORIGIN_FEAT_KEYS,
  SKILL_KEYS,
  SKILL_NAMES,
  WEAPON_KINDS,
  buildCharacter2024,
  classSkillCount,
  classSkills2024,
  fromBook,
  grantedSkills2024,
  languageCount,
  localizeError,
  masteryCount,
  masteryOptions,
  spellCounts2024,
  spellOptions2024,
  type BuiltCharacter,
  type Rulebook,
  type SkillKey,
  type WeaponKind,
} from '@vtt/shared';
import { useBook } from '../../lib/book';
import { lang, t } from '../../i18n';
import { FeatFields } from '../FeatFields';
import { toggle } from './draft';
import {
  chosenSkills,
  expertSkills,
  featSpells,
  featsOf,
  speciesFeats,
  speciesLists,
  spellPart,
  toChoice2024,
  type Draft2024,
} from './draft2024';
import type { Step2024Props } from './Steps2024Origin';
import { SkillChecks, SpellChecks, itemList } from './StepsChoices';
import { tr } from './StepsBasics';

/** Ankreuzliste für kurze Namen (Sprachen, Waffenarten). */
function NameChecks<K extends string>({
  legend,
  keys,
  name,
  picked,
  max,
  onChange,
  testId,
}: {
  legend: string;
  keys: readonly K[];
  name: (k: K) => string;
  picked: readonly K[];
  max: number;
  onChange: (v: K[]) => void;
  testId: string;
}) {
  return (
    <fieldset className="chargen-checks" data-testid={testId}>
      <legend>{legend}</legend>
      {keys.map((k) => (
        <label key={k} className="check">
          <input
            type="checkbox"
            checked={picked.includes(k)}
            disabled={!picked.includes(k) && picked.length >= max}
            onChange={() => onChange(toggle(picked, k, max))}
          />
          {name(k)}
        </label>
      ))}
    </fieldset>
  );
}

/** Freie Fertigkeiten von Hintergrund und Spezies. */
function OriginSkills({ d, set }: Step2024Props) {
  const book = useBook();
  const bg = fromBook(book.backgrounds2024, d.background);
  const sp = fromBook(book.species2024, d.species);
  const free = d.backgroundSkills;
  return (
    <>
      {bg.freeSkills > 0 && (
        <SkillChecks
          testId="chargen-background-skills"
          legend={t('chargenBackgroundSkills', { n: bg.freeSkills, picked: free.length })}
          keys={SKILL_KEYS}
          picked={free}
          blocked={chosenSkills(d, book).filter((s) => !free.includes(s))}
          max={bg.freeSkills}
          onToggle={(s) => set({ backgroundSkills: toggle(free, s, bg.freeSkills) })}
        />
      )}
      {sp.skill !== undefined && (
        <label className="field">
          <span>{t('chargenSpeciesSkill')}</span>
          <select
            aria-label={t('chargenSpeciesSkill')}
            value={d.speciesSkill ?? ''}
            onChange={(e) => set({ speciesSkill: (e.target.value || null) as SkillKey | null })}
          >
            <option value="">{t('chargenNone')}</option>
            {(sp.skill ?? SKILL_KEYS)
              .filter((s) => s === d.speciesSkill || !chosenSkills(d, book).includes(s))
              .map((s) => (
                <option key={s} value={s}>
                  {tr(SKILL_NAMES[s])}
                </option>
              ))}
          </select>
        </label>
      )}
    </>
  );
}

export function Step2024Skills({ d, set }: Step2024Props) {
  const book = useBook();
  const { expertise } = fromBook(book.classes, d.cls).create;
  const fixed = fromBook(book.backgrounds2024, d.background).skills;
  const fromSpecies = fromBook(book.species2024, d.species).skills ?? [];
  const granted = grantedSkills2024({ ...d, speciesSkill: d.speciesSkill ?? undefined }, book);
  const skillCount = classSkillCount(d.cls, granted, book);
  const languages = languageCount(d.cls, book);
  return (
    <div className="stack">
      {fixed.length > 0 && (
        <p className="muted small">
          {t('chargenFromBackground')}: {fixed.map((s) => tr(SKILL_NAMES[s])).join(', ')}
        </p>
      )}
      {fromSpecies.length > 0 && (
        <p className="muted small">
          {t('chargenGranted')}: {fromSpecies.map((s) => tr(SKILL_NAMES[s])).join(', ')}
        </p>
      )}
      <OriginSkills d={d} set={set} />
      <SkillChecks
        testId="chargen-class-skills"
        legend={t('chargenPickSkills', { n: skillCount, picked: d.skills.length })}
        keys={classSkills2024(d.cls, book)}
        picked={d.skills}
        blocked={granted}
        max={skillCount}
        onToggle={(s) => set({ skills: toggle(d.skills, s, skillCount) })}
      />
      {expertise && (
        <SkillChecks
          testId="chargen-expertise"
          legend={t('chargenExpertise', { n: expertise, picked: d.expertise.length })}
          keys={expertSkills(d, book)}
          picked={d.expertise}
          blocked={[]}
          max={expertise}
          onToggle={(s) => set({ expertise: toggle(d.expertise, s, expertise) })}
        />
      )}
      <NameChecks
        testId="chargen-languages"
        legend={t('chargenLanguages', { n: languages, picked: d.languages.length })}
        keys={LANGUAGE_2024_KEYS}
        name={(k) => tr(LANGUAGES_2024[k])}
        picked={d.languages}
        max={languages}
        onChange={(v) => set({ languages: v })}
      />
    </div>
  );
}

const kindName = (k: WeaponKind): string =>
  `${lang === 'en' ? WEAPON_KINDS[k].en : WEAPON_KINDS[k].de[0]} (${t(`mastery_${WEAPON_KINDS[k].mastery}`)})`;

function PackCard({
  name,
  checked,
  title,
  text,
  onPick,
}: {
  name: string;
  checked: boolean;
  title: string;
  text: string;
  onPick: () => void;
}) {
  return (
    <label className={`chargen-card${checked ? ' active' : ''}`}>
      <input type="radio" name={name} checked={checked} onChange={onPick} />
      <strong>{title}</strong>
      <span className="small">{text}</span>
    </label>
  );
}

export function Step2024Equipment({ d, set }: Step2024Props) {
  const book = useBook();
  const cls = fromBook(book.classes, d.cls).create2024;
  const bg = fromBook(book.backgrounds2024, d.background);
  const count = masteryCount(d.cls, book);
  const packText = (items: typeof bg.items, gold: number) =>
    [...(items.length ? [itemList(items, book, '2024')] : []), t('chargenGold', { n: gold })].join(
      ' · ',
    );
  return (
    <div className="stack">
      <div className="chargen-cards" role="radiogroup" aria-label={t('chargenStepEquipment')}>
        {cls.packs.map((p, i) => (
          <PackCard
            key={i}
            name="pack"
            checked={d.pack === i}
            title={p.items.length ? t('chargenPack', { n: i + 1 }) : t('chargenOnlyGold')}
            text={packText(p.items, p.gold)}
            onPick={() => set({ pack: i })}
          />
        ))}
      </div>
      {bg.items.length > 0 && (
        <div className="chargen-cards" role="radiogroup" aria-label={t('chargenStepBackground')}>
          <PackCard
            name="background-pack"
            checked={d.backgroundPack === 0}
            title={tr(bg.name)}
            text={packText(bg.items, bg.gold)}
            onPick={() => set({ backgroundPack: 0 })}
          />
          <PackCard
            name="background-pack"
            checked={d.backgroundPack === 1}
            title={t('chargenOnlyGold')}
            text={packText([], BACKGROUND_GOLD)}
            onPick={() => set({ backgroundPack: 1 })}
          />
        </div>
      )}
      {count > 0 && (
        <>
          <NameChecks
            testId="chargen-masteries"
            legend={t('chargenMasteries', { n: count, picked: d.masteries.length })}
            keys={masteryOptions(d.cls, book)}
            name={kindName}
            picked={d.masteries}
            max={count}
            onChange={(v) => set({ masteries: v })}
          />
          <p className="muted small">{t('chargenMasteriesHint')}</p>
        </>
      )}
    </div>
  );
}

export function Step2024Spells({ d, set }: Step2024Props) {
  const book = useBook();
  const part = spellPart(d);
  const n = spellCounts2024(part, book);
  const inBook = fromBook(book.classes, d.cls).cast?.like === 'wizard';
  return (
    <div className="stack">
      {n.cantrips > 0 && (
        <SpellChecks
          testId="chargen-cantrips"
          legend={t('chargenCantrips', { n: n.cantrips, picked: d.cantrips.length })}
          options={spellOptions2024(part, 0, book)}
          picked={d.cantrips}
          max={n.cantrips}
          onToggle={(k) => set({ cantrips: toggle(d.cantrips, k, n.cantrips) })}
        />
      )}
      <SpellChecks
        testId="chargen-spells"
        legend={t(inBook ? 'chargenSpellsBook' : 'chargenSpellsPrepared', {
          n: n.spells,
          picked: d.spells.length,
        })}
        options={spellOptions2024(part, 1, book)}
        picked={d.spells}
        max={n.spells}
        onToggle={(k) => set({ spells: toggle(d.spells, k, n.spells) })}
      />
    </div>
  );
}

export function Step2024Feats({ d, set }: Step2024Props) {
  const book = useBook();
  const bg = fromBook(book.backgrounds2024, d.background);
  const human = fromBook(book.species2024, d.species).originFeat;
  const skills = (own: Draft2024['speciesFeat']) => {
    const taken = [
      ...chosenSkills(d, book),
      ...featsOf(d, book)
        .filter((f) => f !== own)
        .flatMap((f) => f.skills ?? []),
    ];
    return SKILL_KEYS.filter((s) => !taken.includes(s));
  };
  return (
    <div className="stack">
      <h4>{t('chargenStepBackground')}</h4>
      <FeatFields
        testId="chargen-background-feat"
        value={d.backgroundFeat}
        onChange={(backgroundFeat) => set({ backgroundFeat })}
        keys={bg.feat ? [bg.feat] : ORIGIN_FEAT_KEYS}
        fixedList={bg.list}
        spells={(f, level) => featSpells(d, f, level, book)}
        skills={skills(d.backgroundFeat)}
      />
      {human && (
        <>
          <h4>{tr(fromBook(book.species2024, d.species).name)}</h4>
          <FeatFields
            testId="chargen-species-feat"
            value={d.speciesFeat}
            onChange={(speciesFeat) => set({ speciesFeat })}
            keys={speciesFeats(d)}
            lists={speciesLists(d)}
            spells={(f, level) => featSpells(d, f, level, book)}
            skills={skills(d.speciesFeat)}
          />
        </>
      )}
    </div>
  );
}

/** Vorschau des fertigen Bogens oder übersetzte Fehlermeldung. */
export function preview2024(d: Draft2024, book: Rulebook): BuiltCharacter | string {
  try {
    return buildCharacter2024(toChoice2024(d, book), lang, book);
  } catch (err) {
    if (err instanceof ChargenError) return localizeError({ code: err.code }, lang);
    throw err;
  }
}
