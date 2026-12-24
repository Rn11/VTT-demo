import { useId, useState, type FormEvent } from 'react';
import {
  DAMAGE_TYPE_TEMPLATE,
  EFFECT_ICONS,
  EFFECT_NAME_MAX,
  EFFECT_ROUNDS_MAX,
  effectBonusSchema,
  effectDiceSchema,
  effectFields,
  percentSystem,
  type DamageType,
  type EffectField,
  type EffectMods,
  type EffectTemplate,
  type Token,
  type TokenEffect,
} from '@vtt/shared';
import {
  DURATION_UNITS,
  durationLeft,
  effectSummary,
  fromRounds,
  toRounds,
  type DurationUnit,
} from '../lib/effects';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { diceExpr, t, type TextKey } from '../i18n';
import { DamageTypeSelect } from './DamageType';
import { Icon } from './Icon';

const BONUS_FIELDS = ['attack', 'damage', 'save', 'check'] as const;
const MODE_FIELDS = ['attackMode', 'saveMode', 'checkMode'] as const;
type Bonus = (typeof BONUS_FIELDS)[number];
type ModeField = (typeof MODE_FIELDS)[number];
type Mode = NonNullable<EffectMods['attackMode']>;

/** Eingaben als Text: ungültige Zwischenstände bleiben beim Tippen stehen. */
interface Draft {
  bonus: Record<Bonus, string>;
  modes: Partial<Record<ModeField, Mode>>;
  ac: string;
  speed: string;
  turnKind: 'damage' | 'heal';
  turnRoll: string;
  damageType: DamageType | undefined;
}

const draftOf = (mods: EffectMods): Draft => ({
  bonus: {
    attack: diceExpr(mods.attack ?? ''),
    damage: diceExpr(mods.damage ?? ''),
    save: diceExpr(mods.save ?? ''),
    check: diceExpr(mods.check ?? ''),
  },
  modes: { attackMode: mods.attackMode, saveMode: mods.saveMode, checkMode: mods.checkMode },
  ac: mods.ac ? String(mods.ac) : '',
  speed: mods.speed ? String(mods.speed) : '',
  turnKind: mods.turn?.kind ?? 'damage',
  turnRoll: diceExpr(mods.turn?.roll ?? ''),
  damageType: mods.turn?.damageType,
});

const AC_LIMIT = 20;
const SPEED_LIMIT = 60;

/** Zahl aus dem Feld; undefined = leer, null = ungültig. */
function numberIn(text: string, limit: number, whole: boolean): number | null | undefined {
  if (!text.trim()) return undefined;
  const n = Number(text.replace(',', '.').replace('−', '-'));
  if (!Number.isFinite(n) || Math.abs(n) > limit || (whole && !Number.isInteger(n))) return null;
  return n || undefined;
}

/** Folgen aus dem Entwurf (nur Felder, die das System kennt) und welche Eingaben ungültig sind. */
function readDraft(
  d: Draft,
  fields: readonly EffectField[],
): { mods: EffectMods; wrong: ReadonlySet<string> } {
  const wrong = new Set<string>();
  const known = (f: EffectField) => fields.includes(f);
  const bonuses = BONUS_FIELDS.filter((f) => known(f) && d.bonus[f].trim()).flatMap((f) => {
    const r = effectBonusSchema.safeParse(d.bonus[f]);
    if (r.success) return [[f, r.data] as const];
    wrong.add(f);
    return [];
  });
  const modes = MODE_FIELDS.flatMap((f) => (known(f) && d.modes[f] ? [[f, d.modes[f]]] : []));
  const ac = known('ac') ? numberIn(d.ac, AC_LIMIT, true) : undefined;
  const speed = known('speed') ? numberIn(d.speed, SPEED_LIMIT, false) : undefined;
  if (ac === null) wrong.add('ac');
  if (speed === null) wrong.add('speed');
  const dice = d.turnRoll.trim() ? effectDiceSchema.safeParse(d.turnRoll) : null;
  if (dice && !dice.success) wrong.add('turn');
  const type = d.turnKind === 'damage' ? d.damageType : undefined;
  return {
    wrong,
    mods: {
      ...Object.fromEntries([...bonuses, ...modes]),
      ...(ac ? { ac } : {}),
      ...(speed ? { speed } : {}),
      ...(dice?.success
        ? { turn: { kind: d.turnKind, roll: dice.data, ...(type ? { damageType: type } : {}) } }
        : {}),
    },
  };
}

