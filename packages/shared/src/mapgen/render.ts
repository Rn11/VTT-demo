import {
  LAYOUT_CELL,
  TILE_LIST,
  disguiseSecrets,
  isSolid,
  seededRandom,
  tileAt,
  tileKind,
  type MapLayout,
  type TileKind,
} from './layout';
import { PROP_UNDER, propDefs, propSvg } from './props';
import { isBuilt, softLayers } from './soft';

/*
 * Kartenbild aus einem Bauplan als SVG (Server rastert per sharp, der Baukasten zeigt es direkt).
 * Bodenarten als Muster (je Art ein <pattern>), Kanten mit Schatten, darüber die Einrichtung.
 * Türen selbst zeichnet die Karte (DoorLayer), hier nur die Türpfosten.
 */

const S = LAYOUT_CELL;
const n = (v: number): string => (Math.round(v * 10) / 10).toString();

/** Muster-Kachel: 2×2 Felder groß, damit sich das Muster nicht je Feld wiederholt. */
const P = S * 2;

type Rnd = () => number;

function pattern(id: string, base: string, body: string): string {
  return `<pattern id="t-${id}" width="${P}" height="${P}" patternUnits="userSpaceOnUse"><rect width="${P}" height="${P}" fill="${base}"/>${body}</pattern>`;
}

function dots(rnd: Rnd, count: number, color: () => string, rMin: number, rMax: number): string {
  let out = '';
  for (let i = 0; i < count; i++)
    out += `<circle cx="${n(rnd() * P)}" cy="${n(rnd() * P)}" r="${n(rMin + rnd() * (rMax - rMin))}" fill="${color()}"/>`;
  return out;
}

