import { useLayoutEffect, useRef, useState, type FormEvent, type MouseEvent } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  PLAN_STEPS_MAX,
  PLAN_TARGETS,
  PLAN_TEXT_MAX,
  type PlanStep,
  type PlanTarget,
} from '@vtt/shared';
import { PLAN_KIND, planOptions, planTargetName } from '../lib/sessionPlan';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { lang, t } from '../i18n';
import { Icon } from './Icon';
import { Section } from './ui';
import { rollHpOption } from '../lib/rollHp';

/** Vorschlag im Formular: neuer Schritt ohne Ziel. */
const MEMO = 'memo';

/** Dorthin blicken, wo der gestartete Schritt weitergeht. */
function follow({ kind, id }: { kind: PlanTarget; id: string }): void {
  const st = useGame.getState();
  if (kind === 'scene') st.setViewScene(id);
  else if (kind === 'encounter') {
    const sceneId = st.encounters[id]?.sceneId;
    if (sceneId) st.setViewScene(sceneId);
  } else if (kind === 'table') st.revealItem({ tab: 'tables', id });
  else if (kind === 'note') st.revealItem({ tab: 'notes', id });
}

function StepRow({ step, index, last }: { step: PlanStep; index: number; last: boolean }) {
  const name = useGame((s) => planTargetName(s, step));
  const { target } = step;
  const kind = target && PLAN_KIND[target.kind];
  const label = name ?? (target ? t('planMissing') : step.text);
  const up = useRef<HTMLButtonElement>(null);
  const down = useRef<HTMLButtonElement>(null);
  const moved = useRef<-1 | 1 | null>(null);
  const move = (by: -1 | 1) => {
    moved.current = by;
    send({ type: 'plan.move', id: step.id, by });
  };
  // Beim Umsortieren verliert der Knopf den Fokus (am Rand ist er zudem gesperrt): zurückholen.
  useLayoutEffect(() => {
    const by = moved.current;
    moved.current = null;
    if (by === null) return;
    const [same, other] = by === -1 ? [up, down] : [down, up];
    // Inzwischen woanders weitergemacht: Fokus dort lassen.
    const active = document.activeElement;
    if (active !== document.body && active !== same.current) return;
    (same.current?.disabled ? other : same).current?.focus();
  }, [index]);
  const run = (e: MouseEvent) => {
    // Zweiter Klick eines Doppelklicks: Der Knopf heißt da womöglich schon „Noch einmal“.
    if (!target || e.detail > 1) return;
    const again = step.done ? { again: true } : {};
    send({ type: 'plan.run', id: step.id, lang, ...again, ...rollHpOption() });
    follow(target);
  };
  return (
    <li className={step.done ? 'plan-step done' : 'plan-step'} data-testid="plan-step">
      <div className="row">
        <input
          type="checkbox"
          checked={step.done}
          aria-label={`${t('planDone')}: ${label}`}
          onChange={(e) => send({ type: 'plan.set', id: step.id, done: e.target.checked })}
        />
        {kind && (
          <>
            <span title={t(kind.label)}>
              <Icon name={kind.icon} />
              <span className="sr-only">{t(kind.label)}</span>
            </span>
            <strong className={name === null ? 'grow muted' : 'grow'}>{label}</strong>
            <button
              type="button"
              className={step.done ? 'secondary small' : 'small'}
              disabled={name === null}
              aria-label={`${t(step.done ? 'planAgain' : kind.start)}: ${label}`}
              title={t(kind.start)}
              onClick={run}
            >
              {t(step.done ? 'planAgain' : kind.start)}
            </button>
          </>
        )}
        {!kind && <StepText step={step} label={String(index + 1)} />}
      </div>
      <div className="row">
        {kind && <StepText step={step} label={label} />}
        {!kind && <span className="grow" />}
        <button
          type="button"
          className="icon"
          ref={up}
          disabled={index === 0}
          title={t('planUp')}
          aria-label={`${t('planUp')}: ${label}`}
          onClick={() => move(-1)}
        >
          ↑
        </button>
        <button
          type="button"
          className="icon"
          ref={down}
          disabled={last}
          title={t('planDown')}
          aria-label={`${t('planDown')}: ${label}`}
          onClick={() => move(1)}
        >
          ↓
        </button>
        <button
          type="button"
          className="icon"
          title={t('delete')}
          aria-label={`${t('delete')}: ${label}`}
          onClick={() => send({ type: 'plan.remove', id: step.id })}
        >
          <Icon name="trash" />
        </button>
      </div>
    </li>
  );
}

