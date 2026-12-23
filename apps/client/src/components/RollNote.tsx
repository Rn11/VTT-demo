import { useEffect, useState } from 'react';
import { targetOutcome, type Message } from '@vtt/shared';
import { diceExpr, messageText, t } from '../i18n';
import { logEntryId } from '../lib/alerts';
import { useNarrow } from '../lib/narrow';
import { newOwnRoll } from '../lib/ownRoll';
import { AFTER_DICE_MS, rollDrama } from '../lib/rollDrama';
import { useGame } from '../lib/store';
import { damageSum, OUTCOME } from './AttackLog';
import { useDice3D } from './Dice3D';
import { DuelLevel } from './DuelLog';
import { SUCCESS_LEVEL } from './PercentRoll';

const SHOW_MS = 5000;
/** Kurz warten, bis der Eintrag im Protokoll steht (dann ist klar, ob man ihn schon sieht). */
const LOG_MS = 100;

/** Steht der Eintrag gerade lesbar auf dem Bildschirm (nicht weggerollt, nicht unter einem Fenster)? */
function inSight(messageId: string): boolean {
  const el = document.getElementById(logEntryId(messageId));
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

function Note({ m, onClose }: { m: Message; onClose: () => void }) {
  const roll = m.roll!;
  const damage = m.attack ? damageSum(m.attack) : null;
  const drama = rollDrama(m);
  const open = () => {
    onClose();
    // Über einem offenen Fenster (Bogen) nur wegtippen, das Protokoll läge darunter.
    if (document.querySelector('[aria-modal="true"]')) return;
    useGame.getState().setSidebarTab('log');
    requestAnimationFrame(() =>
      document.getElementById(logEntryId(m.id))?.scrollIntoView({ block: 'center' }),
    );
  };
  return (
    <button
      type="button"
      className={`toast roll-toast${drama ? ` roll-toast-${drama}` : ''}`}
      title={t('rollNoteHint')}
      onClick={open}
    >
      <span className="roll-toast-total">{roll.total}</span>
      <span className="roll-toast-text">
        <span>{(m.i18n ? messageText(m) : m.text) || diceExpr(roll.expression)}</span>
        <Outcome m={m} />
        {damage !== null && (
          <span>
            {t('attackDamage')} <strong>{damage}</strong>
          </span>
        )}
      </span>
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
      const dice = useDice3D.getState().on && own.roll?.terms.some((x) => x.type === 'dice');
      timer = setTimeout(
        () => {
          if (inSight(own.id)) return;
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
      {m?.roll && <Note m={m} onClose={() => setId(null)} />}
    </div>
  );
}
