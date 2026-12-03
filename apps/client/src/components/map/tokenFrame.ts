import { FillGradient, type Graphics } from 'pixi.js';
import { HP_ARC, hpColor } from './tokenArt';

/*
 * Zeichnet die Figuren-Fassung: Metallring mit Verlauf, Schattierung über dem Bild,
 * Auswahl-Schein und LP-Bogen. Verläufe sind im lokalen Raum (0–1) und werden geteilt.
 */

export const GOLD = 0xebcf86;

type Stop = [offset: number, color: string];

const linear = (stops: Stop[]) =>
  new FillGradient({
    type: 'linear',
    start: { x: 0.15, y: 0 },
    end: { x: 0.85, y: 1 },
    colorStops: stops.map(([offset, color]) => ({ offset, color })),
    textureSpace: 'local',
  });

let shared: ReturnType<typeof createGradients> | null = null;

function createGradients() {
  return {
    /** Gealterte Bronze: hell oben links, dunkel unten rechts. */
    bronze: linear([
      [0, '#f4dc9a'],
      [0.28, '#b88f45'],
      [0.55, '#6e4f22'],
      [0.8, '#a37c3c'],
      [1, '#3b2a12'],
    ]),
    /** Poliertes Gold für ausgewählte Figuren. */
    gold: linear([
      [0, '#fff6d2'],
      [0.3, '#f0cf78'],
      [0.6, '#a9802f'],
      [0.82, '#e9c96e'],
      [1, '#5a4110'],
    ]),
  };
}

function gradients() {
  shared ??= createGradients();
  return shared;
}

/** Ringbreite der Fassung zum Radius. */
export const rimWidth = (r: number): number => Math.max(2.5, r * 0.1);

/** Weicher Schatten nach rechts unten (mehrere Lagen statt Unschärfe-Filter). */
export function drawShadow(g: Graphics, r: number): void {
  g.clear();
  for (const [grow, alpha] of [
    [1.12, 0.06],
    [1.06, 0.1],
    [1.0, 0.14],
    [0.94, 0.16],
  ] as const)
    g.circle(r * 0.07, r * 0.12, r * grow).fill({ color: 0x000000, alpha });
}

/** Innenschatten (Bild wirkt eingelassen) und Glanz wie auf gewölbtem Glas. */
export function drawShade(g: Graphics, inner: number): void {
  g.clear();
  const band = inner * 0.2;
  const steps = 6;
  for (let i = 0; i < steps; i++) {
    const t = i / steps;
    g.circle(0, 0, inner - band * t - band / steps / 2).stroke({
      width: band / steps + 0.5,
      color: 0x000000,
      alpha: 0.42 * (1 - t) ** 2,
    });
  }
  for (const [k, alpha] of [
    [1, 0.05],
    [0.75, 0.05],
    [0.5, 0.05],
  ] as const)
    g.ellipse(-inner * 0.16, -inner * 0.46, inner * 0.6 * k, inner * 0.34 * k).fill({
      color: 0xfff6e0,
      alpha,
    });
}

/**
 * Fassung: dunkle Außenkante, Metallring mit Verlauf, Lichtkante oben links,
 * Farbband (Besitzer/Figur) und feine Innenkante.
 */
