import type { SfxKind } from './sfxEvents';

/*
 * Alle Geräusche werden live mit der Web-Audio-API erzeugt: keine Dateien,
 * keine fremden Aufnahmen, keine Lizenzfragen (siehe assets/sounds/CREDITS.md).
 */

type Ctx = AudioContext;

let noiseBuf: AudioBuffer | null = null;
function noise(ctx: Ctx): AudioBuffer {
  if (noiseBuf && noiseBuf.sampleRate === ctx.sampleRate) return noiseBuf;
  const len = Math.floor(ctx.sampleRate * 0.8);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  noiseBuf = buf;
  return buf;
}

/** Hüllkurve: schneller Anstieg, exponentielles Abklingen. */
function env(
  ctx: Ctx,
  out: AudioNode,
  t: number,
  peak: number,
  attack: number,
  decay: number,
): GainNode {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  g.connect(out);
  return g;
}

function tone(
  ctx: Ctx,
  out: AudioNode,
  o: {
    t: number;
    freq: number;
    to?: number;
    type?: OscillatorType;
    peak: number;
    attack?: number;
    decay: number;
  },
): void {
  const osc = ctx.createOscillator();
  osc.type = o.type ?? 'sine';
  osc.frequency.setValueAtTime(o.freq, o.t);
  if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, o.t + (o.attack ?? 0.005) + o.decay);
  osc.connect(env(ctx, out, o.t, o.peak, o.attack ?? 0.005, o.decay));
  osc.start(o.t);
  osc.stop(o.t + (o.attack ?? 0.005) + o.decay + 0.05);
}

function burst(
  ctx: Ctx,
  out: AudioNode,
  o: {
    t: number;
    type: BiquadFilterType;
    freq: number;
    to?: number;
    q?: number;
    peak: number;
    attack?: number;
    decay: number;
  },
): void {
  const src = ctx.createBufferSource();
  src.buffer = noise(ctx);
  const f = ctx.createBiquadFilter();
  f.type = o.type;
  f.Q.value = o.q ?? 1;
  f.frequency.setValueAtTime(o.freq, o.t);
  if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, o.t + (o.attack ?? 0.002) + o.decay);
  src.connect(f).connect(env(ctx, out, o.t, o.peak, o.attack ?? 0.002, o.decay));
  src.start(o.t, Math.random() * 0.3);
  src.stop(o.t + (o.attack ?? 0.002) + o.decay + 0.05);
}

/** Würfel trifft Holztisch: harter Kunstharz-Klack, kurzes Nachklingen, dumpfer Tischkörper. */
function diceHit(ctx: Ctx, out: AudioNode, t: number, strength: number): void {
  const s = Math.max(0.15, Math.min(1, strength));
  // Anschlag: breitbandiger, heller Klack.
  burst(ctx, out, {
    t,
    type: 'highpass',
    freq: 1500,
    peak: 0.45 * s,
    attack: 0.0008,
    decay: 0.012,
  });
  // Würfelkörper: zwei Resonanzen, je Aufprall leicht anders.
  for (const base of [2600, 4100])
    burst(ctx, out, {
      t,
      type: 'bandpass',
      freq: base * (0.85 + Math.random() * 0.3),
      q: 7,
      peak: 0.55 * s,
      attack: 0.001,
      decay: 0.05,
    });
  // Kurzes, helles Nachklingen des Harzes.
  tone(ctx, out, {
    t,
    freq: 3000 + Math.random() * 1500,
    type: 'triangle',
    peak: 0.1 * s,
    attack: 0.001,
    decay: 0.07,
  });
  // Holztisch: tiefer, kurzer Plopp.
  tone(ctx, out, { t, freq: 170 + Math.random() * 50, to: 80, peak: 0.5 * s, decay: 0.08 });
}

const NOTE = (semi: number) => 440 * 2 ** (semi / 12);

