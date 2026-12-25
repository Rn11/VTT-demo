import { useEffect, useState } from 'react';
import {
  HIT_DICE,
  HP_FIXED_MAX,
  LEVEL_TEMPLATES,
  LevelUpError,
  averageRoll,
  hpGain,
  levelUpTo,
  localizeError,
  parseClasses,
  planLevelUp,
  signed,
  type Character,
  type ClassPart,
  type Edition,
  type HpMode,
  type Rulebook,
  type LevelUpChoice,
  castKey,
  fieldNumber,
  profBonus,
  rulesOf,
  ABILITY_SHORT,
  type LevelUpPlan,
  spellKeyOf,
  isSwappable,
  withPickedSkills,
  type SpellSwap,
} from '@vtt/shared';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { useBook } from '../lib/book';
import { editionOf } from '../lib/edition';
import {
  AsiChoiceField,
  SubclassChoice,
  asiValue,
  defaultPick,
  defaultSub,
  subStands,
  subValue,
  type AsiPick,
  type FeatContext,
  type SubPick,
} from './LevelUpChoices';
import { GainFields, gainOpen, gainSpells, gainValue, type GainDraft } from './LevelUpGains';
import { SpellChecks } from './chargen/StepsChoices';
import { toggle } from './chargen/draft';
import { sortSpells } from '../lib/spellPicker';
import { lang, t } from '../i18n';

const FLASH_MS = 1600;
/** Schlüssel eines Abschnitts im Regelbuch; null = unbekannte Klasse. */
const refOf = (p: ClassPart): string | null => p.own?.ref ?? p.key;

function tryPlan(
  c: Character,
  choice: LevelUpChoice,
  edition: Edition,
  book: Rulebook,
): LevelUpPlan | string {
  try {
    return planLevelUp(c, choice, lang, edition, book);
  } catch (err) {
    if (err instanceof LevelUpError) return localizeError({ code: err.code }, lang);
    throw err;
  }
}