export function drawFrame(
  g: Graphics,
  r: number,
  rim: number,
  accent: string,
  selected: boolean,
): void {
  const { bronze, gold } = gradients();
  const mid = r - rim / 2;
  const inner = r - rim;
  g.clear();
  if (selected)
    for (const [grow, alpha] of [
      [3.2, 0.08],
      [2.4, 0.14],
      [1.6, 0.22],
    ] as const)
      g.circle(0, 0, r + rim * grow * 0.5).stroke({ width: rim * grow * 0.6, color: GOLD, alpha });
  g.circle(0, 0, r + 0.75)
    .stroke({ width: 2, color: 0x0b0805, alpha: 0.85 })
    .circle(0, 0, mid)
    .stroke({ width: rim, fill: selected ? gold : bronze })
    // Gravur: zwei feine Rillen im Metall.
    .circle(0, 0, mid + rim * 0.28)
    .stroke({ width: Math.max(0.6, rim * 0.08), color: 0x000000, alpha: 0.35 })
    .circle(0, 0, mid - rim * 0.28)
    .stroke({ width: Math.max(0.6, rim * 0.08), color: 0xfff4d0, alpha: 0.25 })
    // Lichtkante oben links.
    .moveTo(Math.cos(Math.PI * 1.08) * (r - 0.6), Math.sin(Math.PI * 1.08) * (r - 0.6))
    .arc(0, 0, r - 0.6, Math.PI * 1.08, Math.PI * 1.62)
    .stroke({ width: Math.max(0.8, rim * 0.18), color: 0xfff6dc, alpha: 0.7, cap: 'round' })
    // Farbband und Innenkante.
    .circle(0, 0, inner + Math.max(0.75, rim * 0.12))
    .stroke({ width: Math.max(1.25, rim * 0.28), color: accent })
    .circle(0, 0, inner - 0.25)
    .stroke({ width: 1, color: 0x000000, alpha: 0.6 });
  if (selected)
    g.circle(0, 0, r + rim * 0.55).stroke({ width: Math.max(1, rim * 0.22), color: 0xfff1c0 });
}

/** Bogenmitte, -breite und Radius des LP-Bogens über der Figur. */
export function hpArcGeometry(r: number, rim: number): { radius: number; width: number } {
  const width = Math.max(3.5, r * 0.12);
  return { radius: r + rim * 0.35 + width * 0.9, width };
}

/** Farbe des Bogens für temporäre LP (kühles Blau, hebt sich vom LP-Verlauf ab). */
const TEMP_HP_COLOR = 0x7cc4ff;

/** LP als Bogen über der Figur: dunkle Rinne, farbige Füllung, Glanz und Viertel-Marken. */
export function drawHpArc(
  g: Graphics,
  r: number,
  rim: number,
  share: number | null,
  /** Temporäre LP im Verhältnis zum Maximum (0 = keine). */
  tempShare = 0,
): void {
  g.clear();
  if (share === null) return;
  const { radius, width } = hpArcGeometry(r, rim);
  const { start, end } = HP_ARC;
  const arc = (from: number, to: number, w: number, color: number, alpha = 1) =>
    g
      .moveTo(Math.cos(from) * radius, Math.sin(from) * radius)
      .arc(0, 0, radius, from, to)
      .stroke({ width: w, color, alpha, cap: 'round' });
  arc(start, end, width + 3, 0xd9b66a, 0.55);
  arc(start, end, width + 1.2, 0x0d0a07, 0.92);
  const s = Math.max(0, Math.min(1, share));
  if (s > 0) {
    const to = start + (end - start) * s;
    arc(start, to, width * 0.78, hpColor(s));
    const shine = radius + width * 0.18;
    g.moveTo(Math.cos(start) * shine, Math.sin(start) * shine)
      .arc(0, 0, shine, start, to)
      .stroke({ width: width * 0.22, color: 0xffffff, alpha: 0.3, cap: 'round' });
  }
  for (const q of [0.25, 0.5, 0.75]) {
    const a = start + (end - start) * q;
    const a0 = radius - width * 0.45;
    const a1 = radius + width * 0.45;
    g.moveTo(Math.cos(a) * a0, Math.sin(a) * a0)
      .lineTo(Math.cos(a) * a1, Math.sin(a) * a1)
      .stroke({ width: 1, color: 0x000000, alpha: 0.45 });
  }
  const temp = Math.max(0, Math.min(1, tempShare));
  if (temp > 0) {
    // Schmaler Zusatzbogen außen: so viel Schaden fangen die temporären LP ab.
    const outer = radius + width * 0.62;
    g.moveTo(Math.cos(start) * outer, Math.sin(start) * outer)
      .arc(0, 0, outer, start, start + (end - start) * temp)
      .stroke({ width: width * 0.38, color: TEMP_HP_COLOR, alpha: 0.95, cap: 'round' });
  }
}
