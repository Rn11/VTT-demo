import { create } from 'zustand';
import { useSound } from './audio';
import { useGame } from './store';
import { rollDrama } from './rollDrama';
import { newRoll, sfxFor, thinHits, type SfxKind } from './sfxEvents';
import { diceContact, synth } from './sfxSynth';
import type { DiceHit } from './dice3d';

const ON_KEY = 'vtt.sfx';
const VOL_KEY = 'vtt.sfxVolume';
const DEFAULT_VOLUME = 0.8;
/** Ausgleich nach dem Kompressor, damit Effekte neben der Musik hörbar bleiben. */
const MAKEUP_GAIN = 1.5;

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
    // Kompressor: kräftige Klacks ohne Übersteuern, wenn viele Würfel gleichzeitig landen.
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 8;
    comp.ratio.value = 4;
    comp.attack.value = 0.002;
    comp.release.value = 0.12;
    const makeup = ctx.createGain();
    makeup.gain.value = MAKEUP_GAIN;
    master.connect(comp).connect(makeup).connect(ctx.destination);
  }
  if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
}

function gain(): number {
  const { on, volume } = useSfx.getState();
  return effectiveGain(on, volume, useSound.getState().volume);
}

/** Spielt ein Geräusch, falls erlaubt und freigeschaltet. Leise ignoriert sonst. */
export function sound(kind: SfxKind, strength = 1, delay = 0): void {
  const o = output();
  if (o) synth(o.ctx, o.out, kind, strength, delay);
}

/** Bereit zum Abspielen? Gibt Kontext und Ausgang zurück und setzt die Lautstärke. */
function output(): { ctx: AudioContext; out: GainNode } | null {
  const g = gain();
  if (!ctx || !master || ctx.state !== 'running' || g <= 0) return null;
  master.gain.value = g;
  return { ctx, out: master };
}

/** Für die 3D-Würfel: alle Kontakte eines Wurfs exakt zeitgleich zur Animation einplanen. */
export function scheduleDiceHits(hits: readonly DiceHit[]): void {
  const o = output();
  if (!o) return;
  const t0 = o.ctx.currentTime + 0.01;
  for (const h of thinHits(hits)) diceContact(o.ctx, o.out, t0 + h.at, h.strength, h.kind, h.pan);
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
    if (!in3D) sound('diceRattle');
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