/** Klassenauswahl: vorhandene Klassen zuerst, dann neue (Mehrfachklasse) bzw. alle Klassen des Regelbuchs. */
function ClassSelect({
  c,
  value,
  onChange,
}: {
  c: Character;
  value: string;
  onChange: (v: string) => void;
}) {
  const book = useBook();
  const parts = parseClasses(String(c.values['class'] ?? ''), book);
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

function Preview({ plan, hp, fixed }: { plan: LevelUpPlan; hp: HpMode; fixed: number }) {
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

const NO_SWAP: SpellSwap = { out: '', in: '' };

/** Bekannten Zauber tauschen (Barde, Hexenmeister, Waldläufer, Zauberer): alt → neu. */
function SpellSwapField({
  c,
  options,
  taken,
  value,
  onChange,
}: {
  c: Character;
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

/**
 * Geführter Stufenaufstieg im Bogen (D&D 5e mit Klasse, Shadowdark nur Stufe + TP).
 * Vorschau rechnet lokal, Wurf und Speichern übernimmt der Server.
 */
export function LevelUpPanel({ c, editable }: { c: Character; editable: boolean }) {
  const edition = useGame(editionOf);
  const book = useBook();
  const [open, setOpen] = useState(false);
  const [flash, setFlash] = useState(false);
  const parts = parseClasses(String(c.values['class'] ?? ''), book);
  const firstKey = parts.map(refOf).find(Boolean) ?? '';
  const [clsPick, setCls] = useState(firstKey);
  // Eine inzwischen gelöschte eigene Klasse zählt als nicht gewählt.
  const cls = Object.hasOwn(book.classes, clsPick) ? clsPick : firstKey;
  const [die, setDie] = useState<number | null>(null);
  const [hp, setHp] = useState<HpMode>('roll');
  const [fixed, setFixed] = useState(1);
  const [subPick, setSubPick] = useState<SubPick | null>(null);
  const [asiPick, setAsiPick] = useState<AsiPick | null>(null);
  const [picked, setSpells] = useState<string[]>([]);
  const [swapPick, setSwap] = useState<SpellSwap>(NO_SWAP);
  const [gainDraft, setGains] = useState<GainDraft>({});
  useEffect(() => {
    if (!flash) return;
    const id = window.setTimeout(() => setFlash(false), FLASH_MS);
    return () => window.clearTimeout(id);
  }, [flash]);

  if (!editable || !LEVEL_TEMPLATES.has(c.templateId)) return null;
  const reset = (key: string) => {
    setCls(key);
    setSubPick(null);
    setAsiPick(null);
    setSpells([]);
    setSwap(NO_SWAP);
    setGains({});
  };
  const ready = levelUpTo(c) !== null;
  const first = {
    ...(cls ? { cls } : {}),
    ...(die ? { die } : {}),
  };
  // Eine Ordnung (Thaumaturg, Magier) bringt einen Zaubertrick mehr: gehört schon zur ersten Planung.
  const { option } = gainDraft;
  const chosenBase = option ? { ...first, gains: { option } } : first;
  // Erst ohne Wahl planen (Klasse, Unterklassenstufe), dann mit Unterklasse und ASI.
  const base = open ? tryPlan(c, chosenBase, edition, book) : null;
  const baseOk = typeof base === 'object' && base !== null ? base : null;
  // Standard: SRD- bzw. erste eigene Unterklasse auf ihrer Stufe, sonst (verspätet) „Später“.
  const subMode: SubPick =
    (subPick && subStands(book, baseOk?.cls ?? null, subPick) ? subPick : null) ??
    (baseOk?.cls && baseOk.classLevel === baseOk.subLevel
      ? defaultSub(book, baseOk.cls)
      : { mode: 'later' });
  const sub = baseOk?.subPick ? subValue(edition, subMode, baseOk.cls) : undefined;
  const feats: FeatContext | null =
    baseOk && rulesOf(edition).featList
      ? {
          edition,
          boon: baseOk.boonPick,
          caster: Boolean(baseOk.cls?.cast) || parts.some((p) => castKey(p) !== null),
          prof: baseOk.prof?.to ?? fieldNumber(c.values['prof']) ?? profBonus(baseOk.to),
          values: { ...c.values, ...baseOk.values },
          taken: [...picked, ...(swapPick.in ? [swapPick.in] : [])],
        }
      : null;
  const asiMode = asiPick ?? defaultPick(c, feats, book);
  const asi = baseOk?.asiPick ? asiValue(asiMode) : undefined;
  const byFeat =
    asiMode.mode === 'list' ? [...(asiMode.pick.cantrips ?? []), asiMode.pick.spell ?? ''] : [];
  // Was die Klassenmerkmale anbieten, hängt an der Unterklasse (Barde des Wissens) und am Talent.
  const withSub = { ...chosenBase, ...(sub ? { sub } : {}) };
  const planned = [...(asi ? [{ ...withSub, asi }] : []), withSub]
    .map((choice) => (baseOk ? tryPlan(c, choice, edition, book) : null))
    .find((p) => typeof p === 'object' && p !== null);
  const offer =
    typeof planned === 'object' && planned
      ? withPickedSkills(planned.offer, gainDraft.skills)
      : null;
  const classSpells = [...picked, ...(swapPick.in ? [swapPick.in] : []), ...byFeat];
  const gains = offer ? gainValue(offer, gainDraft, classSpells) : undefined;
  // Angefangenes Talent nicht still verlieren.
  const featOpen = Boolean(baseOk?.asiPick) && asiMode.mode === 'list' && !asi;
  const gainsOpen = offer !== null && gainOpen(offer, gainDraft, gains);
  // Gewählte Zauber, die nicht mehr angeboten werden (Bogen geändert), fallen still heraus.
  // Zauber des Talents stehen für die Klasse nicht noch einmal zur Wahl.
  const spellOptions = (baseOk?.spellOptions ?? []).filter(
    (e) => ![...byFeat, ...gainSpells(gains)].includes(spellKeyOf(e)),
  );
  const spells = picked.filter((k) => spellOptions.some((e) => spellKeyOf(e) === k));
  const swap =
    baseOk?.swapPick && swapPick.out && swapPick.in && !spells.includes(swapPick.in)
      ? swapPick
      : undefined;
  const plan =
    baseOk && (sub || asi || spells.length || swap || gains)
      ? tryPlan(
          c,
          {
            ...(cls ? { cls } : {}),
            ...(die ? { die } : {}),
            ...(sub ? { sub } : {}),
            ...(asi ? { asi } : {}),
            ...(spells.length ? { spells } : {}),
            ...(swap ? { swap } : {}),
            ...(gains ? { gains } : {}),
          },
          edition,
          book,
        )
      : base;
  const dnd = c.templateId === 'dnd5e';
  const pickDie = !dnd || (cls === '' && typeof plan === 'object' && plan?.cls === null);

  const confirm = () => {
    send({
      type: 'character.levelUp',
      id: c.id,
      ...(dnd && cls ? { cls } : {}),
      ...(pickDie && die ? { die } : {}),
      hp,
      ...(hp === 'fixed' ? { hpFixed: fixed } : {}),
      ...(sub ? { sub } : {}),
      ...(asi ? { asi } : {}),
      ...(spells.length ? { spells } : {}),
      ...(swap ? { swap } : {}),
      ...(gains ? { gains } : {}),
      lang,
    });
    setOpen(false);
    setFlash(true);
  };

  return (
    <div className={`levelup${flash ? ' levelup-flash' : ''}`}>
      <button
        type="button"
        className={`secondary small${ready ? ' levelup-ready' : ''}`}
        aria-expanded={open}
        title={ready ? t('levelUpReady') : undefined}
        onClick={() => {
          if (!open) {
            reset(firstKey);
          }
          setOpen(!open);
        }}
      >
        ⬆ {t('levelUp')}
      </button>
      {open && (
        <fieldset className="levelup-form" data-testid="levelup">
          <legend>{t('levelUp')}</legend>
          {dnd && <ClassSelect c={c} value={cls} onChange={reset} />}
          {pickDie && (
            <label className="field">
              <span>{t('levelUpDie')}</span>
              <select
                value={typeof plan === 'object' && plan ? plan.die : (die ?? 8)}
                onChange={(e) => setDie(Number(e.target.value))}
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
          {baseOk?.subPick && baseOk.cls && (
            <SubclassChoice
              edition={edition}
              cls={baseOk.cls}
              value={subMode}
              onChange={setSubPick}
            />
          )}
          {baseOk?.asiPick && (
            <AsiChoiceField c={c} feats={feats} value={asiMode} onChange={setAsiPick} />
          )}
          {offer && (
            <GainFields offer={offer} value={gainDraft} onChange={setGains} taken={classSpells} />
          )}
          {baseOk?.spellPick && (
            <SpellPicksField
              // Vorbereitbare Zahl aus dem Plan mit ASI (Attribut kann steigen).
              picks={{
                ...baseOk.spellPick,
                prepared:
                  typeof plan === 'object' && plan?.spellPick
                    ? plan.spellPick.prepared
                    : baseOk.spellPick.prepared,
              }}
              options={spellOptions}
              value={spells}
              onChange={setSpells}
            />
          )}
          {baseOk?.swapPick && (
            <SpellSwapField
              c={c}
              options={spellOptions}
              taken={spells}
              value={swapPick}
              onChange={setSwap}
            />
          )}
          <div className="levelup-hp" role="radiogroup" aria-label={t('levelUpHp')}>
            {(['roll', 'average', 'fixed'] as const).map((m) => (
              <label key={m} className="check">
                <input
                  type="radio"
                  name={`levelup-hp-${c.id}`}
                  checked={hp === m}
                  onChange={() => setHp(m)}
                />
                {t(
                  m === 'roll'
                    ? 'levelUpRoll'
                    : m === 'average'
                      ? 'levelUpAverage'
                      : 'levelUpFixed',
                )}
              </label>
            ))}
            {hp === 'fixed' && (
              <input
                type="number"
                className="num"
                aria-label={t('levelUpFixed')}
                min={0}
                max={HP_FIXED_MAX}
                value={fixed}
                onChange={(e) =>
                  setFixed(
                    Math.min(HP_FIXED_MAX, Math.max(0, Math.trunc(Number(e.target.value)) || 0)),
                  )
                }
              />
            )}
          </div>
          {featOpen && <p className="hint">{t('levelUpFeatOpen')}</p>}
          {gainsOpen && <p className="hint">{t('levelUpGainOpen')}</p>}
          {typeof plan === 'string' ? (
            <p className="hint">{plan}</p>
          ) : (
            plan && <Preview plan={plan} hp={hp} fixed={fixed} />
          )}
          <div className="row">
            <button
              type="button"
              disabled={typeof plan === 'string' || featOpen || gainsOpen}
              onClick={confirm}
            >
              {t('levelUpConfirm')}
            </button>
            <button type="button" className="secondary" onClick={() => setOpen(false)}>
              {t('cancel')}
            </button>
          </div>
        </fieldset>
      )}
    </div>
  );
}
