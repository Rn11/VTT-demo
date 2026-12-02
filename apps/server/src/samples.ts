import sharp from 'sharp';
import type { Db } from './db';
import { newId } from './db';
import { storeAsset } from './assets';

/*
 * Beispielinhalte, die komplett im Code erzeugt werden (keine fremden Bilder, keine Lizenzfragen).
 */

const GRID = 70;

/** Kleiner, fester Zufallsgenerator: die Beispielkarte sieht bei jedem Start gleich aus. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Rect = [x: number, y: number, w: number, h: number];

const ROOMS: Rect[] = [
  [1, 1, 5, 6],
  [9, 1, 5, 5],
  [15, 1, 4, 6],
  [1, 8, 4, 5],
  [9, 9, 10, 4],
];
const CORRIDORS: Rect[] = [
  [6, 4, 3, 1],
  [11, 6, 1, 3],
  [5, 9, 4, 1],
  [14, 3, 1, 1],
];

/** Steinplatten: jede Zelle leicht anders getönt, manche geteilt, mit Fugen und Rissen. */
function flagstones(rects: Rect[], rnd: () => number): string {
  const out: string[] = [];
  const stone = () => {
    const l = 60 + rnd() * 12;
    return `hsl(${32 + rnd() * 10} ${14 + rnd() * 10}% ${l}%)`;
  };
  for (const [rx, ry, rw, rh] of rects)
    for (let gx = rx; gx < rx + rw; gx++)
      for (let gy = ry; gy < ry + rh; gy++) {
        const x = gx * GRID;
        const y = gy * GRID;
        const split = rnd();
        const slabs: Rect[] =
          split < 0.25
            ? [
                [x, y, GRID / 2, GRID],
                [x + GRID / 2, y, GRID / 2, GRID],
              ]
            : split < 0.45
              ? [
                  [x, y, GRID, GRID / 2],
                  [x, y + GRID / 2, GRID, GRID / 2],
                ]
              : [[x, y, GRID, GRID]];
        for (const [sx, sy, sw, sh] of slabs)
          out.push(
            `<rect x="${sx + 2}" y="${sy + 2}" width="${sw - 4}" height="${sh - 4}" rx="4" fill="${stone()}"/>`,
            `<path d="M${sx + 4} ${sy + sh - 3} H${sx + sw - 3} V${sy + 4}" stroke="#000" stroke-opacity="0.18" stroke-width="2" fill="none"/>`,
          );
        if (rnd() < 0.18) {
          const cx = x + 10 + rnd() * 50;
          const cy = y + 10 + rnd() * 50;
          out.push(
            `<path d="M${cx} ${cy} l${8 + rnd() * 8} ${rnd() * 10 - 5} l${6 + rnd() * 8} ${rnd() * 12 - 2}" stroke="#4a3b2a" stroke-opacity="0.55" stroke-width="1.6" fill="none"/>`,
          );
        }
      }
  return out.join('');
}

/** Herumliegender Schutt an Wänden. */
function rubble(rnd: () => number, count: number): string {
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    const [rx, ry, rw, rh] = ROOMS[Math.floor(rnd() * ROOMS.length)]!;
    const side = rnd() < 0.5;
    const x = (rx + (side ? rnd() * rw : rnd() < 0.5 ? 0.12 : rw - 0.12)) * GRID;
    const y = (ry + (side ? (rnd() < 0.5 ? 0.12 : rh - 0.12) : rnd() * rh)) * GRID;
    const r = 3 + rnd() * 6;
    out.push(
      `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="${r.toFixed(1)}" ry="${(r * 0.75).toFixed(1)}" fill="hsl(30 8% ${38 + rnd() * 18}%)" stroke="#2a221a" stroke-width="1"/>`,
    );
  }
  return out.join('');
}

