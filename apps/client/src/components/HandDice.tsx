import { useState, type FormEvent } from 'react';
import type { HandPart, ReactionSpell } from '@vtt/shared';
import {
  answerAsk,
  dieRange,
  handForm,
  isLoss,
  partLabel,
  useGmDice,
  type DiceAsk,
  type HandInput,
} from '../lib/handDice';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { diceExpr, t, type TextKey } from '../i18n';
import { DieIcon } from './DieIcon';
import { Modal } from './ui';

const PART: Record<HandPart['part'], TextKey> = {
  roll: 'handRoll',
  attack: 'handAttack',
  damage: 'handDamage',
  lossPass: 'handLossPass',
  lossFail: 'handLossFail',
  grasp: 'handGrasp',
};

const WHAT: Partial<Record<DiceAsk['msg']['type'], TextKey>> = {
  'save.roll': 'handSave',
  'check.roll': 'handCheck',
  'combat.roll': 'handInitiative',
  'death.save': 'handDeath',
  'death.stabilize': 'handAid',
  'aid.treat': 'handAid',
  'mb.defend': 'handDefend',
  'percent.defend': 'handDefend',
  'percent.maneuver': 'handManeuver',
  'combat.maneuver': 'handManeuver',
  'combat.standard': 'handHide',
  'door.search': 'handSearch',
  'door.try': 'handAttempt',
  'chest.try': 'handAttempt',
  'trap.disarm': 'handDisarm',
  'feature.mastery': 'handCleave',
  'feature.use': 'secondWindRoll',
  'caster.use': 'handChannel',
  'caster.boost': 'handAgain',
  'luck.spend': 'handAgain',
  'mb.omen': 'handAgain',
  'percent.push': 'handPush',
  'reaction.save': 'handCounterSave',
  'madness.reality': 'handReality',
  'downtime.spend': 'handDowntime',
  'character.hitDie': 'handHitDie',
  'character.levelUp': 'handLevelUp',
  'character.build': 'startLevelHand',
  'character.build2024': 'startLevelHand',
};

/** Reaktionen mit Würfeln: Schild, Parieren und Ausweichen kommen ohne aus. */
const REACTION: Partial<Record<ReactionSpell, TextKey>> = {
  counterspell: 'handCounter',
  deflect: 'handDeflect',
  redirect: 'handRedirect',
  rebuke: 'handRebuke',
  cutAttack: 'handCut',
  cutDamage: 'handCut',
};

/** Worum es geht: Beschriftung des Wurfs, sonst seine Art; dazu die Figur. */
function askTitle({ msg, name }: DiceAsk, actor: string | undefined): string {
  const what =
    msg.type === 'feature.strike'
      ? msg.feature === 'sneak'
        ? 'handSneak'
        : 'handSmite'
      : msg.type === 'luck.spend' && msg.bardic
        ? 'bardic'
        : msg.type === 'caster.use' && msg.action === 'flurry'
          ? 'caster_flurry'
          : msg.type === 'reaction.cast'
            ? REACTION[msg.spell]
            : WHAT[msg.type];
  const label = what
    ? t(what)
    : 'label' in msg && msg.label
      ? msg.label
      : 'item' in msg
        ? msg.item
        : '';
  return [t('handTitle'), label, name ?? actor].filter(Boolean).join(' · ');
}

function closeAsk(ask: DiceAsk): void {
  useGame.setState((s) => ({ handAsks: s.handAsks.filter((a) => a !== ask) }));
}

