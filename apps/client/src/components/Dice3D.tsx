import { useEffect, useRef } from 'react';
import { create } from 'zustand';
import type { Message } from '@vtt/shared';
import { useGame } from '../lib/store';
import { t } from '../i18n';

const KEY = 'vtt.dice3d';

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
export const useDice3D = create<{ on: boolean; toggle(): void }>((set, get) => ({
  on: initial(),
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

export function Dice3DToggle() {
  const { on, toggle } = useDice3D();
  return (
    <label className="check" title={t('dice3dHint')}>
      <input type="checkbox" checked={on} onChange={toggle} /> {t('dice3d')}
    </label>
  );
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
        void import('../lib/dice3d')
          .then((mod) => mod.playDice(el, dice, color))
          .catch(() => useDice3D.setState({ on: false }));
      }),
    [],
  );
  return <div className="dice3d-host" ref={host} aria-hidden="true" />;
}
