import {
  ABILITY_SHORT,
  HIT_DICE,
  averageRoll,
  hpGain,
  isSwappable,
  signed,
  spellKeyOf,
  type HpMode,
  type LevelUpPlan,
  type SpellSwap,
} from '@vtt/shared';
import { useGame } from '../lib/store';
import { useBook } from '../lib/book';
import { editionOf } from '../lib/edition';
import { sortSpells } from '../lib/spellPicker';
import { lang, t } from '../i18n';
import { AsiChoiceField, SubclassChoice } from './LevelUpChoices';
import { GainFields } from './LevelUpGains';
import { SpellChecks } from './chargen/StepsChoices';
import { toggle } from './chargen/draft';
import {
  EMPTY_LEVEL,
  NO_SWAP,
  classParts,
  refOf,
  type LevelDraft,
  type LevelSheet,
  type LevelView,
} from './levelDraft';

/** Klassenauswahl: vorhandene Klassen zuerst, dann neue (Mehrfachklasse) bzw. alle Klassen des Regelbuchs. */
function ClassSelect({
  c,
  value,
  onChange,
}: {
  c: LevelSheet;
  value: string;
  onChange: (v: string) => void;
}) {
  const book = useBook();
  const parts = classParts(c, book);
  const own = parts.filter(
    (p, i) => refOf(p) && parts.findIndex((q) => refOf(q) === refOf(p)) === i,
  );
  const others = Object.values(book.classes).filter((k) => !own.some((p) => refOf(p) === k.ref));
  return (
    <label className="field">
      <span>{t('levelUpClass')}</span>
      <select
        aria-label={t('levelUpClass')}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {own.map((p) => (
          <option key={refOf(p)} value={refOf(p)!}>
            {p.label} {p.level} → {p.level + 1}
          </option>
        ))}
        {own.length === 0 && <option value="">{t('levelUpOwnClass')}</option>}
        <optgroup label={own.length ? t('levelUpMulticlass') : t('levelUpSrdClass')}>
          {others.map((k) => (
            <option key={k.ref} value={k.ref}>
              {k.name[lang === 'en' ? 1 : 0]}
            </option>
          ))}
        </optgroup>
      </select>
    </label>
  );
}

export function LevelPreview({
  plan,
  hp,
  fixed,
}: {
  plan: LevelUpPlan;
  hp: HpMode;
  fixed: number;
}) {
  const avg = hpGain(averageRoll(plan.die), plan.conMod);
  const w = lang === 'en' ? 'd' : 'W';
  const con = plan.conMod ? ` ${signed(plan.conMod)}` : '';
  const hpText =
    (hp === 'fixed' ? `+${fixed}` : hp === 'average' ? `+${avg}` : `${w}${plan.die}${con}`) +
    (plan.hpBonus ? ` +${plan.hpBonus}` : '');
  return (
    <ul className="levelup-preview" data-testid="levelup-preview">
      <li>
        <strong>{t('levelUpLevel')}</strong> {plan.from} → {plan.to}
      </li>
      <li>
        <strong>{t('levelUpHp')}</strong> {hpText}
      </li>
      {plan.abilities.map((a) => (
        <li key={a.key}>
          <strong>{ABILITY_SHORT[a.key][lang === 'en' ? 1 : 0]}</strong> {a.from} → {a.to}
        </li>
      ))}
      {plan.hpRetro !== 0 && (
        <li>
          <strong>{t('levelUpHpRetro')}</strong> {signed(plan.hpRetro)}
        </li>
      )}
      {plan.prof && (
        <li>
          <strong>{t('levelUpProf')}</strong> {signed(plan.prof.from)} → {signed(plan.prof.to)}
        </li>
      )}
      {plan.slots.map((s) => (
        <li key={s.level}>
          <strong>{t('slotLevel', { level: s.level })}</strong> {s.from} → {s.to}
        </li>
      ))}
      {plan.items.map((it) => (
        <li key={it.name} className="levelup-feature">
          ✧ {it.name === plan.swapIn ? `${plan.swapOut} → ` : ''}
          {it.name === plan.discoverySwap?.in ? `${plan.discoverySwap.out} → ` : ''}
          {it.name}
          {it.alwaysPrepared && <span className="muted"> · {t('prepareAlways')}</span>}
        </li>
      ))}
      {plan.alwaysMark.map((n) => (
        <li key={`always-${n}`} className="levelup-feature">
          ✧ {n} <span className="muted">· {t('prepareAlways')}</span>
        </li>
      ))}
      {plan.features.map((f, i) => (
        <li key={i} className="levelup-feature">
          ✦ {f}
        </li>
      ))}
    </ul>
  );
}

/** Neue Zaubertricks und Zauber der Klassenstufe; vorbereitende Klassen sehen die Anzahl. */
function SpellPicksField({
  picks,
  options,
  value,
  onChange,
}: {
  picks: NonNullable<LevelUpPlan['spellPick']>;
  options: LevelUpPlan['spellOptions'];
  value: string[];
  onChange: (v: string[]) => void;
}) {
  const cantrips = options.filter((e) => e.level === 0);
  const leveled = options.filter((e) => (e.level ?? 0) > 0);
  const picked = (list: typeof options) =>
    value.filter((k) => list.some((e) => spellKeyOf(e) === k));
  const pc = picked(cantrips);
  const ps = picked(leveled);
  return (
    <div className="levelup-choice" data-testid="levelup-spells">
      {picks.cantrips > 0 && cantrips.length > 0 && (
        <SpellChecks
          testId="levelup-cantrips"
          legend={t('levelUpCantrips', { n: picks.cantrips, picked: pc.length })}
          options={cantrips}
          picked={pc}
          max={picks.cantrips}
          onToggle={(k) => onChange([...toggle(pc, k, picks.cantrips), ...ps])}
        />
      )}
      {picks.spells > 0 && leveled.length > 0 && (
        <SpellChecks
          testId="levelup-new-spells"
          grade
          legend={t('levelUpSpells', { n: picks.spells, picked: ps.length, max: picks.maxLevel })}
          options={leveled}
          picked={ps}
          max={picks.spells}
          onToggle={(k) => onChange([...pc, ...toggle(ps, k, picks.spells)])}
        />
      )}
      {picks.prepared !== null && (
        <p className="muted small">{t('levelUpPrepared', { n: picks.prepared })}</p>
      )}
    </div>
  );
}