function AskForm({ ask }: { ask: DiceAsk }) {
  const [input, setInput] = useState<HandInput>({});
  const { dice, values } = handForm(ask.parts, input);
  const reply = (hand: number[] | 'server') => {
    // Ohne Verbindung bleibt das Fenster mit den Augen stehen.
    if (send(answerAsk(ask, hand))) closeAsk(ask);
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (values) reply(values);
  };
  const plain = handForm(ask.parts, {}).dice;
  const countAt = (form: typeof dice, p: number) =>
    form.filter(({ die }) => die.at === p && !die.extra).length;
  const waiting = useGame((s) => s.handAsks.length);
  const serverForAll = () => {
    for (const a of useGame.getState().handAsks)
      if (send(answerAsk(a, 'server'))) closeAsk(a);
      else return;
  };

  return (
    <form className="stack hand-dice" onSubmit={submit} data-testid="hand-dice">
      <p className="muted small">{t('handHint')}</p>
      {ask.msg.type === 'reaction.cast' && ask.msg.spell === 'counterspell' && (
        <p className="muted small">{t('handCounterHint')}</p>
      )}
      {ask.parts.some(({ part }) => isLoss(part)) && (
        <p className="muted small">{t('handLossHint')}</p>
      )}
      {ask.parts.map(({ part, expression }, p) => {
        // Feste Werte haben keine Würfel, die Intelligenzprobe kommt erst bei hohem Verlust dazu.
        if (!countAt(dice, p)) return null;
        const name = partLabel(ask.parts, p, t(PART[part]));
        return (
          <fieldset key={p}>
            <legend>
              {name} <span className="expr">{diceExpr(expression)}</span>
            </legend>
            {part === 'grasp' && (
              <p className="muted small" role="status">
                {t('handGraspHint')}
              </p>
            )}
            {part === 'damage' && (
              <p className="muted small" role="status">
                {t(countAt(dice, p) > countAt(plain, p) ? 'handCrit' : 'handDamageHint')}
              </p>
            )}
            <div className="hand-row">
              {dice
                .filter((d) => d.die.at === p)
                .map(({ die, value }, i) => {
                  const text = input[die.key] ?? '';
                  const { min, max, step } = dieRange(die);
                  const kind = [
                    die.digit
                      ? t(die.digit === 'unit' ? 'handUnit' : 'handTens')
                      : diceExpr(`d${die.sides}`),
                    die.extra && t(die.extra === 'reroll' ? 'handReroll' : 'handExplode'),
                  ]
                    .filter(Boolean)
                    .join(' ');
                  return (
                    <label key={die.key} className="hand-die">
                      <span className="hand-sides" aria-hidden="true">
                        <DieIcon sides={die.digit ? 10 : die.sides} size={18} />
                        {kind}
                      </span>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={min}
                        max={max}
                        step={step}
                        placeholder={`${min}–${max}`}
                        value={text}
                        autoFocus={p === 0 && i === 0}
                        aria-label={t('handDie', {
                          part: name,
                          n: i + 1,
                          kind,
                        })}
                        aria-invalid={text !== '' && value === undefined}
                        onChange={(e) => setInput({ ...input, [die.key]: e.target.value })}
                      />
                    </label>
                  );
                })}
            </div>
          </fieldset>
        );
      })}
      <div className="row">
        <button type="submit" disabled={!values}>
          {t('handSubmit')}
        </button>
        <button type="button" className="secondary" onClick={() => reply('server')}>
          {t('handServer')}
        </button>
        {waiting > 1 && (
          <button type="button" className="secondary" onClick={serverForAll}>
            {t('handServerAll', { n: waiting })}
          </button>
        )}
        <button type="button" className="secondary" onClick={() => closeAsk(ask)}>
          {t('handCancel')}
        </button>
      </div>
    </form>
  );
}

/** Fragt nacheinander nach den Augen der eigenen Würfe (Recht „Echte Würfel“). */
export function HandDiceDialog() {
  const ask = useGame((s) => s.handAsks[0]);
  // Wer jemanden vertritt oder mehrere Figuren führt, muss sehen, für wen er würfelt.
  const actor = useGame((s) => {
    const msg = s.handAsks[0]?.msg;
    const as = msg && 'as' in msg ? msg.as : null;
    return as ? (s.characters[as] ?? s.tokens[as])?.name : undefined;
  });
  if (!ask) return null;
  // Ein Fenster für alle Fragen (Fokus bleibt darin); neuer Wurf = leere Felder.
  return (
    <Modal title={askTitle(ask, actor)} onClose={() => closeAsk(ask)}>
      <AskForm key={JSON.stringify(ask.msg)} ask={ask} />
    </Modal>
  );
}

/** Schalter der Spielleitung: eigene Würfe eintragen (nur dieses Gerät). */
export function GmDiceToggle() {
  const { on, set } = useGmDice();
  const isGm = useGame((s) => s.me?.role === 'gm');
  if (!isGm) return null;
  return (
    <label className="check" title={t('gmDiceHint')}>
      <input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} /> {t('gmDice')}
    </label>
  );
}