const TILE_PATTERNS: Record<TileKind, (rnd: Rnd) => string> = {
  rock: (rnd) =>
    pattern(
      'rock',
      '#2b2622',
      dots(rnd, 26, () => `hsl(28 8% ${14 + rnd() * 10}%)`, 6, 22) +
        `<path d="M10 30 l22 8 l14 -6 M80 90 l18 14 l20 -4 M40 110 l12 -10" stroke="#16120f" stroke-width="2" fill="none"/>`,
    ),
  wall: (rnd) => {
    let b = '';
    for (let row = 0; row < 8; row++) {
      const y = row * 17.5;
      const off = row % 2 ? 17.5 : 0;
      for (let x = -off; x < P; x += 35)
        b += `<rect x="${n(x + 1)}" y="${n(y + 1)}" width="33" height="15.5" rx="2" fill="hsl(30 6% ${30 + rnd() * 10}%)"/>`;
    }
    return pattern('wall', '#1d1a17', b);
  },
  forest: (rnd) => {
    let b = '';
    for (let i = 0; i < 9; i++) {
      const cx = rnd() * P;
      const cy = rnd() * P;
      const r = 22 + rnd() * 18;
      b += `<circle cx="${n(cx + 4)}" cy="${n(cy + 5)}" r="${n(r)}" fill="#0c1a0c" fill-opacity="0.6"/><circle cx="${n(cx)}" cy="${n(cy)}" r="${n(r)}" fill="hsl(${105 + rnd() * 25} 35% ${18 + rnd() * 10}%)"/><circle cx="${n(cx - r * 0.3)}" cy="${n(cy - r * 0.3)}" r="${n(r * 0.45)}" fill="#fff" fill-opacity="0.06"/>`;
    }
    return pattern('forest', '#142614', b);
  },
  stone: (rnd) => {
    let b = '';
    for (const [x, y, w, h] of [
      [0, 0, 70, 70],
      [70, 0, 35, 70],
      [105, 0, 35, 70],
      [0, 70, 70, 35],
      [0, 105, 70, 35],
      [70, 70, 70, 70],
    ] as const)
      b += `<rect x="${x + 2}" y="${y + 2}" width="${w - 4}" height="${h - 4}" rx="4" fill="hsl(${32 + rnd() * 10} ${12 + rnd() * 8}% ${55 + rnd() * 12}%)"/><path d="M${x + 4} ${y + h - 3} H${x + w - 3} V${y + 4}" stroke="#000" stroke-opacity="0.18" stroke-width="2" fill="none"/>`;
    b += `<path d="M84 90 l10 4 l8 10 M20 20 l12 -2" stroke="#4a3b2a" stroke-opacity="0.5" stroke-width="1.5" fill="none"/>`;
    return pattern('stone', '#3a332b', b);
  },
  wood: (rnd) => {
    let b = '';
    for (let i = 0; i < 8; i++) {
      const y = i * 17.5;
      const cut = 20 + rnd() * 100;
      b += `<rect x="0" y="${n(y + 0.5)}" width="${P}" height="16.5" fill="hsl(${26 + rnd() * 6} ${42 + rnd() * 10}% ${32 + rnd() * 8}%)"/><path d="M${n(cut)} ${n(y)} v17.5 M0 ${n(y + 6 + rnd() * 6)} q35 ${n(rnd() * 4 - 2)} 70 0 t70 0" stroke="#2a1608" stroke-opacity="0.35" stroke-width="1.2" fill="none"/>`;
    }
    return pattern('wood', '#2a1709', b);
  },
  cave: (rnd) =>
    pattern(
      'cave',
      '#5a5047',
      dots(rnd, 40, () => `hsl(30 ${8 + rnd() * 6}% ${30 + rnd() * 18}%)`, 3, 14) +
        dots(rnd, 30, () => '#2a241f', 1, 2.5),
    ),
  grass: (rnd) => {
    let b = dots(rnd, 18, () => `hsl(${90 + rnd() * 20} 35% ${30 + rnd() * 8}%)`, 10, 24);
    for (let i = 0; i < 60; i++) {
      const x = rnd() * P;
      const y = rnd() * P;
      b += `<path d="M${n(x)} ${n(y)} l${n(rnd() * 4 - 2)} -${n(4 + rnd() * 5)}" stroke="hsl(${85 + rnd() * 30} 45% ${38 + rnd() * 15}%)" stroke-width="1.4"/>`;
    }
    return pattern('grass', '#3f6b2c', b);
  },
  dirt: (rnd) =>
    pattern(
      'dirt',
      '#7a5c3c',
      dots(rnd, 20, () => `hsl(30 ${30 + rnd() * 10}% ${34 + rnd() * 12}%)`, 8, 22) +
        dots(rnd, 30, () => `hsl(30 10% ${45 + rnd() * 20}%)`, 1.2, 3),
    ),
  cobble: (rnd) => {
    let b = '';
    for (let y = 0; y < P; y += 20)
      for (let x = (y / 20) % 2 ? -10 : 0; x < P; x += 20)
        b += `<ellipse cx="${n(x + 10 + rnd() * 2)}" cy="${n(y + 10 + rnd() * 2)}" rx="${n(8 + rnd() * 1.5)}" ry="${n(7.5 + rnd() * 1.5)}" fill="hsl(${30 + rnd() * 15} 6% ${42 + rnd() * 14}%)"/>`;
    return pattern('cobble', '#2c2925', b);
  },
  sand: (rnd) =>
    pattern(
      'sand',
      '#d9c08c',
      dots(rnd, 16, () => `hsl(42 ${45 + rnd() * 10}% ${70 + rnd() * 10}%)`, 10, 26) +
        dots(rnd, 50, () => `hsl(35 30% ${50 + rnd() * 20}%)`, 0.8, 1.8),
    ),
  water: (rnd) => {
    let b = '';
    for (let i = 0; i < 10; i++) {
      const x = rnd() * P;
      const y = rnd() * P;
      b += `<path d="M${n(x)} ${n(y)} q8 -5 16 0 t16 0" stroke="#bfe6ff" stroke-opacity="0.35" stroke-width="1.6" fill="none"/>`;
    }
    return pattern('water', '#2d6f95', dots(rnd, 10, () => '#235d80', 12, 26) + b);
  },
  carpet: () =>
    pattern(
      'carpet',
      '#7d1f22',
      `<path d="M70 8 L132 70 L70 132 L8 70 Z" fill="none" stroke="#c9a04a" stroke-opacity="0.55" stroke-width="3"/><path d="M70 40 L100 70 L70 100 L40 70 Z" fill="#5a1418"/><circle cx="70" cy="70" r="6" fill="#c9a04a" fill-opacity="0.7"/>`,
    ),
};

/** Felder je Bodenart als Pfad aus Zeilenstücken (`kindAt` null = Feld auslassen). */
function tilePaths(l: MapLayout, kindAt: (x: number, y: number) => TileKind | null): string {
  const runs = new Map<TileKind, string[]>();
  for (let y = 0; y < l.h; y++) {
    let x = 0;
    while (x < l.w) {
      const k = kindAt(x, y);
      let e = x + 1;
      while (e < l.w && kindAt(e, y) === k) e++;
      if (!k) {
        x = e;
        continue;
      }
      const list = runs.get(k) ?? [];
      list.push(`M${x * S} ${y * S}h${(e - x) * S}v${S}h${-(e - x) * S}z`);
      runs.set(k, list);
      x = e;
    }
  }
  let out = '';
  for (const k of TILE_LIST) {
    const d = runs.get(k);
    if (d) out += `<path d="${d.join('')}" fill="url(#t-${k})"/>`;
  }
  return out;
}