/** Feld so hoch wie sein Text: Schritte sind Sätze, abgeschnitten nützen sie nichts. */
function growToText(el: HTMLTextAreaElement | null): void {
  if (!el) return;
  el.style.height = 'auto';
  el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`;
}

function StepText({ step, label }: { step: PlanStep; label: string }) {
  return (
    <textarea
      key={step.text}
      ref={growToText}
      className="grow plan-text"
      rows={1}
      onInput={(e) => growToText(e.currentTarget)}
      onKeyDown={(e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        e.currentTarget.blur();
      }}
      defaultValue={step.text}
      maxLength={PLAN_TEXT_MAX}
      aria-label={`${t('planText')}: ${label}`}
      placeholder={t('planText')}
      onBlur={(e) => {
        const text = e.target.value.replace(/\s+/g, ' ').trim();
        // Ein Merkzettel ohne Text wäre leer: alten Stand zeigen.
        if (!text && !step.target) e.target.value = step.text;
        else if (text !== step.text) send({ type: 'plan.set', id: step.id, text });
      }}
    />
  );
}

function AddStep() {
  const [kind, setKind] = useState<PlanTarget | typeof MEMO>('scene');
  const [chosen, setChosen] = useState('');
  const [text, setText] = useState('');
  const sources = useGame(
    useShallow(({ scenes, encounters, handouts, rollTables, notes, lore }) => ({
      scenes,
      encounters,
      handouts,
      rollTables,
      notes,
      lore,
    })),
  );
  const options = kind === MEMO ? [] : planOptions(sources, kind);
  // Gelöschtes oder noch nichts gewählt: das erste Ziel gilt.
  const id = options.some((o) => o.id === chosen) ? chosen : (options[0]?.id ?? '');
  const ready = kind === MEMO ? text.trim() !== '' : id !== '';
  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    send({ type: 'plan.add', target: kind === MEMO ? null : { kind, id }, text: text.trim() });
    setText('');
  };
  return (
    <form className="plan-add" onSubmit={add}>
      <div className="row">
        <select
          value={kind}
          aria-label={t('planKind')}
          onChange={(e) => setKind(e.target.value as PlanTarget | typeof MEMO)}
        >
          {PLAN_TARGETS.map((k) => (
            <option key={k} value={k}>
              {t(PLAN_KIND[k].label)}
            </option>
          ))}
          <option value={MEMO}>{t('planMemo')}</option>
        </select>
        {kind !== MEMO && (
          <select
            className="grow"
            value={id}
            disabled={options.length === 0}
            aria-label={t('planTarget')}
            onChange={(e) => setChosen(e.target.value)}
          >
            {options.length === 0 && <option value="">{t('planNoTarget')}</option>}
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        )}
      </div>
      <div className="row">
        <input
          className="grow"
          value={text}
          maxLength={PLAN_TEXT_MAX}
          aria-label={t('planNewText')}
          placeholder={t('planText')}
          onChange={(e) => setText(e.target.value)}
        />
        <button type="submit" className="small" disabled={!ready}>
          {t('planAdd')}
        </button>
      </div>
    </form>
  );
}

/** SL: Ablaufplan der Sitzung im Reiter Notizen. */
export function SessionPlan() {
  const plan = useGame((s) => s.plan);
  const done = plan.filter((s) => s.done).length;
  return (
    <Section
      title={t('plan')}
      actions={
        done > 0 && (
          <button
            type="button"
            className="secondary small"
            onClick={() => send({ type: 'plan.clearDone' })}
          >
            {t('planClearDone', { n: done })}
          </button>
        )
      }
    >
      {plan.length === 0 && <p className="muted small">{t('planEmpty')}</p>}
      {plan.length > 0 && (
        <ol className="plan-steps">
          {plan.map((s, i) => (
            <StepRow key={s.id} step={s} index={i} last={i === plan.length - 1} />
          ))}
        </ol>
      )}
      {plan.length < PLAN_STEPS_MAX && <AddStep />}
    </Section>
  );
}