/** Bekannten Zauber tauschen (Barde, Hexenmeister, Waldläufer, Zauberer): alt → neu. */
function SpellSwapField({
  c,
  options,
  taken,
  value,
  onChange,
}: {
  c: LevelSheet;
  options: LevelUpPlan['spellOptions'];
  taken: readonly string[];
  value: SpellSwap;
  onChange: (v: SpellSwap) => void;
}) {
  const known = [...new Set(c.items.filter(isSwappable).map((it) => it.name))];
  const fresh = sortSpells(options, lang).filter(
    (e) => (e.level ?? 0) > 0 && !taken.includes(spellKeyOf(e)),
  );
  const name = (e: (typeof options)[number]) => (lang === 'en' ? e.nameEn || e.name : e.name);
  return (
    <div className="levelup-choice" data-testid="levelup-swap">
      <span className="muted small">{t('levelUpSwap')}</span>
      <div className="row">
        <select
          aria-label={t('levelUpSwapOut')}
          value={value.out}
          onChange={(e) => onChange(e.target.value ? { ...value, out: e.target.value } : NO_SWAP)}
        >
          <option value="">{t('levelUpSwapNone')}</option>
          {known.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
        →
        <select
          aria-label={t('levelUpSwapIn')}
          value={value.in}
          disabled={!value.out}
          onChange={(e) => onChange({ ...value, in: e.target.value })}
        >
          <option value="">{t('levelUpSwapNone')}</option>
          {fresh.map((e) => (
            <option key={e.id} value={spellKeyOf(e)}>
              {name(e)} · {t('slotLevel', { level: e.level ?? 1 })}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

/** Alle Entscheidungen einer Stufe (ohne TP): Klasse, Unterklasse, Attribute, Merkmale, Zauber. */
export function LevelFields({
  c,
  view,
  draft,
  onChange,
}: {
  c: LevelSheet;
  view: LevelView;
  draft: LevelDraft;
  onChange: (d: LevelDraft) => void;
}) {
  const edition = useGame(editionOf);
  const { base, plan } = view;
  const set = (patch: Partial<LevelDraft>) => onChange({ ...draft, ...patch });
  const dnd = c.templateId === 'dnd5e';
  const pickDie = !dnd || (view.cls === '' && typeof plan === 'object' && plan.cls === null);
  return (
    <>
      {dnd && (
        <ClassSelect
          c={c}
          value={view.cls}
          onChange={(cls) => onChange({ ...EMPTY_LEVEL, die: draft.die, cls })}
        />
      )}
      {pickDie && (
        <label className="field">
          <span>{t('levelUpDie')}</span>
          <select
            value={typeof plan === 'object' ? plan.die : (draft.die ?? 8)}
            onChange={(e) => set({ die: Number(e.target.value) })}
          >
            {HIT_DICE.map((d) => (
              <option key={d} value={d}>
                {lang === 'en' ? 'd' : 'W'}
                {d}
              </option>
            ))}
          </select>
        </label>
      )}
      {base?.subPick && base.cls && (
        <SubclassChoice
          edition={edition}
          cls={base.cls}
          value={view.subMode}
          onChange={(sub) => set({ sub })}
        />
      )}
      {base?.asiPick && (
        <AsiChoiceField
          c={c}
          feats={view.feats}
          value={view.asiMode}
          onChange={(asi) => set({ asi })}
        />
      )}
      {view.offer && (
        <GainFields
          offer={view.offer}
          value={draft.gains}
          onChange={(gains) => set({ gains })}
          taken={view.classSpells}
        />
      )}
      {base?.spellPick && (
        <SpellPicksField
          // Vorbereitbare Zahl aus dem Plan mit ASI (Attribut kann steigen).
          picks={{
            ...base.spellPick,
            prepared:
              typeof plan === 'object' && plan.spellPick
                ? plan.spellPick.prepared
                : base.spellPick.prepared,
          }}
          options={view.spellOptions}
          value={view.spells}
          onChange={(spells) => set({ spells })}
        />
      )}
      {base?.swapPick && (
        <SpellSwapField
          c={c}
          options={view.spellOptions}
          taken={view.spells}
          value={draft.swap}
          onChange={(swap) => set({ swap })}
        />
      )}
    </>
  );
}

/** Warum die Stufe noch nicht fertig ist. */
export function LevelHints({ view }: { view: LevelView }) {
  return (
    <>
      {view.featOpen && <p className="hint">{t('levelUpFeatOpen')}</p>}
      {view.gainsOpen && <p className="hint">{t('levelUpGainOpen')}</p>}
      {typeof view.plan === 'string' && <p className="hint">{view.plan}</p>}
    </>
  );
}