const RECIPES: Record<SfxKind, (ctx: Ctx, out: AudioNode, t: number, strength: number) => void> = {
  diceHit,
  diceRattle(ctx, out, t) {
    // Ohne 3D-Würfel: kurzes Klappern, das ausläuft.
    let at = t;
    for (let i = 0; i < 7; i++) {
      diceHit(ctx, out, at, 1 - i * 0.12);
      at += 0.05 + Math.random() * 0.07 + i * 0.012;
    }
  },
  crit(ctx, out, t) {
    [3, 7, 10, 15].forEach((s, i) =>
      tone(ctx, out, { t: t + i * 0.07, freq: NOTE(s), type: 'triangle', peak: 0.22, decay: 0.6 }),
    );
    burst(ctx, out, {
      t: t + 0.2,
      type: 'highpass',
      freq: 6000,
      peak: 0.06,
      attack: 0.05,
      decay: 0.6,
    });
  },
  fumble(ctx, out, t) {
    [-14, -15, -16, -19].forEach((s, i) =>
      tone(ctx, out, {
        t: t + i * 0.16,
        freq: NOTE(s),
        to: i === 3 ? NOTE(-24) : undefined,
        type: 'sawtooth',
        peak: 0.13,
        attack: 0.02,
        decay: i === 3 ? 0.6 : 0.14,
      }),
    );
  },
  alert(ctx, out, t) {
    // Zwei Töne aufwärts: „du bist gemeint“, unterscheidbar von der Zugglocke.
    [12, 16].forEach((s, i) =>
      tone(ctx, out, { t: t + i * 0.14, freq: NOTE(s), type: 'triangle', peak: 0.2, decay: 0.35 }),
    );
  },
  turn(ctx, out, t) {
    // Kleine Glocke: Grundton plus unharmonische Obertöne.
    for (const [mul, peak] of [
      [1, 0.18],
      [2.76, 0.06],
      [5.4, 0.025],
    ] as const) {
      tone(ctx, out, { t, freq: NOTE(7) * mul, peak, decay: 1.1 });
    }
  },
  ping(ctx, out, t) {
    // Sonar: heller Doppelton, danach zwei leisere Echos wie die Wellenringe.
    tone(ctx, out, { t, freq: 1320, peak: 0.16, decay: 0.18 });
    tone(ctx, out, { t: t + 0.11, freq: 1760, peak: 0.12, decay: 0.25 });
    tone(ctx, out, { t: t + 0.32, freq: 1760, peak: 0.045, decay: 0.3 });
    tone(ctx, out, { t: t + 0.55, freq: 1760, peak: 0.018, decay: 0.35 });
  },
  damage(ctx, out, t) {
    tone(ctx, out, { t, freq: 140, to: 50, peak: 0.45, decay: 0.22 });
    burst(ctx, out, { t, type: 'lowpass', freq: 1200, to: 200, peak: 0.25, decay: 0.15 });
  },
  heal(ctx, out, t) {
    [0, 4, 7, 12].forEach((s, i) =>
      tone(ctx, out, { t: t + i * 0.05, freq: NOTE(s + 3), peak: 0.09, attack: 0.03, decay: 0.5 }),
    );
    burst(ctx, out, { t, type: 'highpass', freq: 7000, peak: 0.03, attack: 0.15, decay: 0.4 });
  },
  reveal(ctx, out, t) {
    burst(ctx, out, {
      t,
      type: 'bandpass',
      freq: 300,
      to: 2500,
      q: 0.8,
      peak: 0.35,
      attack: 0.25,
      decay: 0.45,
    });
  },
  conceal(ctx, out, t) {
    burst(ctx, out, {
      t,
      type: 'bandpass',
      freq: 2200,
      to: 250,
      q: 0.8,
      peak: 0.3,
      attack: 0.15,
      decay: 0.45,
    });
  },
  click(ctx, out, t) {
    // Satter, hölzerner Klick (wie ein Spielstein): Anschlag plus kurzer Körper.
    burst(ctx, out, {
      t,
      type: 'bandpass',
      freq: 2400,
      q: 3,
      peak: 0.22,
      attack: 0.0008,
      decay: 0.018,
    });
    tone(ctx, out, {
      t,
      freq: 520,
      to: 260,
      type: 'sine',
      peak: 0.16,
      attack: 0.001,
      decay: 0.035,
    });
  },
  spell(ctx, out, t) {
    // Aufsteigendes Rauschen (Wirken), heller Glanz und dumpfer Einschlag.
    burst(ctx, out, {
      t,
      type: 'bandpass',
      freq: 400,
      to: 3200,
      q: 1.2,
      peak: 0.3,
      attack: 0.18,
      decay: 0.2,
    });
    tone(ctx, out, {
      t: t + 0.05,
      freq: 880,
      to: 1760,
      type: 'triangle',
      peak: 0.05,
      attack: 0.1,
      decay: 0.35,
    });
    burst(ctx, out, {
      t: t + 0.2,
      type: 'lowpass',
      freq: 600,
      to: 120,
      peak: 0.45,
      attack: 0.005,
      decay: 0.45,
    });
    tone(ctx, out, { t: t + 0.2, freq: 90, to: 45, peak: 0.25, attack: 0.005, decay: 0.4 });
  },
  door(ctx, out, t) {
    // Knarzende Angel (gleitender Sägezahn) und dumpfer Holzanschlag am Ende.
    tone(ctx, out, {
      t,
      freq: 190,
      to: 260,
      type: 'sawtooth',
      peak: 0.035,
      attack: 0.08,
      decay: 0.3,
    });
    burst(ctx, out, {
      t,
      type: 'bandpass',
      freq: 900,
      to: 1400,
      q: 6,
      peak: 0.06,
      attack: 0.1,
      decay: 0.25,
    });
    burst(ctx, out, {
      t: t + 0.32,
      type: 'lowpass',
      freq: 400,
      peak: 0.3,
      attack: 0.002,
      decay: 0.12,
    });
    tone(ctx, out, { t: t + 0.32, freq: 110, to: 70, peak: 0.2, attack: 0.002, decay: 0.15 });
  },
};

/** Spielt ein Geräusch sofort (oder nach `delay` Sekunden) über `out`. */
export function synth(ctx: Ctx, out: AudioNode, kind: SfxKind, strength = 1, delay = 0): void {
  RECIPES[kind](ctx, out, ctx.currentTime + 0.005 + delay, strength);
}