/** Kanten (Strecken) zwischen Feldern, für die `edge(a, b)` gilt. */
function edges(
  l: MapLayout,
  edge: (a: TileKind, b: TileKind) => boolean,
): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  for (let y = 0; y < l.h; y++)
    for (let x = 0; x < l.w; x++) {
      const a = tileAt(l, x, y)!;
      const r = tileAt(l, x + 1, y);
      const d = tileAt(l, x, y + 1);
      if (r && (edge(a, r) || edge(r, a))) out.push([(x + 1) * S, y * S, (x + 1) * S, (y + 1) * S]);
      if (d && (edge(a, d) || edge(d, a))) out.push([x * S, (y + 1) * S, (x + 1) * S, (y + 1) * S]);
    }
  return out;
}

const segPath = (segs: [number, number, number, number][]): string =>
  segs.map(([a, b, c, d]) => `M${a} ${b}L${c} ${d}`).join('');

/** Harte Kanten: Mauer an begehbarem Boden, Fels an gebautem Boden (Naturkanten macht soft.ts). */
function edgeLayers(l: MapLayout): string {
  const hard = (a: TileKind, b: TileKind) =>
    !isSolid(b) && (a === 'wall' || (a === 'rock' && isBuilt(b)));
  const hardP = segPath(edges(l, hard));
  if (!hardP) return '';
  return (
    `<path d="${hardP}" stroke="#000" stroke-opacity="0.55" stroke-width="22" fill="none" filter="url(#m-soft)" stroke-linecap="square"/>` +
    `<path d="${hardP}" stroke="#15110d" stroke-width="8" fill="none" stroke-linecap="square"/>` +
    `<path d="${hardP}" stroke="#6b6258" stroke-width="3" fill="none" stroke-linecap="square"/>`
  );
}

/** Türpfosten an beiden Enden jeder Tür. */
function doorFrames(l: MapLayout): string {
  let out = '';
  for (const d of l.doors) {
    const ends =
      d.d === 'h'
        ? [
            [d.x * S, (d.y + 0.5) * S],
            [(d.x + 1) * S, (d.y + 0.5) * S],
          ]
        : [
            [(d.x + 0.5) * S, d.y * S],
            [(d.x + 0.5) * S, (d.y + 1) * S],
          ];
    for (const [x, y] of ends)
      out += `<rect x="${n(x! - 6)}" y="${n(y! - 6)}" width="12" height="12" rx="2" fill="#4a4038" stroke="#15110d" stroke-width="2"/>`;
  }
  return out;
}

/** Ganzes Kartenbild als SVG-Text (Größe w·70 × h·70 Pixel). */
export function renderLayoutSvg(layout: MapLayout): string {
  const l = disguiseSecrets(layout);
  const rnd = seededRandom(l.seed);
  const W = l.w * S;
  const H = l.h * S;
  const soft = softLayers(l);
  const used = new Set<TileKind>([...[...new Set(l.tiles)].map(tileKind), ...soft.kinds]);
  const patterns = TILE_LIST.filter((k) => used.has(k))
    .map((k) => TILE_PATTERNS[k](seededRandom(l.seed + k.length * 977 + k.charCodeAt(0))))
    .join('');
  const under = l.props.filter((p) => PROP_UNDER.has(p.k));
  const over = l.props.filter((p) => !PROP_UNDER.has(p.k));
  const props = [...under, ...over].map((p) => propSvg(p, rnd)).join('');
  const base = tilePaths(l, soft.base);
  const built = tilePaths(l, (x, y) => {
    const k = tileAt(l, x, y)!;
    return isBuilt(k) ? k : null;
  });
  const defs =
    soft.defs +
    `<filter id="m-soft" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="6"/></filter>` +
    `<filter id="m-noise" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.012" numOctaves="3" seed="${l.seed % 1000}"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0.5 -0.1"/></filter>` +
    `<radialGradient id="m-vignette" cx="0.5" cy="0.5" r="0.75"><stop offset="0.65" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.35"/></radialGradient>`;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">` +
    `<defs>${defs}${patterns}${propDefs()}</defs>` +
    base +
    soft.ground +
    built +
    soft.canopy +
    `<rect width="${W}" height="${H}" filter="url(#m-noise)"/>` +
    edgeLayers(l) +
    doorFrames(l) +
    props +
    `<rect width="${W}" height="${H}" fill="url(#m-vignette)"/>` +
    `</svg>`
  );
}
