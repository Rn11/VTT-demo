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

/** Gedämpfte Eigenschwingung (Mode): Sinus mit sofortigem Anschlag und exponentiellem Abklingen. */
function mode(
  ctx: Ctx,
  out: AudioNode,
  t: number,
  freq: number,
  peak: number,
  decay: number,
): void {
  tone(ctx, out, { t, freq, peak, attack: 0.0015, decay });
}

const jitter = (v: number, spread: number) => v * (1 + (Math.random() * 2 - 1) * spread);

/** Kunstharz-Würfel: hohe, unharmonische Moden, kurz und hart. */
const DIE_RATIOS = [1, 1.47, 2.09, 2.56, 3.21] as const;
/** Holztisch: tiefer Körper, gibt dem Aufprall das „Tock“. */
const TABLE_MODES = [
  [110, 0.55, 0.11],
  [235, 0.38, 0.08],
  [520, 0.2, 0.05],
  [930, 0.1, 0.035],
] as const;

export type ContactKind = 'floor' | 'edge' | 'die';

/**
 * Würfelkontakt per Modalsynthese: Anschlag (Rauschimpuls) + Moden des Würfels
 * + bei Bodenkontakt Moden der Tischplatte. Jeder Schlag klingt leicht anders.
 */
export function diceContact(
  ctx: Ctx,
  out: AudioNode,
  t: number,
  strength: number,
  kind: ContactKind,
  pan = 0,
): void {
  const s = Math.max(0.08, Math.min(1, strength));
  const bus = ctx.createStereoPanner();
  bus.pan.value = Math.max(-1, Math.min(1, pan * 0.7));
  bus.connect(out);
  // Härtere Schläge klingen heller (Anschlagsfilter öffnet).
  burst(ctx, bus, {
    t,
    type: 'highpass',
    freq: 1200 + 2500 * s,
    peak: (kind === 'die' ? 0.55 : 0.45) * s,
    attack: 0.0005,
    decay: kind === 'die' ? 0.006 : 0.009,
  });
  const base = kind === 'die' ? jitter(4300, 0.18) : jitter(3400, 0.2);
  DIE_RATIOS.forEach((r, i) =>
    mode(ctx, bus, t, jitter(base * r, 0.03), (0.22 / (i + 1)) * s, jitter(0.05 - i * 0.007, 0.25)),
  );
  if (kind === 'die') return;
  const body = kind === 'edge' ? 0.45 : 1;
  for (const [f, a, d] of TABLE_MODES)
    mode(ctx, bus, t, jitter(f, 0.1), a * s * s * body, jitter(d, 0.2));
}

/** Würfel trifft Holztisch (ohne Ortsangabe). */
function diceHit(ctx: Ctx, out: AudioNode, t: number, strength: number): void {
  diceContact(ctx, out, t, strength, 'floor', Math.random() * 0.6 - 0.3);
}

const NOTE = (semi: number) => 440 * 2 ** (semi / 12);

const RECIPES: Record<SfxKind, (ctx: Ctx, out: AudioNode, t: number, strength: number) => void> = {
  diceHit,
  diceRattle(ctx, out, t) {
    // Ohne 3D-Würfel: kurzes Klappern, das ausläuft.
    // Ohne 3D-Würfel: Aufprall, Abpraller, zwei Würfel stoßen, Kanten beim Ausrollen.
    const pan = Math.random() * 0.8 - 0.4;
    const seq: [number, number, ContactKind][] = [
      [0, 1, 'floor'],
      [0.03, 0.55, 'die'],
      [0.16, 0.6, 'floor'],
      [0.27, 0.35, 'floor'],
      [0.33, 0.3, 'edge'],
      [0.39, 0.25, 'edge'],
      [0.44, 0.2, 'edge'],
      [0.5, 0.12, 'edge'],
    ];
    for (const [at, str, kind] of seq)
      diceContact(ctx, out, t + jitter(at, 0.15), jitter(str, 0.2), kind, pan);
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
    tone(ctx, out, { t, freq: 1320, peak: 0.16, decay: 0.18 });
    tone(ctx, out, { t: t + 0.11, freq: 1760, peak: 0.12, decay: 0.25 });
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
    // Holzknopf: kurzer Anschlag, heller Klick, kleiner Körper.
    burst(ctx, out, {
      t,
      type: 'bandpass',
      freq: jitter(3200, 0.08),
      q: 1.5,
      peak: 0.3,
      attack: 0.0005,
      decay: 0.008,
    });
    mode(ctx, out, t, jitter(1900, 0.04), 0.14, 0.018);
    mode(ctx, out, t, jitter(620, 0.05), 0.18, 0.03);
  },
};

/** Spielt ein Geräusch sofort (oder nach `delay` Sekunden) über `out`. */
export function synth(ctx: Ctx, out: AudioNode, kind: SfxKind, strength = 1, delay = 0): void {
  RECIPES[kind](ctx, out, ctx.currentTime + 0.005 + delay, strength);
}
