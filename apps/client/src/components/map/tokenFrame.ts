import { FillGradient, type Graphics } from 'pixi.js';
import type { Ring } from '../../lib/tokenRing';
import { HP_ARC, hpColor, hpNotches, hpPatternColor } from './tokenArt';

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
 * Fassung: dunkle Außenkante, Metallring mit Verlauf, Lichtkante oben links und
 * Farbband (breit bei Besitzer/Haltung, sonst fein in Figurenfarbe). Ausgewählt: Gold plus eine schmale helle Kante.
 */
export function drawFrame(
  g: Graphics,
  r: number,
  rim: number,
  ring: Ring,
  selected: boolean,
  /** Haltung zusätzlich als Muster zeigen (Lesbarkeit). */
  patterns = false,
): void {
  const { bronze, gold } = gradients();
  const mid = r - rim / 2;
  const inner = r - rim;
  const band = ring.strong ? Math.max(2.5, rim * 0.7) : Math.max(1, rim * 0.2);
  g.clear();
  g.circle(0, 0, r + 0.5)
    .stroke({ width: 1.5, color: 0x0b0805, alpha: 0.8 })
    .circle(0, 0, mid)
    .stroke({ width: rim, fill: selected ? gold : bronze })
    // Lichtkante oben links.
    .moveTo(Math.cos(Math.PI * 1.08) * (r - 0.6), Math.sin(Math.PI * 1.08) * (r - 0.6))
    .arc(0, 0, r - 0.6, Math.PI * 1.08, Math.PI * 1.62)
    .stroke({ width: Math.max(0.8, rim * 0.15), color: 0xfff6dc, alpha: 0.55, cap: 'round' })
    // Farbband und Innenkante.
    .circle(0, 0, inner + band / 2)
    .stroke({ width: band, color: ring.color, alpha: ring.strong ? 1 : 0.9 })
    .circle(0, 0, inner - 0.25)
    .stroke({ width: 1, color: 0x000000, alpha: 0.5 });
  if (patterns && ring.stance) drawStanceMarks(g, r, ring.color, ring.stance);
  if (selected)
    g.circle(0, 0, r + Math.max(1.5, rim * 0.45)).stroke({
      width: Math.max(1, rim * 0.3),
      color: GOLD,
      alpha: 0.95,
    });
}

const MARK_COLOR = 0x0b0805;
/** Breite des Musterbands zum Radius: deutlich breiter als das Farbband, sonst verschwimmt das Muster. */
const MARK_BAND = 0.2;
/** Zeichen rund um den Ring. */
const MARK_COUNT = 16;

/** Haltung als Form: Freund Punkte, neutral Striche, Feind Zacken nach innen. */
function drawStanceMarks(
  g: Graphics,
  r: number,
  color: string,
  stance: NonNullable<Ring['stance']>,
): void {
  const band = Math.max(5, r * MARK_BAND);
  const mid = r - band / 2;
  g.circle(0, 0, mid).stroke({ width: band, color });
  const half = Math.PI / MARK_COUNT;
  const at = (a: number, rad: number) => [Math.cos(a) * rad, Math.sin(a) * rad] as const;
  for (let i = 0; i < MARK_COUNT; i++) {
    const a = (i + 0.5) * 2 * half;
    if (stance === 'friend') g.circle(...at(a, mid), band * 0.3).fill(MARK_COLOR);
    else if (stance === 'neutral')
      g.moveTo(...at(a - half * 0.5, mid))
        .arc(0, 0, mid, a - half * 0.5, a + half * 0.5)
        .stroke({ width: band, color: MARK_COLOR, cap: 'butt' });
    else
      g.poly([...at(a - half * 0.8, r), ...at(a + half * 0.8, r), ...at(a, r - band)]).fill(
        MARK_COLOR,
      );
  }
  g.circle(0, 0, r - band).stroke({ width: 1, color: MARK_COLOR });
}

/** Farbe für temporäre LP (kühles Blau, hebt sich vom LP-Verlauf ab). */
const TEMP_HP_COLOR = 0x7cc4ff;
/** Im Muster-Modus ist Blau schon die LP-Farbe. */
const TEMP_HP_PATTERN_COLOR = 0xffffff;

/**
 * LP als Bogen auf der Fassung (oben): ersetzt dort das Metall, ragt also nicht über die
 * Figur hinaus. Dunkle Rinne, farbige Füllung; temporäre LP als hellblaue Außenkante.
 */
export function drawHpArc(
  g: Graphics,
  r: number,
  rim: number,
  share: number | null,
  /** Temporäre LP im Verhältnis zum Maximum (0 = keine). */
  tempShare = 0,
  /** Farbenblind-taugliche Farben und Kerben (Lesbarkeit). */
  patterns = false,
): void {
  g.clear();
  if (share === null) return;
  const radius = r - rim / 2;
  const width = rim + 1;
  const { start, end } = HP_ARC;
  const arc = (rad: number, from: number, to: number, w: number, color: number, alpha = 1) =>
    g
      .moveTo(Math.cos(from) * rad, Math.sin(from) * rad)
      .arc(0, 0, rad, from, to)
      .stroke({ width: w, color, alpha, cap: 'butt' });
  arc(radius, start, end, width, 0x0d0a07, 0.9);
  const s = Math.max(0, Math.min(1, share));
  if (s > 0) {
    const to = start + (end - start) * s;
    arc(radius, start, to, width - 1.5, patterns ? hpPatternColor(s) : hpColor(s));
    // Glanz an der Außenkante.
    arc(radius + width * 0.22, start, to, Math.max(0.6, width * 0.18), 0xffffff, 0.28);
    if (patterns)
      for (const a of hpNotches(s))
        g.moveTo(Math.cos(a) * (radius - width / 2), Math.sin(a) * (radius - width / 2))
          .lineTo(Math.cos(a) * (radius + width / 2), Math.sin(a) * (radius + width / 2))
          .stroke({ width: Math.max(1, r * 0.03), color: MARK_COLOR });
  }
  const temp = Math.max(0, Math.min(1, tempShare));
  if (temp > 0) {
    // Schmale Außenspur: so viel Schaden fangen die temporären LP ab.
    const w = Math.max(1, width * 0.32);
    const color = patterns ? TEMP_HP_PATTERN_COLOR : TEMP_HP_COLOR;
    arc(radius + (width - w) / 2, start, start + (end - start) * temp, w, color);
  }
}
