import { useEffect, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { healedTargets, targetOutcome, type DuelDefense, type Message } from '@vtt/shared';
import { diceExpr, messageText, t } from '../i18n';
import { logEntryId } from '../lib/alerts';
import { mobEntryId, mobIdOf } from '../lib/mob';
import { useNarrow } from '../lib/narrow';
import { defendedByMe, newOwnRoll, shotSeries, waitsForDefense } from '../lib/ownRoll';
import { AFTER_DICE_MS, rollDrama } from '../lib/rollDrama';
import { useGame } from '../lib/store';
import { damageSum, OUTCOME } from './AttackLog';
import { rollsOnScreen, useDice3D } from './Dice3D';
import { DefenseLevel, DuelLevel } from './DuelLog';
import { MobLines } from './MobLog';
import { SUCCESS_LEVEL } from './PercentRoll';

const SHOW_MS = 5000;
/** Kurz warten, bis der Eintrag im Protokoll steht (dann ist klar, ob man ihn schon sieht). */
const LOG_MS = 100;

/** Eintrag im Protokoll; ein Gruppenangriff steht dort zusammengefasst. */
const anchorOf = (m: Message): string => {
  const mob = mobIdOf(m);
  return mob ? mobEntryId(mob) : logEntryId(m.id);
};

/** Steht der Eintrag gerade lesbar auf dem Bildschirm (nicht weggerollt, nicht unter einem Fenster)? */
function inSight(m: Message): boolean {
  const el = document.getElementById(anchorOf(m));
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
}

/** Reicht die Karte noch bis unter den Hinweis? Zum Reiter gerollt ist sie weg. */
const mapShown = (): boolean =>
  (document.querySelector('.map')?.getBoundingClientRect().bottom ?? 0) > window.innerHeight / 2;

/** Ergebnis in Worten: je Ziel Treffer oder Daneben, bei Prozentwürfen der Erfolgsgrad. */
function Outcome({ m }: { m: Message }) {
  const { attack } = m;
  if (attack?.duel) return <DuelLevel duel={attack.duel} />;
  if (attack && attack.mb?.open === undefined)
    return attack.targets.map((x) => (
      <span key={x.tokenId}>
        {x.name}{' '}
        <strong className={`outcome ${OUTCOME[x.outcome].cls}`}>{t(OUTCOME[x.outcome].key)}</strong>
      </span>
    ));
  if (!m.roll || m.target === null) return null;
  const level = SUCCESS_LEVEL[targetOutcome(m.roll, m.target)];
  return <strong className={`outcome ${level.cls}`}>{t(level.key)}</strong>;
}

const labelOf = (m: Message): string =>
  (m.i18n ? messageText(m) : m.text) || (m.roll ? diceExpr(m.roll.expression) : '');

function Damage({ m }: { m: Message }) {
  const damage = m.attack ? damageSum(m.attack) : null;
  if (damage === null) return null;
  return (
    <span>
      {t('attackDamage')} <strong>{damage}</strong>
    </span>
  );
}

/** Ein einzelner Wurf: Ausgang, geheilte Figuren, Schaden. */
function Single({ m }: { m: Message }) {
  return (
    <>
      <span>{labelOf(m)}</span>
      <Outcome m={m} />
      {m.heal && healedTargets(m.heal).map((x) => <span key={x.tokenId}>💚 {x.name}</span>)}
      <Damage m={m} />
    </>
  );
}

/** Mehrere Schüsse: je Schuss eine Zeile. */
function Shots({ shots, mine }: { shots: readonly Message[]; mine: boolean }) {
  // Die Verteidigung gilt der ganzen Salve und steht nur am ersten Schuss.
  const defense = mine ? shots[0]!.attack?.duel?.defense : undefined;
  return (
    <>
      {defense && <DefenseLevel defense={defense} />}
      <span>{labelOf(shots[0]!)}</span>
      {shots.map((m) => (
        <span key={m.id} data-testid="roll-note-shot">
          <strong>{m.roll?.total}</strong> <Outcome m={m} /> <Damage m={m} />
        </span>
      ))}
    </>
  );
}

/** Eigene Abwehr (Cthulhu, Delta Green), darunter der Angriff. */
function Defended({ m, defense }: { m: Message; defense: DuelDefense }) {
  return (
    <>
      <DefenseLevel defense={defense} />
      <Single m={m} />
      {m.attack?.duel?.counter && <span>{t('duelCounter')}</span>}
    </>
  );
}

/** Angesagt: Das Ziel wählt noch seine Verteidigung. */
function Announced({ m }: { m: Message }) {
  const target = m.attack?.targets[0]?.name;
  return (
    <>
      <span>
        {labelOf(m)}
        {target && ` 🎯 ${target}`}
      </span>
      <span>{t('duelWaiting')}</span>
    </>
  );
}

/** Was der Hinweis groß zeigt und was daneben steht. */
function noteParts(m: Message, shots: readonly Message[], mob: readonly Message[], mine: boolean) {
  if (mob.length) return { total: null, text: <MobLines attacks={mob} /> };
  const defense = mine ? m.attack?.duel?.defense : undefined;
  if (!m.roll) return { total: null, text: <Announced m={m} /> };
  if (shots.length > 1) return { total: null, text: <Shots shots={shots} mine={mine} /> };
  if (defense)
    return { total: defense.roll?.total ?? null, text: <Defended m={m} defense={defense} /> };
  return { total: m.roll.total, text: <Single m={m} /> };
}

function Note({ m, onClose }: { m: Message; onClose: () => void }) {
  const shots = useGame(useShallow((s) => shotSeries(s.messages, m)));
  const mob = useGame(
    useShallow((s) => (mobIdOf(m) ? s.messages.filter((x) => mobIdOf(x) === mobIdOf(m)) : [])),
  );
  const mine = useGame((s) => defendedByMe(s.me, m));
  const drama = m.roll ? rollDrama(m) : null;
  const { total, text } = noteParts(m, shots, mob, mine);
  const open = () => {
    onClose();
    // Über einem offenen Fenster (Bogen) nur wegtippen, das Protokoll läge darunter.
    if (document.querySelector('[aria-modal="true"]')) return;
    useGame.getState().setSidebarTab('log');
    requestAnimationFrame(() =>
      document.getElementById(anchorOf(m))?.scrollIntoView({ block: 'center' }),
    );
  };
  return (
    <button
      type="button"
      className={`toast roll-toast${drama ? ` roll-toast-${drama}` : ''}`}
      title={t('rollNoteHint')}
      onClick={open}
    >
      {total !== null && <span className="roll-toast-total">{total}</span>}
      <span className="roll-toast-text">{text}</span>
    </button>
  );
}

/** Handy: Das Protokoll liegt unter der Karte, darum erscheint der eigene Wurf kurz darüber. */
export function RollNote() {
  const narrow = useNarrow();
  const [id, setId] = useState<string | null>(null);
  const [overMap, setOverMap] = useState(true);
  // Frisch aus dem Protokoll: Schaden oder Abwehr kommen manchmal erst nach.
  const m = useGame((s) => (id ? s.messages.find((x) => x.id === id) : undefined));

  useEffect(() => {
    if (!narrow) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsub = useGame.subscribe((s, prev) => {
      const own = newOwnRoll(prev, s);
      if (!own) return;
      clearTimeout(timer);
      setId(null);
      const dice = useDice3D.getState().on && rollsOnScreen(own);
      timer = setTimeout(
        () => {
          if (inSight(own)) return;
          setOverMap(mapShown());
          setId(own.id);
          timer = setTimeout(() => setId(null), SHOW_MS);
        },
        dice ? AFTER_DICE_MS : LOG_MS,
      );
    });
    return () => {
      unsub();
      clearTimeout(timer);
      setId(null);
    };
  }, [narrow]);

  return (
    <div
      className={`toasts roll-note-toast${overMap ? ' over-map' : ''}`}
      role="status"
      data-testid="roll-note"
    >
      {m && (m.roll || waitsForDefense(m)) && <Note m={m} onClose={() => setId(null)} />}
    </div>
  );
}