interface TextFieldProps {
  label: string;
  value: string;
  wrong: boolean;
  placeholder: string;
  onChange: (value: string) => void;
}

function TextField({ label, value, wrong, placeholder, onChange }: TextFieldProps) {
  return (
    <label className="field">
      <span>{label}</span>
      <input
        className="short"
        value={value}
        maxLength={30}
        placeholder={placeholder}
        aria-invalid={wrong}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

interface ModsProps {
  draft: Draft;
  wrong: ReadonlySet<string>;
  templateId: string | null;
  onChange: (d: Draft) => void;
}

/** Eingaben für die Folgen; gezeigt wird nur, was das System des Bogens kennt. */
function ModsFields({ draft: d, wrong, templateId, onChange }: ModsProps) {
  const fields = effectFields(templateId);
  const percent = !!templateId && !!percentSystem(templateId);
  const typed = !templateId || templateId === DAMAGE_TYPE_TEMPLATE;
  return (
    <>
      <div className="effect-fields">
        {BONUS_FIELDS.filter((f) => fields.includes(f)).map((f) => (
          <TextField
            key={f}
            label={t(`effectMod_${f}` as TextKey)}
            value={d.bonus[f]}
            wrong={wrong.has(f)}
            placeholder={t('effectBonusPlaceholder')}
            onChange={(v) => onChange({ ...d, bonus: { ...d.bonus, [f]: v } })}
          />
        ))}
        {fields.includes('ac') && (
          <TextField
            label={t(templateId === 'morkborg' ? 'effectMod_guard' : 'effectMod_ac')}
            value={d.ac}
            wrong={wrong.has('ac')}
            placeholder="+2"
            onChange={(ac) => onChange({ ...d, ac })}
          />
        )}
        {fields.includes('speed') && (
          <TextField
            label={t('effectSpeedField')}
            value={d.speed}
            wrong={wrong.has('speed')}
            placeholder="+3"
            onChange={(speed) => onChange({ ...d, speed })}
          />
        )}
      </div>
      <div className="effect-fields">
        {MODE_FIELDS.filter((f) => fields.includes(f)).map((f) => (
          <label key={f} className="field">
            <span>{t(`effect_${f}` as TextKey)}</span>
            <select
              value={d.modes[f] ?? ''}
              onChange={(e) =>
                onChange({
                  ...d,
                  modes: { ...d.modes, [f]: (e.target.value || undefined) as Mode | undefined },
                })
              }
            >
              <option value="">–</option>
              <option value="advantage">{t(percent ? 'effectBonusDie' : 'advAdvantage')}</option>
              <option value="disadvantage">
                {t(percent ? 'effectPenaltyDie' : 'advDisadvantage')}
              </option>
            </select>
          </label>
        ))}
      </div>
      <div className="effect-fields">
        <label className="field">
          <span>{t('effectTurn')}</span>
          <select
            value={d.turnKind}
            onChange={(e) => onChange({ ...d, turnKind: e.target.value as Draft['turnKind'] })}
          >
            <option value="damage">{t('effectTurnDamage')}</option>
            <option value="heal">{t('effectTurnHeal')}</option>
          </select>
        </label>
        <TextField
          label={t('effectTurnDice')}
          value={d.turnRoll}
          wrong={wrong.has('turn')}
          placeholder={t('effectDicePlaceholder')}
          onChange={(turnRoll) => onChange({ ...d, turnRoll })}
        />
        {typed && d.turnKind === 'damage' && (
          <DamageTypeSelect
            value={d.damageType}
            label={t('effectTurn')}
            onChange={(damageType) => onChange({ ...d, damageType })}
          />
        )}
      </div>
    </>
  );
}

type Shape = Omit<TokenEffect, 'id'>;

/** Vorlagen des Abenteuers: übernehmen oder löschen. */
function TemplateRow({ onPick }: { onPick: (x: EffectTemplate) => void }) {
  const templates = useGame((s) => s.effectTemplates);
  if (!templates.length) return null;
  return (
    <ul className="effect-templates" aria-label={t('effectTemplates')}>
      {templates.map((x) => (
        <li key={x.id} className="effect-chip">
          <button
            type="button"
            className="link"
            title={effectSummary(x.mods)}
            onClick={() => onPick(x)}
          >
            {x.icon} {x.name}
          </button>
          <button
            type="button"
            className="link"
            aria-label={`${t('effectTemplateRemove')}: ${x.name}`}
            onClick={() =>
              window.confirm(t('effectTemplateRemoveConfirm', { name: x.name })) &&
              send({ type: 'effect.template.remove', id: x.id })
            }
          >
            ✕
          </button>
        </li>
      ))}
    </ul>
  );
}

interface FormProps {
  templateId: string | null;
  /** Eintrag ohne Figur: nur Name und Dauer, nichts zum Mitrechnen oder Verdecken. */
  plain?: boolean;
  /** Vorgabe der Dauer in Runden. */
  rounds: number;
  onSubmit: (effect: Shape) => void;
  onDone: () => void;
}

/** Effekt anlegen: Name, Dauer, Symbol und auf Wunsch Folgen; als Vorlage speicherbar. */
export function EffectForm({ templateId, plain = false, rounds, onSubmit, onDone }: FormProps) {
  const [name, setName] = useState('');
  const [icon, setIcon] = useState<Shape['icon']>(EFFECT_ICONS[0]);
  const [time, setTime] = useState(() => fromRounds(rounds));
  const [hidden, setHidden] = useState(false);
  const [draft, setDraft] = useState(() => draftOf({}));
  const [open, setOpen] = useState(false);
  const hintId = useId();
  const { mods, wrong } = readDraft(draft, effectFields(templateId));
  const total = toRounds(time.n, time.unit);
  const ready = !!name.trim() && !wrong.size && (total === null || total <= EFFECT_ROUNDS_MAX);
  const effect = (): Shape => ({
    name: name.trim(),
    icon,
    rounds: total,
    mods,
    ...(hidden ? { hidden: true } : {}),
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    onSubmit(effect());
    onDone();
  };
  const pick = (x: EffectTemplate) => {
    setName(x.name);
    setIcon(x.icon);
    setTime(fromRounds(x.rounds));
    setHidden(!!x.hidden);
    setDraft(draftOf(x.mods));
    setOpen(true);
  };
  return (
    <form className="effect-form" onSubmit={submit} data-testid="effect-form">
      {!plain && <TemplateRow onPick={pick} />}
      <div className="effect-fields">
        <label className="field">
          <span>{t('effectIcon')}</span>
          <select value={icon} onChange={(e) => setIcon(e.target.value as Shape['icon'])}>
            {EFFECT_ICONS.map((x) => (
              <option key={x} value={x}>
                {x}
              </option>
            ))}
          </select>
        </label>
        <label className="field grow">
          <span>{t('effectName')}</span>
          <input
            value={name}
            maxLength={EFFECT_NAME_MAX}
            autoFocus
            placeholder={t('effectNamePlaceholder')}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <div className="field">
          <span>{t('effectDuration')}</span>
          <span className="with-unit">
            {time.unit !== 'open' && (
              <input
                type="number"
                min={1}
                max={EFFECT_ROUNDS_MAX}
                value={time.n}
                className="num"
                aria-label={t('effectDuration')}
                onChange={(e) =>
                  setTime({ ...time, n: Math.max(1, Math.trunc(Number(e.target.value)) || 1) })
                }
              />
            )}
            <select
              value={time.unit}
              aria-label={t('effectUnit')}
              onChange={(e) => setTime({ ...time, unit: e.target.value as DurationUnit })}
            >
              {DURATION_UNITS.map((u) => (
                <option key={u.key} value={u.key}>
                  {t(`effectUnit_${u.key}` as TextKey)}
                </option>
              ))}
              <option value="open">{t('effectUnit_open')}</option>
            </select>
          </span>
        </div>
      </div>
      {!plain && (
        <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
          <summary>{t('effectMods')}</summary>
          <div className="effect-mods">
            <ModsFields draft={draft} wrong={wrong} templateId={templateId} onChange={setDraft} />
            <label className="check" title={t('effectHiddenHint')}>
              <input
                type="checkbox"
                checked={hidden}
                aria-describedby={hintId}
                onChange={(e) => setHidden(e.target.checked)}
              />
              {t('effectHidden')}
            </label>
            {hidden && (
              <p className="hint" id={hintId}>
                {t('effectHiddenHint')}
              </p>
            )}
          </div>
        </details>
      )}
      {wrong.size > 0 && (
        <p className="error small" role="alert">
          {t('effectWrong')}
        </p>
      )}
      <p className="hint">{t(plain ? 'effectHelp' : 'effectHelpMods')}</p>
      <div className="row">
        <button type="submit" className="small" disabled={!ready}>
          {t('combatAdd')}
        </button>
        {!plain && (
          <button
            type="button"
            className="small secondary"
            disabled={!ready}
            title={t('effectTemplateHint')}
            onClick={() => send({ type: 'effect.template.save', ...effect() })}
          >
            {t('effectTemplateSave')}
          </button>
        )}
        <button type="button" className="small secondary" onClick={onDone}>
          {t('cancel')}
        </button>
      </div>
    </form>
  );
}

/** Marken der eigenen Effekte einer Figur (Listenpunkte); die SL kann sie beenden. */
export function EffectChips({ token }: { token: Token }) {
  const isGm = useGame((s) => s.me?.role === 'gm');
  return (token.effects ?? []).map((e) => {
    const summary = effectSummary(e.mods);
    return (
      <li key={e.id} className="effect-chip" data-testid="token-effect" title={summary}>
        {e.icon} {e.name}
        {e.hidden && <Icon name="eyeOff" size={12} />}
        {summary && <span className="left">{summary}</span>}
        <span className="left">{durationLeft(e.rounds)}</span>
        {isGm && (
          <button
            type="button"
            className="link"
            aria-label={`${t('effectRemove')}: ${e.name}`}
            onClick={() => send({ type: 'effect.remove', tokenId: token.id, effectId: e.id })}
          >
            ✕
          </button>
        )}
      </li>
    );
  });
}

/** Vorgabe außerhalb des Kampfs: 1 Minute. */
const DEFAULT_ROUNDS = 10;

/** System des Bogens einer Figur; null = ohne Bogen. */
export const useTokenTemplate = (token: Token | undefined): string | null =>
  useGame((s) => (token?.characterId && s.characters[token.characterId]?.templateId) || null);

/** Effekte der ausgewählten Figuren (SL): anlegen gilt für alle ausgewählten. */
export function TokenEffects({ token }: { token: Token }) {
  const [adding, setAdding] = useState(false);
  const count = useGame((s) => Math.max(1, s.selectedTokenIds.length));
  const templateId = useTokenTemplate(token);
  const apply = (effect: Shape) => {
    const { selectedTokenIds: ids, tokens } = useGame.getState();
    const chosen = ids.filter((id) => !!tokens[id]);
    const tokenIds = chosen.includes(token.id) ? chosen : [token.id];
    send({ type: 'effect.add', tokenIds, ...effect });
  };
  return (
    <div className="token-effects" role="group" aria-label={t('effects')}>
      <ul className="effects">
        <EffectChips token={token} />
        {!adding && (
          <li>
            <button type="button" className="link add-effect" onClick={() => setAdding(true)}>
              {t('effectAdd')}
              {count > 1 && ` (${String(count)})`}
            </button>
          </li>
        )}
      </ul>
      {adding && (
        <EffectForm
          templateId={templateId}
          rounds={DEFAULT_ROUNDS}
          onSubmit={apply}
          onDone={() => setAdding(false)}
        />
      )}
    </div>
  );
}