function door(x: number, y: number, vertical: boolean): string {
  const [w, h] = vertical ? [18, 50] : [50, 18];
  const px = vertical ? x * GRID - 9 : x * GRID + 10;
  const py = vertical ? y * GRID + 10 : y * GRID - 9;
  const planks = [1, 2]
    .map((i) =>
      vertical
        ? `<path d="M${px} ${py + (i * h) / 3} h${w}" stroke="#3b2412" stroke-width="2"/>`
        : `<path d="M${px + (i * w) / 3} ${py} v${h}" stroke="#3b2412" stroke-width="2"/>`,
    )
    .join('');
  const band = vertical
    ? `<rect x="${px + 4}" y="${py}" width="3" height="${h}" fill="#2b2b2b"/><rect x="${px + 11}" y="${py}" width="3" height="${h}" fill="#2b2b2b"/>`
    : `<rect x="${px}" y="${py + 4}" width="${w}" height="3" fill="#2b2b2b"/><rect x="${px}" y="${py + 11}" width="${w}" height="3" fill="#2b2b2b"/>`;
  return `<rect x="${px}" y="${py}" width="${w}" height="${h}" rx="2" fill="url(#wood)" stroke="#24150a" stroke-width="3"/>${planks}${band}`;
}

const pillar = (cx: number, cy: number) =>
  `<circle cx="${cx * GRID + 5}" cy="${cy * GRID + 6}" r="22" fill="#000" fill-opacity="0.35" filter="url(#soft)"/>` +
  `<circle cx="${cx * GRID}" cy="${cy * GRID}" r="20" fill="url(#pillar)" stroke="#2a231b" stroke-width="3"/>` +
  `<circle cx="${cx * GRID}" cy="${cy * GRID}" r="13" fill="none" stroke="#000" stroke-opacity="0.2" stroke-width="2"/>`;

/** Wandfackel mit warmem Lichtschein. */
const torch = (x: number, y: number) =>
  `<circle cx="${x * GRID}" cy="${y * GRID}" r="${GRID * 1.9}" fill="url(#glow)"/>` +
  `<circle cx="${x * GRID}" cy="${y * GRID}" r="7" fill="#3a2614" stroke="#120b05" stroke-width="2"/>` +
  `<circle cx="${x * GRID}" cy="${y * GRID}" r="4" fill="#ffd36b"/>`;

