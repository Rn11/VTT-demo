import { useEffect, useRef } from 'react';
import { create } from 'zustand';
import type { Message } from '@vtt/shared';
import { useGame } from '../lib/store';
import { t } from '../i18n';
import { useMotion } from '../lib/motion';
import { useSpellFx } from '../lib/spellFx';
import {
  pauseQualityWatch,
  QUALITY_SETTINGS,
  useQuality,
  type QualitySetting,
} from '../lib/quality';
import { useGmDice } from '../lib/handDice';
import { DICE_SIZE_DEFAULT, DICE_STYLES, type DiceStyle } from '../lib/diceOptions';
import { diceHits, useSfx } from '../lib/sfx';
import { Icon } from './Icon';

const KEY = 'vtt.dice3d';
const STYLE_KEY = 'vtt.diceStyle';
const SIZE_KEY = 'vtt.diceSize';
/** Probewurf erst, wenn der Regler kurz ruht (ms). */
const PREVIEW_DELAY_MS = 350;
/** Ersatz für requestIdleCallback (Safari): Vorwärmen etwas später (ms). */
const PREWARM_DELAY_MS = 1500;

function initialSize(): number {
  try {
    const v = Number(localStorage.getItem(SIZE_KEY));
    if (localStorage.getItem(SIZE_KEY) !== null && Number.isFinite(v))
      return Math.min(1, Math.max(0, v));
  } catch {
    /* Speicher gesperrt */
  }
  return DICE_SIZE_DEFAULT;
}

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
  /** Würfelgröße 0 (klein) … 1 (groß). */
  size: number;
  /** Zähler für Probewürfe (nur lokal, kein echter Wurf). */
  preview: number;
  toggle(): void;
  setStyle(style: DiceStyle): void;
  setSize(size: number): void;
  requestPreview(): void;
}>((set, get) => ({
  on: initial(),
  style: initialStyle(),
  size: initialSize(),
  preview: 0,
  setSize(size) {
    const v = Math.min(1, Math.max(0, size));
    try {
      localStorage.setItem(SIZE_KEY, String(v));
    } catch {
      /* gilt dann nur bis zum Neuladen */
    }
    set({ size: v });
  },
  requestPreview() {
    set({ preview: get().preview + 1 });
  },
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

const QUALITY_LABEL = {
  high: 'qualityHigh',
  medium: 'qualityMedium',
  low: 'qualityLow',
} as const;

/** 3D-Würfel blockieren beim Start und Rollen den Hauptthread: Qualitätsmessung so lange aus. */
const DICE_WATCH_PAUSE_MS = 6000;

/** Würfel- und Effekt-Optionen (pro Gerät): 3D an/aus, Aussehen der Würfel, weniger Bewegung. */
export function Dice3DToggle() {
  const { on, toggle, style, setStyle, size, setSize, requestPreview } = useDice3D();
  const previewTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (previewTimer.current) clearTimeout(previewTimer.current);
    },
    [],
  );
  const changeSize = (v: number) => {
    setSize(v);
    if (previewTimer.current) clearTimeout(previewTimer.current);
    previewTimer.current = setTimeout(requestPreview, PREVIEW_DELAY_MS);
  };
  const motion = useMotion();
  const spellFx = useSpellFx();
  const sfx = useSfx();
  const quality = useQuality();
  const gmDice = useGmDice();
  const isGm = useGame((s) => s.me?.role === 'gm');
  return (
    <details className="dice-options">
      <summary title={t('diceOptions')}>
        <Icon name="dice" /> {t('diceOptions')}
      </summary>
      <div className="dice-options-panel">
        {isGm && (
          <label className="check" title={t('gmDiceHint')}>
            <input
              type="checkbox"
              checked={gmDice.on}
              onChange={(e) => gmDice.set(e.target.checked)}
              data-testid="gm-dice"
            />{' '}
            {t('gmDice')}
          </label>
        )}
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
        <label className="inline dice-size">
          {t('diceSize')}
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={size}
            disabled={!on}
            aria-valuetext={`${Math.round(size * 100)} %`}
            onChange={(e) => changeSize(Number(e.target.value))}
          />
        </label>
        <button type="button" className="secondary" disabled={!on} onClick={requestPreview}>
          <Icon name="dice" /> {t('dicePreview')}
        </button>
        <label className="check reduce-motion-toggle">
          <input type="checkbox" checked={motion.reduced} onChange={motion.toggle} />{' '}
          {t('reduceMotion')}
        </label>
        <label className="check" title={t('spellFxHint')}>
          <input
            type="checkbox"
            checked={spellFx.on && !motion.reduced}
            disabled={motion.reduced}
            onChange={spellFx.toggle}
          />{' '}
          {t('spellFxOn')}
        </label>
        <label className="inline" title={t('qualityHint')}>
          {t('quality')}
          <select
            value={quality.setting}
            onChange={(e) => quality.setSetting(e.target.value as QualitySetting)}
          >
            {QUALITY_SETTINGS.map((q) => (
              <option key={q} value={q}>
                {q === 'auto'
                  ? t('qualityAutoNow', { level: t(QUALITY_LABEL[quality.level]) })
                  : t(QUALITY_LABEL[q])}
              </option>
            ))}
          </select>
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

/** Echte Würfel lagen schon auf dem Tisch: keine Animation. */
export const rollsOnScreen = (m: Message): boolean =>
  !!m.roll && !m.roll.hand && m.roll.terms.some((x) => x.type === 'dice');

function diceOf(m: Message) {
  if (!rollsOnScreen(m)) return [];
  return (m.roll?.terms ?? []).flatMap((term) =>
    term.type === 'dice'
      ? term.rolls.filter((r) => r.kept).map((r) => ({ sides: term.sides, value: r.value }))
      : [],
  );
}

/** Farbe der eigenen Würfel (Spielerfarbe, SL violett). */
function ownColor(): string {
  const s = useGame.getState();
  const own = s.me?.playerId ? s.players[s.me.playerId] : undefined;
  return own?.color ?? (s.me?.role === 'gm' ? '#9b7ad1' : '#c9a24a');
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
        pauseQualityWatch(DICE_WATCH_PAUSE_MS);
        // Erst das Protokoll zeichnen lassen: three.js-Start und Simulation blockieren kurz den
        // Hauptthread (auf langsamen Geräten spürbar), der Wurf soll trotzdem sofort im Protokoll stehen.
        void afterPaint()
          .then(() => import('../lib/dice3d'))
          .then((mod) => {
            const { style, size } = useDice3D.getState();
            mod.playDice(el, dice, color, style, { onHits: diceHits }, size);
          })
          .catch(() => useDice3D.setState({ on: false }));
      }),
    [],
  );
  // Im Leerlauf vorwärmen (Bühne + Shader), damit der erste Wurf nicht ruckelt. Auch nach
  // Wechsel von Aussehen oder Einschalten.
  useEffect(() => {
    const warm = () => {
      const d = useDice3D.getState();
      const el = host.current;
      if (!d.on || !el) return;
      const idle =
        window.requestIdleCallback ?? ((cb: () => void) => setTimeout(cb, PREWARM_DELAY_MS));
      idle(() => {
        pauseQualityWatch(DICE_WATCH_PAUSE_MS);
        void import('../lib/dice3d')
          .then((mod) => mod.prewarmDice(el, ownColor(), useDice3D.getState().style))
          .catch(() => undefined);
      });
    };
    warm();
    return useDice3D.subscribe((d, prev) => {
      if (d.on !== prev.on || d.style !== prev.style) warm();
    });
  }, []);
  // Probewurf aus den Einstellungen: ein W20 in Spielerfarbe, nur auf diesem Gerät.
  useEffect(
    () =>
      useDice3D.subscribe((d, prev) => {
        const el = host.current;
        if (d.preview === prev.preview || !d.on || !el) return;
        const color = ownColor();
        const value = 1 + Math.floor(Math.random() * 20);
        pauseQualityWatch(DICE_WATCH_PAUSE_MS);
        void import('../lib/dice3d')
          .then((mod) => {
            if (mod.isPlaying()) return;
            mod.playDice(el, [{ sides: 20, value }], color, d.style, { onHits: diceHits }, d.size);
          })
          .catch(() => useDice3D.setState({ on: false }));
      }),
    [],
  );
  return <div className="dice3d-host" ref={host} aria-hidden="true" />;
}
