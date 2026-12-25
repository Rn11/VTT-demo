import {
  ASI_ABILITIES,
  BUILD_DICE,
  BUILD_ITEMS_MAX,
  BUILD_LEVEL_MAX,
  BUILD_LIST_MAX,
  BUILD_NAME_MAX,
  CLASS_NAME_MAX,
  DAMAGE_TYPES,
  DND_CLASSES,
  DND_CLASS_KEYS,
  FEATS,
  INITIATE_LISTS,
  ORIGIN_FEAT_KEYS,
  OWN_CLASS_PREFIX,
  SKILL_KEYS,
  buildCopy,
  buildSources,
  ownClassOf,
  type AsiAbility,
  type Build,
  type BuildOf,
  type DamageType,
  type DndClassKey,
  type InitiateList,
  type OriginFeatKey,
  type Rulebook,
  type SkillKey,
} from '@vtt/shared';
import { useState, type ReactNode } from 'react';
import { useBook } from '../lib/book';
import { abilityName, className, parentName, skillName } from '../lib/buildFacts';
import { editionOf } from '../lib/edition';
import { useGame } from '../lib/store';
import { diceExpr, lang, t } from '../i18n';
import { BuildFeatures } from './BuildFeatures';
import { damageTypeName } from './DamageType';
import { ListInput } from './ListInput';
import { NumField } from './NumField';

interface FieldsProps<B extends Build> {
  b: B;
  set: (p: Partial<B>) => void;
}

/** Klassen mit Zauberliste. */
const DND_CASTERS = DND_CLASS_KEYS.filter((k) => DND_CLASSES[k].caster !== 'none');

const SKILL_COUNT_MAX = 4;
const FREE_MAX = 2;
const BONUS_MAX = 4;
const FREE_BONUS_MAX = 3;
const SPEED_MAX = 100;
const SIGHT_MAX = 200;
const HP_MAX = 5;
const GOLD_MAX = 9999;
const QTY_MAX = 999;

function Select<K extends string>({
  label,
  value,
  options,
  name,
  onChange,
}: {
  label: string;
  value: K;
  options: readonly K[];
  name: (k: K) => string;
  onChange: (k: K) => void;
}) {
  return (
    <label>
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value as K)}>
        {options.map((k) => (
          <option key={k} value={k}>
            {name(k)}
          </option>
        ))}
      </select>
    </label>
  );
}

function Num({
  label,
  value,
  max,
  decimal,
  onChange,
}: {
  label: string;
  value: number;
  max: number;
  decimal?: boolean;
  onChange: (n: number) => void;
}) {
  return (
    <label>
      {label}
      <NumField
        className="num"
        value={value}
        min={0}
        max={max}
        decimal={decimal}
        onCommit={(n) => onChange(n ?? 0)}
      />
    </label>
  );
}