export function dungeonSvg(): string {
  const w = GRID * 20;
  const h = GRID * 14;
  const rnd = seeded(7);
  const all = [...ROOMS, ...CORRIDORS];
  const box = ([x, y, rw, rh]: Rect, extra = '') =>
    `<rect x="${x * GRID}" y="${y * GRID}" width="${rw * GRID}" height="${rh * GRID}" ${extra}/>`;
  const clip = all.map((r) => box(r)).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs>
    <filter id="rock" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="4" seed="3"/>
      <feColorMatrix values="0 0 0 0 0.16  0 0 0 0 0.13  0 0 0 0 0.1  0 0 0 0.9 0"/>
      <feComposite in2="SourceGraphic" operator="in"/>
    </filter>
    <filter id="grime" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.012 0.02" numOctaves="3" seed="9"/>
      <feColorMatrix values="0 0 0 0 0.2  0 0 0 0 0.15  0 0 0 0 0.08  0 0 0 -1.6 1.05"/>
    </filter>
    <filter id="soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="5"/></filter>
    <filter id="wallShade" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="9"/></filter>
    <clipPath id="floorClip">${clip}</clipPath>
    <linearGradient id="wood" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#a36a34"/><stop offset="1" stop-color="#5e3818"/></linearGradient>
    <radialGradient id="pillar" cx="0.38" cy="0.35" r="0.7"><stop offset="0" stop-color="#b3a68f"/><stop offset="1" stop-color="#5b5144"/></radialGradient>
    <radialGradient id="glow"><stop offset="0" stop-color="#ffb347" stop-opacity="0.42"/><stop offset="0.5" stop-color="#ff9a2e" stop-opacity="0.14"/><stop offset="1" stop-color="#ff8a00" stop-opacity="0"/></radialGradient>
    <radialGradient id="water" cx="0.45" cy="0.4"><stop offset="0" stop-color="#3f8fb0"/><stop offset="0.7" stop-color="#1d5470"/><stop offset="1" stop-color="#0d2c3d"/></radialGradient>
    <linearGradient id="lid" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8b8f95"/><stop offset="1" stop-color="#4a4f56"/></linearGradient>
  </defs>
  <rect width="${w}" height="${h}" fill="#1c1813"/>
  <rect width="${w}" height="${h}" fill="#fff" filter="url(#rock)"/>
  <g>${all.map((r) => box(r, 'fill="#000" fill-opacity="0.55" transform="translate(6 8)" filter="url(#soft)"')).join('')}</g>
  <g clip-path="url(#floorClip)">
    ${all.map((r) => box(r, 'fill="#8f7d62"')).join('')}
    ${flagstones(all, rnd)}
    <rect width="${w}" height="${h}" filter="url(#grime)" opacity="0.5"/>
    ${all.map((r) => box(r, 'fill="none" stroke="#000" stroke-opacity="0.6" stroke-width="26" filter="url(#wallShade)"')).join('')}
    <ellipse cx="${16.5 * GRID}" cy="${11 * GRID}" rx="${1.9 * GRID}" ry="${1.2 * GRID}" fill="#2a231b"/>
    <ellipse cx="${16.5 * GRID}" cy="${11 * GRID}" rx="${1.75 * GRID}" ry="${1.05 * GRID}" fill="url(#water)"/>
    ${[0.35, 0.6, 0.85].map((k) => `<ellipse cx="${16.3 * GRID}" cy="${10.8 * GRID}" rx="${1.4 * GRID * k}" ry="${0.8 * GRID * k}" fill="none" stroke="#bfe6f5" stroke-opacity="${0.35 - k * 0.25}" stroke-width="2"/>`).join('')}
    <ellipse cx="${15.9 * GRID}" cy="${10.6 * GRID}" rx="26" ry="8" fill="#fff" fill-opacity="0.18"/>
    ${torch(1.15, 3.5)}${torch(13.85, 1.15)}${torch(18.85, 4)}${torch(9.15, 11)}${torch(3, 12.85)}
    ${rubble(rnd, 46)}
  </g>
  <g fill="none" stroke-linejoin="round">
    ${ROOMS.map((r) => box(r, 'stroke="#14100c" stroke-width="16"')).join('')}
    ${ROOMS.map((r) => box(r, 'stroke="#5d5142" stroke-width="10"')).join('')}
    ${ROOMS.map((r) => box(r, 'stroke="#8a7a62" stroke-width="2" stroke-dasharray="22 6"')).join('')}
  </g>
  ${[
    [6, 4],
    [9, 4],
    [5, 9],
    [14, 3],
    [15, 3],
    [9, 9],
  ]
    .map(
      ([x, y]) =>
        `<rect x="${x! * GRID - 9}" y="${y! * GRID + 2}" width="18" height="${GRID - 4}" fill="#8f7d62"/>`,
    )
    .join('')}
  ${`<rect x="${11 * GRID + 2}" y="${6 * GRID - 9}" width="${GRID - 4}" height="18" fill="#8f7d62"/><rect x="${11 * GRID + 2}" y="${9 * GRID - 9}" width="${GRID - 4}" height="18" fill="#8f7d62"/>`}
  ${door(6, 4, true)}${door(9, 4, true)}${door(11, 6, false)}${door(5, 9, true)}${door(14, 3, true)}${door(15, 3, true)}
  ${pillar(11, 2.5)}${pillar(12.5, 2.5)}${pillar(11, 4.5)}${pillar(12.5, 4.5)}
  <g transform="translate(${2 * GRID} ${2 * GRID})">
    <rect x="4" y="6" width="${GRID}" height="${GRID * 0.62}" rx="4" fill="#000" fill-opacity="0.4" filter="url(#soft)"/>
    <rect width="${GRID}" height="${GRID * 0.62}" rx="5" fill="url(#wood)" stroke="#2a170a" stroke-width="3"/>
    <path d="M0 ${GRID * 0.22} h${GRID}" stroke="#2a170a" stroke-width="2"/>
    <rect x="10" y="0" width="6" height="${GRID * 0.62}" fill="#c9a24a"/><rect x="${GRID - 16}" y="0" width="6" height="${GRID * 0.62}" fill="#c9a24a"/>
    <rect x="${GRID / 2 - 6}" y="${GRID * 0.2}" width="12" height="12" rx="2" fill="#e3c56b" stroke="#5c4413" stroke-width="2"/>
  </g>
  <g transform="translate(${16 * GRID} ${2 * GRID})">
    <rect x="6" y="8" width="${2 * GRID}" height="${GRID}" rx="6" fill="#000" fill-opacity="0.45" filter="url(#soft)"/>
    <rect width="${2 * GRID}" height="${GRID}" rx="6" fill="url(#lid)" stroke="#23272c" stroke-width="4"/>
    <rect x="10" y="10" width="${2 * GRID - 20}" height="${GRID - 20}" rx="4" fill="none" stroke="#2f3439" stroke-width="2"/>
    <path d="M${GRID - 14} ${GRID / 2} h28 M${GRID} ${GRID / 2 - 14} v28" stroke="#c9a24a" stroke-width="4" stroke-linecap="round"/>
  </g>
</svg>`;
}

/** Hintergrund mit Lichtkegel, gemeinsam für alle Beispielfiguren. */
const portraitBg = (id: string, light: string, dark: string) =>
  `<radialGradient id="${id}" cx="0.4" cy="0.32" r="0.75"><stop offset="0" stop-color="${light}"/><stop offset="1" stop-color="${dark}"/></radialGradient>`;

export type SampleToken = 'hero' | 'monster' | 'npc' | 'dwarf' | 'skeleton';

export function tokenSvg(kind: SampleToken): string {
  const art = {
    // Ritterhelm mit Sehschlitz und Federbusch
    hero: `<defs>${portraitBg('bg', '#6f9be8', '#1c2f63')}
      <linearGradient id="steel" x1="0" x2="1"><stop offset="0" stop-color="#8d96a3"/><stop offset="0.45" stop-color="#eef2f6"/><stop offset="1" stop-color="#6b7480"/></linearGradient>
      <linearGradient id="plume" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e8505b"/><stop offset="1" stop-color="#8e1f2a"/></linearGradient></defs>
      <rect width="256" height="256" fill="url(#bg)"/>
      <path d="M128 18 C170 22 196 46 190 80 C168 70 150 72 136 84 C140 56 134 36 128 18 Z" fill="url(#plume)"/>
      <path d="M128 60 C78 60 62 104 64 150 L68 206 C92 222 164 222 188 206 L192 150 C194 104 178 60 128 60 Z" fill="url(#steel)" stroke="#2b2f36" stroke-width="5"/>
      <path d="M128 62 L128 214" stroke="#5c6470" stroke-width="5"/>
      <rect x="78" y="128" width="100" height="16" rx="7" fill="#15181d"/>
      <path d="M92 168 h12 M92 182 h12 M152 168 h12 M152 182 h12" stroke="#2b2f36" stroke-width="5" stroke-linecap="round"/>
      <path d="M84 96 C96 80 112 74 122 74" stroke="#ffffff" stroke-opacity="0.6" stroke-width="6" fill="none" stroke-linecap="round"/>`,
    // Lauernde Seeschlange, die aus dem Wasser auftaucht (glühendes Auge, Reißzähne)
    monster: `<defs>
  ${portraitBg('bg', '#1f4a52', '#050c0f')}
  <linearGradient id="skinS" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5f8a6a"/><stop offset="0.55" stop-color="#2f5240"/><stop offset="1" stop-color="#132a20"/></linearGradient>
  <linearGradient id="belly" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c9c08a"/><stop offset="1" stop-color="#6d6a44"/></linearGradient>
  <radialGradient id="eye"><stop offset="0" stop-color="#fffbc2"/><stop offset="0.5" stop-color="#d8ff4a"/><stop offset="1" stop-color="#3f8f12"/></radialGradient>
  <radialGradient id="glow"><stop offset="0" stop-color="#d8ff4a" stop-opacity="0.55"/><stop offset="1" stop-color="#d8ff4a" stop-opacity="0"/></radialGradient>
  <linearGradient id="water" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2c6f7d" stop-opacity="0.9"/><stop offset="1" stop-color="#061418"/></linearGradient>
  <linearGradient id="fin" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8a2f2a"/><stop offset="1" stop-color="#3a0f0d"/></linearGradient>
</defs>
      <rect width="256" height="256" fill="url(#bg)"/>
      <g transform="translate(-24 26)"><path d="M60 250 C52 196 66 150 100 118 C126 94 150 84 172 70" fill="none" stroke="#0a1712" stroke-width="58" stroke-linecap="round"/>
<path d="M60 250 C52 196 66 150 100 118 C126 94 150 84 172 70" fill="none" stroke="url(#skinS)" stroke-width="50" stroke-linecap="round"/>
<path d="M44 236 C42 200 50 168 72 140" fill="none" stroke="url(#belly)" stroke-width="12" stroke-linecap="round" opacity="0.8"/>
<path d="M86 104 l-12 -26 l20 16 l-2 -30 l18 24 l4 -30 l14 28 l10 -26 l6 30" fill="url(#fin)" stroke="#1d0605" stroke-width="3" stroke-linejoin="round"/>
<path d="M120 60 C150 34 206 36 226 62 C236 76 232 92 216 100 L176 112 C150 118 124 104 116 88 C112 78 112 68 120 60 Z" fill="url(#skinS)" stroke="#07120d" stroke-width="5" stroke-linejoin="round"/>
<path d="M150 104 L214 98 C222 112 214 128 196 132 C176 136 158 126 150 112 Z" fill="#3a1412" stroke="#07120d" stroke-width="5" stroke-linejoin="round"/>
<path d="M160 106 l5 11 l5 -10 l6 12 l5 -12 l6 11 l5 -12 l6 10 l5 -11" fill="none" stroke="#f1ead0" stroke-width="4" stroke-linejoin="round"/>
<path d="M168 128 l4 -9 l5 8 l5 -9 l5 8 l5 -9" fill="none" stroke="#f1ead0" stroke-width="3.5" stroke-linejoin="round"/>
<circle cx="170" cy="66" r="26" fill="url(#glow)"/>
<path d="M152 68 C160 54 182 52 190 64 C182 76 162 78 152 68 Z" fill="url(#eye)" stroke="#07120d" stroke-width="3"/>
<ellipse cx="171" cy="65" rx="3" ry="9" fill="#0b1a05"/>
<path d="M146 56 C160 44 184 42 198 54" fill="none" stroke="#07120d" stroke-width="6" stroke-linecap="round"/>
<path d="M128 70 C134 62 142 60 148 62" fill="none" stroke="#9fc2a0" stroke-opacity="0.5" stroke-width="4" stroke-linecap="round"/>
<g fill="#9fc2a0" fill-opacity="0.22">
  <path d="M96 150 a8 6 0 0 1 16 0 a8 6 0 0 1 -16 0z"/><path d="M80 176 a8 6 0 0 1 16 0 a8 6 0 0 1 -16 0z"/><path d="M110 128 a8 6 0 0 1 16 0 a8 6 0 0 1 -16 0z"/><path d="M72 204 a8 6 0 0 1 16 0 a8 6 0 0 1 -16 0z"/>
</g></g>
      <path d="M0 214 C40 204 80 222 128 212 C176 202 216 220 256 210 L256 256 L0 256 Z" fill="url(#water)"/>
<path d="M14 214 C44 206 74 220 104 212 M150 208 C180 200 214 216 244 208" fill="none" stroke="#bfe6f5" stroke-opacity="0.55" stroke-width="3" stroke-linecap="round"/>
<path d="M200 132 C202 146 198 160 202 176" fill="none" stroke="#7fc6d6" stroke-opacity="0.6" stroke-width="3" stroke-linecap="round"/>
<circle cx="203" cy="186" r="3" fill="#7fc6d6" fill-opacity="0.7"/>`,
    // Händlerin mit Kapuze und Halstuch
    npc: `<defs>${portraitBg('bg', '#5fbf86', '#123d27')}
      <linearGradient id="hood" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9a6a3c"/><stop offset="1" stop-color="#4a2c14"/></linearGradient>
      <radialGradient id="skin" cx="0.45" cy="0.4"><stop offset="0" stop-color="#ffe2c4"/><stop offset="1" stop-color="#d9a27a"/></radialGradient></defs>
      <rect width="256" height="256" fill="url(#bg)"/>
      <path d="M128 34 C70 34 46 92 50 150 C52 196 40 222 34 256 L222 256 C216 222 204 196 206 150 C210 92 186 34 128 34 Z" fill="url(#hood)" stroke="#2c1808" stroke-width="5"/>
      <ellipse cx="128" cy="134" rx="46" ry="54" fill="url(#skin)" stroke="#7a4a2a" stroke-width="3"/>
      <path d="M84 116 C96 84 160 84 172 116 C156 100 100 100 84 116 Z" fill="#3a2010"/>
      <ellipse cx="110" cy="134" rx="5" ry="6" fill="#2b1b10"/><ellipse cx="146" cy="134" rx="5" ry="6" fill="#2b1b10"/>
      <path d="M112 160 Q128 172 144 160" stroke="#8a3d2a" stroke-width="5" fill="none" stroke-linecap="round"/>
      <circle cx="100" cy="152" r="7" fill="#f09080" fill-opacity="0.45"/><circle cx="156" cy="152" r="7" fill="#f09080" fill-opacity="0.45"/>
      <path d="M70 200 C100 184 156 184 186 200 L192 256 L64 256 Z" fill="#c9a24a" stroke="#6b5320" stroke-width="4"/>
      <circle cx="128" cy="214" r="9" fill="#2e8b57" stroke="#e8d48a" stroke-width="3"/>`,
    // Zwerg mit Nasenschutz-Helm und geflochtenem Bart
    dwarf: `<defs>${portraitBg('bg', '#e0a24a', '#4a2408')}
      <linearGradient id="iron" x1="0" x2="1"><stop offset="0" stop-color="#5b6068"/><stop offset="0.45" stop-color="#c9ced6"/><stop offset="1" stop-color="#4a4f57"/></linearGradient>
      <linearGradient id="beard" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d0743a"/><stop offset="1" stop-color="#7a3512"/></linearGradient>
      <radialGradient id="skin" cx="0.45" cy="0.4"><stop offset="0" stop-color="#f6cfa8"/><stop offset="1" stop-color="#c98b62"/></radialGradient></defs>
      <rect width="256" height="256" fill="url(#bg)"/>
      <ellipse cx="128" cy="128" rx="56" ry="50" fill="url(#skin)" stroke="#6b3a1e" stroke-width="3"/>
      <path d="M66 112 C66 58 190 58 190 112 L190 122 L66 122 Z" fill="url(#iron)" stroke="#23262b" stroke-width="5"/>
      <rect x="62" y="112" width="132" height="14" rx="5" fill="#8a6a2a" stroke="#23262b" stroke-width="4"/>
      <path d="M128 60 V100" stroke="#e9edf2" stroke-opacity="0.6" stroke-width="5" stroke-linecap="round"/>
      <path d="M121 124 h14 l-2 34 h-10 Z" fill="url(#iron)" stroke="#23262b" stroke-width="3"/>
      <ellipse cx="104" cy="140" rx="5" ry="5" fill="#1d120a"/><ellipse cx="152" cy="140" rx="5" ry="5" fill="#1d120a"/>
      <path d="M72 150 C80 168 98 164 110 160 Q128 166 146 160 C158 164 176 168 184 150 C192 196 166 236 128 244 C90 236 64 196 72 150 Z" fill="url(#beard)" stroke="#4a1e08" stroke-width="4"/>
      <path d="M128 176 V236 M106 182 C104 204 108 220 114 232 M150 182 C152 204 148 220 142 232" stroke="#4a1e08" stroke-width="3" fill="none"/>
      <rect x="120" y="214" width="16" height="9" rx="2" fill="#c9a24a" stroke="#5c4413" stroke-width="2"/>`,
    // Skelett mit leeren, schwach glühenden Augenhöhlen
    skeleton: `<defs>${portraitBg('bg', '#4d6f7a', '#0d1a1f')}
      <radialGradient id="bone" cx="0.42" cy="0.35" r="0.75"><stop offset="0" stop-color="#f7f1df"/><stop offset="1" stop-color="#a99d80"/></radialGradient>
      <radialGradient id="eye"><stop offset="0" stop-color="#9ff2ff"/><stop offset="0.35" stop-color="#2fb7d6"/><stop offset="1" stop-color="#05090b"/></radialGradient></defs>
      <rect width="256" height="256" fill="url(#bg)"/>
      <path d="M128 40 C76 40 52 80 56 124 C58 148 70 160 82 168 L84 196 C100 212 156 212 172 196 L174 168 C186 160 198 148 200 124 C204 80 180 40 128 40 Z" fill="url(#bone)" stroke="#3c3526" stroke-width="5"/>
      <path d="M78 128 C78 104 120 104 118 130 C116 152 80 152 78 128 Z" fill="url(#eye)"/>
      <path d="M178 128 C178 104 136 104 138 130 C140 152 176 152 178 128 Z" fill="url(#eye)"/>
      <path d="M128 148 L118 172 H138 Z" fill="#2a2419"/>
      <path d="M92 186 H164 M100 180 V198 M114 180 V202 M128 180 V203 M142 180 V202 M156 180 V198" stroke="#3c3526" stroke-width="4" stroke-linecap="round"/>
      <path d="M150 58 C166 66 174 78 176 92" stroke="#fffaf0" stroke-opacity="0.7" stroke-width="6" fill="none" stroke-linecap="round"/>
      <path d="M96 60 l10 18 l-6 12" stroke="#5d5440" stroke-width="2.5" fill="none"/>`,
  }[kind];
  // Gemeinsamer Feinschliff: leichte Körnung, Abdunklung zum Rand.
  const finish = `<defs><filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="4"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0.35 0"/></filter>
    <radialGradient id="vignette" cx="0.5" cy="0.45" r="0.62"><stop offset="0.6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.55"/></radialGradient></defs>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">${finish}${art}<rect width="256" height="256" filter="url(#grain)" opacity="0.5"/><rect width="256" height="256" fill="url(#vignette)"/></svg>`;
}

const png = (svg: string) => sharp(Buffer.from(svg)).png().toBuffer();

export async function createSampleContent(
  db: Db,
  dataDir: string,
  adventureId: string,
): Promise<void> {
  const map = await storeAsset(db, dataDir, {
    adventureId,
    name: 'Beispiel-Gewölbe',
    mime: 'image/png',
    buffer: await png(dungeonSvg()),
  });
  const hero = await storeAsset(db, dataDir, {
    adventureId,
    name: 'Beispiel-Held',
    mime: 'image/png',
    buffer: await png(tokenSvg('hero')),
  });
  const monster = await storeAsset(db, dataDir, {
    adventureId,
    name: 'Beispiel-Monster',
    mime: 'image/png',
    buffer: await png(tokenSvg('monster')),
  });
  const npc = await storeAsset(db, dataDir, {
    adventureId,
    name: 'Beispiel-Händlerin',
    mime: 'image/png',
    buffer: await png(tokenSvg('npc')),
  });
  const dwarf = await storeAsset(db, dataDir, {
    adventureId,
    name: 'Beispiel-Zwerg',
    mime: 'image/png',
    buffer: await png(tokenSvg('dwarf')),
  });
  const skeleton = await storeAsset(db, dataDir, {
    adventureId,
    name: 'Beispiel-Skelett',
    mime: 'image/png',
    buffer: await png(tokenSvg('skeleton')),
  });

  const sceneId = newId();
  db.prepare(
    'INSERT INTO scenes (id, adventure_id, name, map_asset_id, map_width, map_height, grid_size, grid_visible, sort) VALUES (?, ?, ?, ?, ?, ?, ?, 1, 0)',
  ).run(
    sceneId,
    adventureId,
    'Das alte Gewölbe',
    map.id,
    map.width ?? GRID * 20,
    map.height ?? GRID * 14,
    GRID,
  );
  db.prepare('UPDATE adventures SET active_scene_id = ? WHERE id = ?').run(sceneId, adventureId);

  const token = (
    name: string,
    assetId: string,
    color: string,
    cx: number,
    cy: number,
    hidden: boolean,
  ) =>
    db
      .prepare(
        'INSERT INTO tokens (id, adventure_id, scene_id, name, asset_id, color, x, y, size, hidden, owner_player_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, NULL)',
      )
      .run(
        newId(),
        adventureId,
        sceneId,
        name,
        assetId,
        color,
        (cx + 0.5) * GRID,
        (cy + 0.5) * GRID,
        hidden ? 1 : 0,
      );
  token('Heldin', hero.id, '#3b6fd8', 3, 3, false);
  token('Zwerg', dwarf.id, '#d08a2e', 4, 4, false);
  token('Händlerin', npc.id, '#2e8b57', 11, 3, false);
  token('Skelett', skeleton.id, '#5d6d7e', 12, 11, false);
  token('Lauerndes Ungeheuer', monster.id, '#c0392b', 16, 10, true);

  const now = Date.now();
  db.prepare(
    'INSERT INTO handouts (id, adventure_id, title, body, asset_id, visibility, updated_at) VALUES (?, ?, ?, ?, NULL, ?, ?)',
  ).run(
    newId(),
    adventureId,
    'Ein zerknitterter Brief',
    'Wer dies liest: Meidet das Wasserbecken im Süden. Etwas wohnt darin.\n\n– E.',
    'none',
    now,
  );
  db.prepare(
    'INSERT INTO notes (id, adventure_id, title, body, scene_id, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
  ).run(
    newId(),
    adventureId,
    'Was hier passiert',
    'Die Händlerin verkauft Fackeln und Seil. Im Wasserbecken lauert ein Ungeheuer (versteckte Figur). Den Brief erst aufdecken, wenn die Gruppe die Truhe im ersten Raum öffnet.',
    sceneId,
    now,
  );
}
