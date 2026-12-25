import { create } from 'zustand';
import { useSound } from './audio';
import { useGame } from './store';
import { rollDrama } from './rollDrama';
import { followsInMob } from './mob';
import { newRoll, sfxFor, type SfxKind } from './sfxEvents';
import { synth } from './sfxSynth';

const ON_KEY = 'vtt.sfx';
const VOL_KEY = 'vtt.sfxVolume';
const DEFAULT_VOLUME = 0.6;
/** Höchstens so viele gleichzeitige Würfelklacks (viele Würfel = sonst Krach). */
const MAX_HITS_PER_FRAME = 3;

function load<T>(key: string, parse: (v: string) => T | undefined, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : (parse(v) ?? fallback);
  } catch {
    return fallback;
  }
}

function save(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* gilt dann nur bis zum Neuladen */
  }
}

/** Lautstärke der Effekte × eigene Gesamtlautstärke (wie bei der Musik). */
export function effectiveGain(on: boolean, sfxVolume: number, master: number): number {
  return on ? Math.max(0, Math.min(1, sfxVolume)) * Math.max(0, Math.min(1, master)) : 0;
}

interface SfxState {
  on: boolean;
  volume: number;
  toggle(): void;
  setVolume(v: number): void;
}

/** Pro Gerät: Soundeffekte an/aus und eigene Lautstärke. */
export const useSfx = create<SfxState>((set, get) => ({
  on: load(ON_KEY, (v) => v === 'on', true),
  volume: load(
    VOL_KEY,
    (v) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : undefined;
    },
    DEFAULT_VOLUME,
  ),
  toggle() {
    const on = !get().on;
    save(ON_KEY, on ? 'on' : 'off');
    set({ on });
    if (on) unlock();
  },
  setVolume(volume) {
    save(VOL_KEY, String(volume));
    set({ volume });
  },
}));

let ctx: AudioContext | null = null;
let master: GainNode | null = null;

/** Browser erlauben Ton erst nach einer Eingabe: beim ersten Klick/Tastendruck freischalten. */
function unlock(): void {
  if (typeof AudioContext === 'undefined') return;
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    // Begrenzer: viele Würfel gleichzeitig dürfen laut sein, aber nicht übersteuern.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.knee.value = 4;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.12;
    master.connect(limiter).connect(ctx.destination);
  }
  if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
}

function gain(): number {
  const { on, volume } = useSfx.getState();
  return effectiveGain(on, volume, useSound.getState().volume);
}

/** Spielt ein Geräusch, falls erlaubt und freigeschaltet. Leise ignoriert sonst. */
export function sound(kind: SfxKind, strength = 1, delay = 0): void {
  const g = gain();
  if (!ctx || !master || ctx.state !== 'running' || g <= 0) return;
  master.gain.value = g;
  synth(ctx, master, kind, strength, delay);
}

/** Für die 3D-Würfel: Aufprall-Klacks eines Bildes bündeln. */
export function diceHits(count: number): void {
  for (let i = 0; i < Math.min(count, MAX_HITS_PER_FRAME); i++)
    sound('diceHit', 1 - i * 0.25, i * 0.012);
}

const CLICKABLE = 'button, summary, [role="tab"], [role="radio"], input[type="checkbox"]';
/** Ungefähre Dauer des Klapperns ohne 3D-Würfel, danach Krit/Patzer. */
const RATTLE_S = 0.55;
/** Bis die 3D-Würfel liegen; gleicher Zeitpunkt wie das Banner in `CritFlash`. */
const AFTER_DICE_S = 1.3;

let started = false;
/**
 * Einmal beim Betreten des Spieltischs aufrufen. `rollHandledBy3D` sagt, ob die
 * 3D-Würfel den Wurf abspielen (dann kommen Klacks von dort, synchron zum Aufprall).
 */
export function startSfx(rollHandledBy3D: () => boolean): () => void {
  if (started) return () => undefined;
  started = true;
  const onInput = () => unlock();
  const onClick = (e: MouseEvent) => {
    const el = e.target instanceof Element ? e.target.closest(CLICKABLE) : null;
    if (el && !(el as HTMLButtonElement).disabled) sound('click');
  };
  window.addEventListener('pointerdown', onInput, true);
  window.addEventListener('keydown', onInput, true);
  window.addEventListener('click', onClick, true);
  const unsub = useGame.subscribe((s, prev) => {
    for (const k of sfxFor(prev, s)) sound(k);
    const roll = newRoll(prev, s);
    if (!roll || s.me !== prev.me) return;
    const in3D = rollHandledBy3D();
    // Fester Wert (Zauber „Heilung“): nichts klappert.
    // Gruppenangriff: Die Würfel rollen nur einmal, ein kritischer Treffer klingt trotzdem.
    if (!in3D && !followsInMob(s.messages, roll) && roll.roll?.terms.some((x) => x.type === 'dice'))
      sound('diceRattle');
    const drama = rollDrama(roll);
    if (drama) sound(drama, 1, in3D ? AFTER_DICE_S : RATTLE_S);
  });
  return () => {
    unsub();
    window.removeEventListener('pointerdown', onInput, true);
    window.removeEventListener('keydown', onInput, true);
    window.removeEventListener('click', onClick, true);
    started = false;
  };
}
