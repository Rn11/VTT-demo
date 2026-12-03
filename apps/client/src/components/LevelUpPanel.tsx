import { useEffect, useState } from 'react';
import {
  DND_CLASSES,
  DND_CLASS_KEYS,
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
  type DndClassKey,
  type HpMode,
  type LevelUpChoice,
  firstSubLevel,
  ABILITY_SHORT,
  type LevelUpPlan,
} from '@vtt/shared';
import { send } from '../lib/socket';
import {
  AsiChoiceField,
  SubclassChoice,
  asiValue,
  defaultAsi,
  subValue,
  type AsiPick,
  type SubPick,
} from './LevelUpChoices';
import { lang, t } from '../i18n';

const FLASH_MS = 1600;
const className = (k: DndClassKey) => DND_CLASSES[k].name[lang === 'en' ? 1 : 0];

function tryPlan(c: Character, choice: LevelUpChoice): LevelUpPlan | string {
  try {
    return planLevelUp(c, choice, lang);
  } catch (err) {
    if (err instanceof LevelUpError) return localizeError({ code: err.code }, lang);
    throw err;
  }
}

/** Klassenauswahl: vorhandene Klassen zuerst, dann neue (Mehrfachklasse) bzw. alle SRD-Klassen. */
function ClassSelect({
  c,
  value,
  onChange,
}: {
  c: Character;
  value: DndClassKey | '';
  onChange: (v: DndClassKey | '') => void;
}) {
  const parts = parseClasses(String(c.values['class'] ?? ''));
  const own = parts.filter((p, i) => p.key && parts.findIndex((q) => q.key === p.key) === i);
  const others = DND_CLASS_KEYS.filter((k) => !own.some((p) => p.key === k));
  return (
    <label className="field">
      <span>{t('levelUpClass')}</span>
      <select
        aria-label={t('levelUpClass')}
        value={value}
        onChange={(e) => onChange(e.target.value as DndClassKey | '')}
      >
        {own.map((p) => (
          <option key={p.key} value={p.key!}>
            {p.label} {p.level} → {p.level + 1}
          </option>
        ))}
        {own.length === 0 && <option value="">{t('levelUpOwnClass')}</option>}
        <optgroup label={own.length ? t('levelUpMulticlass') : t('levelUpSrdClass')}>
          {others.map((k) => (
            <option key={k} value={k}>
              {className(k)}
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
      {plan.features.map((f, i) => (
        <li key={i} className="levelup-feature">
          ✦ {f}
        </li>
      ))}
    </ul>
  );
}

/**
 * Geführter Stufenaufstieg im Bogen (D&D 5e mit Klasse, Shadowdark nur Stufe + TP).
 * Vorschau rechnet lokal, Wurf und Speichern übernimmt der Server.
 */
export function LevelUpPanel({ c, editable }: { c: Character; editable: boolean }) {
  const [open, setOpen] = useState(false);
  const [flash, setFlash] = useState(false);
  const firstKey = parseClasses(String(c.values['class'] ?? '')).find((p) => p.key)?.key ?? '';
  const [cls, setCls] = useState<DndClassKey | ''>(firstKey);
  const [die, setDie] = useState<number | null>(null);
  const [hp, setHp] = useState<HpMode>('roll');
  const [fixed, setFixed] = useState(1);
  const [subPick, setSubPick] = useState<SubPick | null>(null);
  const [asiPick, setAsiPick] = useState<AsiPick>(() => defaultAsi(c));
  useEffect(() => {
    if (!flash) return;
    const id = window.setTimeout(() => setFlash(false), FLASH_MS);
    return () => window.clearTimeout(id);
  }, [flash]);

  if (!editable || !LEVEL_TEMPLATES.has(c.templateId)) return null;
  const ready = levelUpTo(c) !== null;
  // Erst ohne Wahl planen (Klasse, Unterklassenstufe), dann mit Unterklasse und ASI.
  const base = open ? tryPlan(c, { ...(cls ? { cls } : {}), ...(die ? { die } : {}) }) : null;
  const baseOk = typeof base === 'object' && base !== null ? base : null;
  // Standard: SRD-Unterklasse auf ihrer Stufe, sonst (verspätet) „Später“.
  const subMode: SubPick =
    subPick ??
    (baseOk?.cls && baseOk.classLevel === firstSubLevel(baseOk.cls)
      ? { mode: 'srd' }
      : { mode: 'later' });
  const sub = baseOk?.subPick ? subValue(subMode, baseOk.cls) : undefined;
  const asi = baseOk?.asiPick ? asiValue(asiPick) : undefined;
  const plan =
    baseOk && (sub || asi)
      ? tryPlan(c, {
          ...(cls ? { cls } : {}),
          ...(die ? { die } : {}),
          ...(sub ? { sub } : {}),
          ...(asi ? { asi } : {}),
        })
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
            setCls(firstKey);
            setSubPick(null);
            setAsiPick(defaultAsi(c));
          }
          setOpen(!open);
        }}
      >
        ⬆ {t('levelUp')}
      </button>
      {open && (
        <fieldset className="levelup-form" data-testid="levelup">
          <legend>{t('levelUp')}</legend>
          {dnd && <ClassSelect c={c} value={cls} onChange={setCls} />}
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
            <SubclassChoice cls={baseOk.cls} value={subMode} onChange={setSubPick} />
          )}
          {baseOk?.asiPick && <AsiChoiceField c={c} value={asiPick} onChange={setAsiPick} />}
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
          {typeof plan === 'string' ? (
            <p className="hint">{plan}</p>
          ) : (
            plan && <Preview plan={plan} hp={hp} fixed={fixed} />
          )}
          <div className="row">
            <button type="button" disabled={typeof plan === 'string'} onClick={confirm}>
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
