import { useEffect, useRef } from 'react';
import { create } from 'zustand';
import type { Message } from '@vtt/shared';
import { useGame } from '../lib/store';
import { t } from '../i18n';
import { DICE_STYLES, type DiceStyle } from '../lib/diceLook';
import { useMotion } from '../lib/motion';
import { diceHits, useSfx } from '../lib/sfx';
import { Icon } from './Icon';

const KEY = 'vtt.dice3d';
const STYLE_KEY = 'vtt.diceStyle';

function initialStyle(): DiceStyle {
  try {
    const v = localStorage.getItem(STYLE_KEY);
    const found = DICE_STYLES.find((s) => s === v);
    if (found) return found;
  } catch {
    /* Speicher gesperrt */
  }
  return 'glass';
}

function initial(): boolean {
  try {
    const v = localStorage.getItem(KEY);
    if (v) return v === 'on';
  } catch {
    /* Speicher gesperrt: Standard nehmen */
  }
  return !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

/** Pro Gerät/Spieler: 3D-Würfel an oder aus. */
export const useDice3D = create<{
  on: boolean;
  style: DiceStyle;
  toggle(): void;
  setStyle(style: DiceStyle): void;
}>((set, get) => ({
  on: initial(),
  style: initialStyle(),
  setStyle(style) {
    try {
      localStorage.setItem(STYLE_KEY, style);
    } catch {
      /* gilt dann nur bis zum Neuladen */
    }
    set({ style });
  },
  toggle() {
    const on = !get().on;
    try {
      localStorage.setItem(KEY, on ? 'on' : 'off');
    } catch {
      /* egal, gilt dann nur bis zum Neuladen */
    }
    set({ on });
  },
}));

const STYLE_LABEL = {
  glass: 'diceStyleGlass',
  marble: 'diceStyleMarble',
  gem: 'diceStyleGem',
  classic: 'diceStyleClassic',
} as const;

/** Würfel- und Effekt-Optionen (pro Gerät): 3D an/aus, Aussehen der Würfel, weniger Bewegung. */
export function Dice3DToggle() {
  const { on, toggle, style, setStyle } = useDice3D();
  const motion = useMotion();
  const sfx = useSfx();
  return (
    <details className="dice-options">
      <summary title={t('diceOptions')}>
        <Icon name="dice" /> {t('diceOptions')}
      </summary>
      <div className="dice-options-panel">
        <label className="check" title={t('dice3dHint')}>
          <input type="checkbox" checked={on} onChange={toggle} /> {t('dice3dHint')}
        </label>
        <div className="dice-style-label">{t('diceStyle')}</div>
        <div className="dice-styles" role="radiogroup" aria-label={t('diceStyle')}>
          {DICE_STYLES.map((s) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={style === s}
              className={`dice-style dice-style-${s}${style === s ? '' : ' secondary'}`}
              disabled={!on}
              onClick={() => setStyle(s)}
            >
              <span className="swatch" aria-hidden="true" />
              {t(STYLE_LABEL[s])}
            </button>
          ))}
        </div>
        <label className="check reduce-motion-toggle">
          <input type="checkbox" checked={motion.reduced} onChange={motion.toggle} />{' '}
          {t('reduceMotion')}
        </label>
        <label className="check sfx-toggle">
          <input type="checkbox" checked={sfx.on} onChange={sfx.toggle} /> {t('sfxOn')}
        </label>
        <label className="inline">
          {t('tableSfxVolume')}
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={sfx.volume}
            disabled={!sfx.on}
            onChange={(e) => sfx.setVolume(Number(e.target.value))}
          />
        </label>
      </div>
    </details>
  );
}

/** Wartet, bis der Browser das nächste Bild gezeichnet hat. */
function afterPaint(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
}

function diceOf(m: Message) {
  return (m.roll?.terms ?? []).flatMap((term) =>
    term.type === 'dice'
      ? term.rolls.filter((r) => r.kept).map((r) => ({ sides: term.sides, value: r.value }))
      : [],
  );
}

/** Lauscht auf neue Würfe und spielt sie über der Karte ab. three.js wird erst dann geladen. */
export function Dice3DOverlay() {
  const host = useRef<HTMLDivElement>(null);
  useEffect(
    () =>
      useGame.subscribe((s, prev) => {
        const m = s.messages[s.messages.length - 1];
        const appended =
          prev.messages[prev.messages.length - 1] === s.messages[s.messages.length - 2];
        if (!m || !appended || m.kind !== 'roll' || !useDice3D.getState().on) return;
        const dice = diceOf(m);
        const el = host.current;
        if (!el || dice.length === 0) return;
        const color = m.authorId === 'gm' ? '#9b7ad1' : (s.players[m.authorId]?.color ?? '#c9a24a');
        // Erst das Protokoll zeichnen lassen: three.js-Start und Simulation blockieren kurz den
        // Hauptthread (auf langsamen Geräten spürbar), der Wurf soll trotzdem sofort im Protokoll stehen.
        void afterPaint()
          .then(() => import('../lib/dice3d'))
          .then((mod) =>
            mod.playDice(el, dice, color, useDice3D.getState().style, { onHits: diceHits }),
          )
          .catch(() => useDice3D.setState({ on: false }));
      }),
    [],
  );
  return <div className="dice3d-host" ref={host} aria-hidden="true" />;
}