function Text({
  label,
  value,
  max = BUILD_LIST_MAX,
  onChange,
}: {
  label: string;
  value: string;
  max?: number;
  onChange: (s: string) => void;
}) {
  return (
    <label className="grow">
      {label}
      <input value={value} maxLength={max} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

function Checks<K extends string>({
  legend,
  keys,
  name,
  value,
  max = Infinity,
  onChange,
  children,
}: {
  legend: string;
  keys: readonly K[];
  name: (k: K) => string;
  value: readonly K[];
  /** So viele höchstens, dann sind die übrigen gesperrt. */
  max?: number;
  onChange: (v: K[]) => void;
  children?: ReactNode;
}) {
  const flip = (k: K) =>
    onChange(keys.filter((x) => (x === k ? !value.includes(x) : value.includes(x))));
  return (
    <fieldset className="chargen-checks">
      <legend>{legend}</legend>
      {children}
      {keys.map((k) => (
        <label key={k} className="check">
          <input
            type="checkbox"
            checked={value.includes(k)}
            disabled={value.length >= max && !value.includes(k)}
            onChange={() => flip(k)}
          />
          {name(k)}
        </label>
      ))}
    </fieldset>
  );
}

function Check({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="check">
      <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

const SkillChecks = (p: {
  legend: string;
  value: readonly SkillKey[];
  max?: number;
  onChange: (v: SkillKey[]) => void;
}) => <Checks {...p} keys={SKILL_KEYS} name={skillName} />;

/** „3, 7, 10“ → gültige Stufen, aufsteigend. */
const toLevels = (parts: readonly string[]): number[] =>
  [...new Set(parts.map(Number))]
    .filter((n) => Number.isInteger(n) && n >= 1 && n <= BUILD_LEVEL_MAX)
    .sort((a, b) => a - b);

function Levels({
  label,
  value,
  onChange,
}: {
  label: string;
  value: readonly number[];
  onChange: (v: number[]) => void;
}) {
  return (
    <label className="grow">
      {label}
      <ListInput
        value={value}
        title={t('buildLevelsHint')}
        onCommit={(parts) => onChange(toLevels(parts))}
      />
    </label>
  );
}

function CastFields({ b, set }: FieldsProps<BuildOf<'class'>>) {
  const { cast } = b;
  const like = (k: DndClassKey | '') =>
    set({ cast: k ? { list: k, ability: 'int', ...cast, like: k } : null });
  return (
    <div className="row wrap">
      <Select<DndClassKey | ''>
        label={t('buildCast')}
        value={cast?.like ?? ''}
        options={['', ...DND_CASTERS]}
        name={(k) => (k ? className(k) : t('buildNoCast'))}
        onChange={like}
      />
      {cast && (
        <>
          <Select
            label={t('buildCastList')}
            value={cast.list}
            options={DND_CASTERS}
            name={className}
            onChange={(list) => set({ cast: { ...cast, list } })}
          />
          <Select
            label={t('buildCastAbility')}
            value={cast.ability}
            options={ASI_ABILITIES}
            name={abilityName}
            onChange={(ability) => set({ cast: { ...cast, ability } })}
          />
        </>
      )}
    </div>
  );
}

function ClassFields({ b, set }: FieldsProps<BuildOf<'class'>>) {
  const [first, second] = b.saves;
  const setSave = (i: 0 | 1, k: AsiAbility) => {
    const other = i === 0 ? second : first;
    // Zweimal dasselbe geht nicht: Dann tauschen die beiden.
    const rest = other === k ? b.saves[i] : other;
    set({ saves: i === 0 ? [k, rest] : [rest, k] });
  };
  return (
    <>
      <div className="row wrap">
        <Select
          label={t('compHitDice')}
          value={String(b.die)}
          options={BUILD_DICE.map(String)}
          name={(d) => diceExpr(`d${d}`)}
          onChange={(d) => set({ die: BUILD_DICE.find((x) => String(x) === d) ?? b.die })}
        />
        {([0, 1] as const).map((i) => (
          <Select
            key={i}
            label={t('buildSave', { n: i + 1 })}
            value={b.saves[i]}
            options={ASI_ABILITIES}
            name={abilityName}
            onChange={(k) => setSave(i, k)}
          />
        ))}
        <Select
          label={t('buildGear')}
          value={b.gear}
          options={DND_CLASS_KEYS}
          name={className}
          onChange={(gear) => set({ gear })}
        />
      </div>
      <Text label={t('buildProfs')} value={b.profs} onChange={(profs) => set({ profs })} />
      <Checks
        legend={t('buildSkills')}
        keys={b.skills ? SKILL_KEYS : []}
        name={skillName}
        value={b.skills ?? []}
        onChange={(skills) => set({ skills })}
      >
        <Check
          label={t('buildAnySkill')}
          value={b.skills === null}
          onChange={(any) => set({ skills: any ? null : [...SKILL_KEYS] })}
        />
      </Checks>
      <div className="row wrap">
        <Num
          label={t('buildSkillCount')}
          value={b.skillCount}
          max={SKILL_COUNT_MAX}
          onChange={(skillCount) => set({ skillCount })}
        />
        <Num
          label={t('buildExpertise')}
          value={b.expertise}
          max={FREE_MAX}
          onChange={(expertise) => set({ expertise })}
        />
      </div>
      <CastFields b={b} set={set} />
      <div className="row wrap">
        <Text
          label={t('buildSubName')}
          value={b.subName}
          max={CLASS_NAME_MAX}
          onChange={(subName) => set({ subName })}
        />
        <Levels
          label={t('buildSubLevels')}
          value={b.subLevels}
          onChange={(subLevels) => set({ subLevels })}
        />
        <Levels label={t('buildAsiLevels')} value={b.asi} onChange={(asi) => set({ asi })} />
      </div>
    </>
  );
}

function SubclassFields({ b, set }: FieldsProps<BuildOf<'subclass'>>) {
  const { classes } = useBook();
  const own = Object.values(classes)
    .filter((c) => !c.srd)
    .map((c) => `${OWN_CLASS_PREFIX}${c.name[0]}`);
  return (
    <div className="row wrap">
      <Select<string>
        label={t('buildForClass')}
        value={b.cls}
        // Auch eine inzwischen gelöschte oder umbenannte Klasse bleibt sichtbar.
        options={[...new Set([...DND_CLASS_KEYS, ...own, b.cls])]}
        name={parentName}
        onChange={(cls) => set({ cls })}
      />
    </div>
  );
}

function SpeciesFields({ b, set }: FieldsProps<BuildOf<'species'>>) {
  return (
    <>
      <div className="row wrap">
        <Num
          label={t('compSpeedM')}
          value={b.speed}
          max={SPEED_MAX}
          decimal
          onChange={(speed) => set({ speed })}
        />
        <Num
          label={t('buildDarkvision')}
          value={b.darkvision}
          max={SIGHT_MAX}
          decimal
          onChange={(darkvision) => set({ darkvision })}
        />
        <Select<DamageType | ''>
          label={t('buildResist')}
          value={b.resist ?? ''}
          options={['', ...DAMAGE_TYPES]}
          name={(k) => (k ? damageTypeName(k) : t('buildNoResist'))}
          onChange={(k) => set({ resist: k || null })}
        />
        <Num
          label={t('buildHpPerLevel')}
          value={b.hpPerLevel}
          max={HP_MAX}
          onChange={(hpPerLevel) => set({ hpPerLevel })}
        />
      </div>
      <fieldset>
        <legend>{t('buildBonus')}</legend>
        <div className="row wrap">
          {ASI_ABILITIES.map((k) => (
            <Num
              key={k}
              label={abilityName(k)}
              value={b.bonus[k]}
              max={BONUS_MAX}
              onChange={(n) => set({ bonus: { ...b.bonus, [k]: n } })}
            />
          ))}
          <Num
            label={t('buildFreeBonus')}
            value={b.freeBonus}
            max={FREE_BONUS_MAX}
            onChange={(freeBonus) => set({ freeBonus })}
          />
        </div>
      </fieldset>
      <SkillChecks
        legend={t('buildFixedSkills')}
        value={b.skills}
        max={SKILL_COUNT_MAX}
        onChange={(skills) => set({ skills })}
      />
      <div className="row wrap">
        <Num
          label={t('buildFreeSkills')}
          value={b.freeSkills}
          max={FREE_MAX}
          onChange={(freeSkills) => set({ freeSkills })}
        />
        <Text
          label={t('compLanguages')}
          value={b.languages}
          onChange={(languages) => set({ languages })}
        />
      </div>
      <Check
        label={t('buildOriginFeat')}
        value={b.originFeat}
        onChange={(originFeat) => set({ originFeat })}
      />
    </>
  );
}

type Items = BuildOf<'background'>['items'];
const itemsToText = (items: Items) =>
  items.map((i) => (i.qty > 1 ? `${i.qty} ${i.name}` : i.name)).join('\n');
/** Je Zeile ein Gegenstand, davor wahlweise die Anzahl („2 Fackel“, „2× Fackel“). */
const textToItems = (text: string): Items =>
  text
    .split('\n')
    .map((line) => /^\s*(?:(\d{1,3})\s*[x×]?\s+)?(.*?)\s*$/.exec(line))
    .flatMap((m) =>
      m?.[2]
        ? [
            {
              name: m[2].slice(0, BUILD_NAME_MAX),
              qty: Math.min(QTY_MAX, Math.max(1, Number(m[1] ?? 1))),
            },
          ]
        : [],
    )
    .slice(0, BUILD_ITEMS_MAX);

function ItemsField({ b, set }: FieldsProps<BuildOf<'background'>>) {
  const [text, setText] = useState(itemsToText(b.items));
  return (
    <label>
      {t('buildItems')}
      <textarea
        rows={3}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          set({ items: textToItems(e.target.value) });
        }}
      />
      {b.items.length >= BUILD_ITEMS_MAX && (
        <span className="hint small">{t('buildItemsMax', { n: BUILD_ITEMS_MAX })}</span>
      )}
    </label>
  );
}

function BackgroundFields({ b, set }: FieldsProps<BuildOf<'background'>>) {
  return (
    <>
      <SkillChecks
        legend={t('buildFixedSkills')}
        value={b.skills}
        max={SKILL_COUNT_MAX}
        onChange={(skills) => set({ skills })}
      />
      <div className="row wrap">
        <Num
          label={t('buildFreeSkills')}
          value={b.freeSkills}
          max={FREE_MAX}
          onChange={(freeSkills) => set({ freeSkills })}
        />
        <Text label={t('buildTool')} value={b.tool} onChange={(tool) => set({ tool })} />
        <Text
          label={t('compLanguages')}
          value={b.languages}
          onChange={(languages) => set({ languages })}
        />
        <Num
          label={t('buildGold')}
          value={b.gold}
          max={GOLD_MAX}
          onChange={(gold) => set({ gold })}
        />
      </div>
      <ItemsField b={b} set={set} />
      <Checks
        legend={t('buildAbilities')}
        keys={ASI_ABILITIES}
        name={abilityName}
        value={b.abilities}
        onChange={(abilities) => set({ abilities })}
      />
      <div className="row wrap">
        <Select<OriginFeatKey | ''>
          label={t('buildFeat')}
          value={b.feat ?? ''}
          options={['', ...ORIGIN_FEAT_KEYS]}
          name={(k) => (k ? FEATS[k].name[lang === 'en' ? 1 : 0] : t('buildFree'))}
          onChange={(k) => set({ feat: k || null, list: null })}
        />
        {b.feat === 'magicInitiate' && (
          <Select<InitiateList | ''>
            label={t('buildFeatList')}
            value={b.list ?? ''}
            options={['', ...INITIATE_LISTS]}
            name={(k) => (k ? className(k) : t('buildFree'))}
            onChange={(k) => set({ list: k || null })}
          />
        )}
      </div>
    </>
  );
}

/** Vorlage aus dem SRD (Regelstand des Abenteuers); ersetzt alle Angaben. */
function CopySelect({ build, set }: { build: Build; set: (b: Build) => void }) {
  const edition = useGame(editionOf);
  const [key, setKey] = useState('');
  const pick = (next: string) => {
    const copy = next ? buildCopy(build.type, next, edition, lang) : null;
    if (!copy || (build.features.length > 0 && !window.confirm(t('buildCopyAsk')))) return;
    setKey(next);
    set(copy);
  };
  return (
    <label>
      {t('buildCopyOf')}
      <select value={key} onChange={(e) => pick(e.target.value)}>
        <option value="">{t('buildCopyNone')}</option>
        {buildSources(build.type, edition, lang).map((s) => (
          <option key={s.key} value={s.key}>
            {s.name}
          </option>
        ))}
      </select>
    </label>
  );
}

function KindFields({ b, set }: { b: Build; set: (b: Build) => void }) {
  switch (b.type) {
    case 'class':
      return <ClassFields b={b} set={(p) => set({ ...b, ...p })} />;
    case 'subclass':
      return <SubclassFields b={b} set={(p) => set({ ...b, ...p })} />;
    case 'species':
      return <SpeciesFields b={b} set={(p) => set({ ...b, ...p })} />;
    case 'background':
      return <BackgroundFields b={b} set={(p) => set({ ...b, ...p })} />;
  }
}

/** SRD-Klasse, deren Merkmale bei gleichem Namen gemeint sind; Völker und Hintergründe haben keine. */
function likeOf(b: Build, book: Rulebook): DndClassKey | null | undefined {
  if (b.type === 'class') return b.gear;
  if (b.type !== 'subclass') return undefined;
  const parent = b.cls.startsWith(OWN_CLASS_PREFIX)
    ? ownClassOf(book, b.cls.slice(OWN_CLASS_PREFIX.length))
    : book.classes[b.cls];
  return parent?.like ?? null;
}

/** Editor für eigene Klassen, Unterklassen, Völker und Hintergründe (D&D 5e). */
export function BuildFields({
  build,
  isNew,
  set,
}: {
  build: Build;
  isNew: boolean;
  set: (b: Build) => void;
}) {
  // Eine Kopie ersetzt alles: Felder mit eigenem Text fangen dann neu an.
  const [copies, setCopies] = useState(0);
  const book = useBook();
  return (
    <div className="stack" data-testid="build-fields">
      {isNew && (
        <CopySelect
          build={build}
          set={(b) => {
            setCopies(copies + 1);
            set(b);
          }}
        />
      )}
      {!isNew && <p className="muted small">{t('buildNameHint')}</p>}
      <div className="stack" key={copies}>
        <KindFields b={build} set={set} />
        <BuildFeatures
          features={build.features}
          like={likeOf(build, book)}
          onChange={(features) => set({ ...build, features })}
        />
      </div>
    </div>
  );
}
