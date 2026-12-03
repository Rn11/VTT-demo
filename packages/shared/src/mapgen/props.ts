import { LAYOUT_CELL, type Prop, type PropKind } from './layout';
import {
  type Drawn,
  boulder,
  bones,
  bush,
  campfire,
  fountain,
  n,
  statue,
  tree,
  well,
} from './props-nature';
import {
  boat,
  bridge,
  cauldron,
  coffin,
  crystals,
  log,
  mushrooms,
  reeds,
  rubble,
  stump,
  tent,
  throne,
  web,
} from './props-extra';

/**
 * SVG-Zeichnungen der Einrichtung (Draufsicht, Battle-Map-Stil). Alle ids in `propDefs()`
 * beginnen mit `p-`, damit sie sich nicht mit Boden-Defs beißen.
 */

/** Ungefährer Durchmesser in Feldern (Trefferprüfung im Map-Builder). */
export const PROP_FOOTPRINT: Record<PropKind, number> = {
  table: 0.8,
  chair: 0.4,
  barrel: 0.65,
  crate: 0.7,
  chest: 0.8,
  bed: 2,
  shelf: 1,
  pillar: 0.7,
  torch: 0.3,
  campfire: 0.9,
  tree: 1.6,
  bush: 0.9,
  boulder: 0.8,
  statue: 0.85,
  well: 1,
  stairs: 1,
  altar: 1.2,
  bones: 0.8,
  rug: 3,
  fountain: 2,
  bridge: 1,
  boat: 1.6,
  tent: 1.6,
  log: 1.4,
  stump: 0.6,
  mushrooms: 0.6,
  reeds: 0.7,
  rubble: 0.8,
  coffin: 1.5,
  throne: 0.9,
  cauldron: 0.8,
  web: 1.1,
  crystals: 0.7,
};

/** Objekte, die unter allen anderen liegen (vor ihnen gezeichnet). */
export const PROP_UNDER: ReadonlySet<PropKind> = new Set<PropKind>([
  'rug',
  'bridge',
  'web',
  'reeds',
  'mushrooms',
]);

const lin = (id: string, a: string, b: string, x2 = 1, y2 = 1): string =>
  `<linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="${y2}"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
const rad = (id: string, a: string, b: string): string =>
  `<radialGradient id="${id}" cx="0.38" cy="0.35" r="0.75"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></radialGradient>`;

export function propDefs(): string {
  return (
    `<filter id="p-shadow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="4"/></filter>` +
    lin('p-wood', '#a36a34', '#5e3818') +
    lin('p-crate', '#c09058', '#7a5428') +
    rad('p-top', '#bd8448', '#6b4220') +
    rad('p-barrel', '#9a6233', '#4d2e14') +
    lin('p-metal', '#5b6068', '#c9ced6', 1, 0) +
    rad('p-stone', '#b3a68f', '#5b5144') +
    rad('p-rock', '#9e978a', '#4a463f') +
    rad('p-marble', '#f0ebe0', '#8d877a') +
    rad('p-leaf', '#7fb052', '#3a6b2c') +
    rad('p-leafD', '#4f8a3a', '#1e4220') +
    rad('p-bone', '#f7f1df', '#a99d80') +
    lin('p-cloth', '#9a3434', '#5a1a1a') +
    `<linearGradient id="p-shine" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.22"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>` +
    `<radialGradient id="p-glow"><stop offset="0" stop-color="#ffb347" stop-opacity="0.45"/><stop offset="0.5" stop-color="#ff9a2e" stop-opacity="0.15"/><stop offset="1" stop-color="#ff8a00" stop-opacity="0"/></radialGradient>` +
    `<radialGradient id="p-fire"><stop offset="0" stop-color="#fff6c0"/><stop offset="0.45" stop-color="#ffb02e"/><stop offset="1" stop-color="#c2380c"/></radialGradient>` +
    `<radialGradient id="p-water" cx="0.45" cy="0.4"><stop offset="0" stop-color="#4aa0c2"/><stop offset="0.7" stop-color="#1f5d7a"/><stop offset="1" stop-color="#0f3346"/></radialGradient>` +
    `<radialGradient id="p-deep" cx="0.45" cy="0.4"><stop offset="0" stop-color="#1b4a60"/><stop offset="1" stop-color="#040d12"/></radialGradient>` +
    `<pattern id="p-weave" width="14" height="14" patternUnits="userSpaceOnUse"><rect width="14" height="14" fill="#7a2430"/><path d="M7 1 L13 7 L7 13 L1 7 Z" fill="#932f3a"/><path d="M7 4 L10 7 L7 10 L4 7 Z" fill="#c99a45" opacity="0.55"/></pattern>`
  );
}

const STROKE = 'stroke="#24150a" stroke-width="1.5"';

function table(rnd: () => number): Drawn {
  const R = LAYOUT_CELL * 0.4;
  const grain = [-14, -4, 7, 16]
    .map(
      (y) =>
        `M${n(-Math.sqrt(R * R - y * y) + 3)} ${y} q12 ${n((rnd() - 0.5) * 6)} ${n(2 * Math.sqrt(R * R - y * y) - 6)} 0`,
    )
    .join('');
  const mx = n((rnd() - 0.5) * 22);
  const my = n((rnd() - 0.5) * 22);
  return {
    sh: `<circle r="${R}"/>`,
    body:
      `<circle r="${R}" fill="url(#p-top)" stroke="#3b2412" stroke-width="2.5"/>` +
      `<path d="${grain}" fill="none" stroke="#4a2a12" stroke-width="1" opacity="0.4"/>` +
      `<circle r="${R - 4}" fill="none" stroke="#000" stroke-width="1.5" opacity="0.15"/>` +
      `<circle cx="${mx}" cy="${my}" r="4.5" fill="#d8d0c0" stroke="#6b6253" stroke-width="1.2"/><circle cx="${mx}" cy="${my}" r="2.5" fill="#7a4a1c"/>`,
  };
}

function chair(): Drawn {
  return {
    sh: `<rect x="-13" y="-15" width="26" height="28" rx="3"/>`,
    body:
      `<rect x="-12" y="-9" width="24" height="21" rx="3" fill="url(#p-wood)" ${STROKE}/>` +
      `<rect x="-8" y="-5" width="16" height="13" rx="2" fill="#7a2430" opacity="0.85"/>` +
      `<rect x="-14" y="-15" width="28" height="7" rx="2.5" fill="#5e3818" ${STROKE}/>`,
  };
}

function barrel(): Drawn {
  const R = LAYOUT_CELL * 0.32;
  const planks = [-10, -5, 0, 5, 10]
    .map((x) => {
      const h = n(Math.sqrt(16 * 16 - x * x));
      return `M${x} ${-h} V${h}`;
    })
    .join('');
  return {
    sh: `<circle r="${n(R)}"/>`,
    body:
      `<circle r="${n(R)}" fill="url(#p-barrel)" stroke="#24150a" stroke-width="2"/>` +
      `<circle r="${n(R - 2.5)}" fill="none" stroke="#2f3135" stroke-width="3.5"/>` +
      `<circle r="${n(R - 1.8)}" fill="none" stroke="#9aa0a8" stroke-width="0.8" opacity="0.6"/>` +
      `<circle r="16" fill="#7a4a22" stroke="#3b2412" stroke-width="1.5"/>` +
      `<path d="${planks}" stroke="#3b2412" stroke-width="1" opacity="0.6"/>` +
      `<circle r="11" fill="none" stroke="#2b2b2b" stroke-width="1.5" opacity="0.7"/>` +
      `<circle cx="7" cy="-6" r="2" fill="#24150a"/>`,
  };
}

function crate(): Drawn {
  const h = 24;
  return {
    sh: `<rect x="${-h}" y="${-h}" width="${2 * h}" height="${2 * h}"/>`,
    body:
      `<rect x="${-h}" y="${-h}" width="${2 * h}" height="${2 * h}" rx="2" fill="url(#p-crate)" stroke="#3b2412" stroke-width="2"/>` +
      `<path d="M-16 -8 H16 M-16 0 H16 M-16 8 H16" stroke="#5a3a18" stroke-width="1" opacity="0.6"/>` +
      `<rect x="-20" y="-20" width="40" height="40" fill="none" stroke="#6b4220" stroke-width="5"/>` +
      `<path d="M-18 18 L18 -18" stroke="#6b4220" stroke-width="5" stroke-linecap="round"/>` +
      `<g fill="#2b2b2b">${[-20, 20].flatMap((x) => [-20, 20].map((y) => `<circle cx="${x}" cy="${y}" r="1.6"/>`)).join('')}</g>`,
  };
}

function chest(): Drawn {
  return {
    sh: `<rect x="-28" y="-18" width="56" height="36" rx="4"/>`,
    body:
      `<rect x="-28" y="-18" width="56" height="36" rx="5" fill="url(#p-wood)" stroke="#24150a" stroke-width="2"/>` +
      `<rect x="-26" y="-16" width="52" height="16" rx="4" fill="url(#p-shine)"/>` +
      `<path d="M-26 -6 H26 M-26 6 H26" stroke="#3b2412" stroke-width="1" opacity="0.5"/>` +
      `<rect x="-20" y="-18" width="5" height="36" fill="url(#p-metal)" stroke="#2b2b2b" stroke-width="0.8"/>` +
      `<rect x="15" y="-18" width="5" height="36" fill="url(#p-metal)" stroke="#2b2b2b" stroke-width="0.8"/>` +
      `<rect x="-5" y="13" width="10" height="9" rx="1.5" fill="#d9b44a" stroke="#6b5214" stroke-width="1.2"/>` +
      `<circle cx="0" cy="17" r="1.5" fill="#2b2b2b"/>`,
  };
}

function bed(): Drawn {
  const w = 30;
  const h = 66;
  return {
    sh: `<rect x="${-w}" y="${-h}" width="${2 * w}" height="${2 * h}" rx="4"/>`,
    body:
      `<rect x="${-w}" y="${-h}" width="${2 * w}" height="${2 * h}" rx="4" fill="url(#p-wood)" stroke="#24150a" stroke-width="2"/>` +
      `<rect x="-26" y="-60" width="52" height="122" rx="3" fill="#e9e2d0"/>` +
      `<rect x="${-w}" y="${-h}" width="${2 * w}" height="7" rx="3" fill="#4a2a12"/>` +
      `<rect x="-20" y="-56" width="40" height="17" rx="7" fill="#f6f2e8" stroke="#c9bfa8" stroke-width="1.5"/>` +
      `<path d="M-14 -48 q14 4 28 0" stroke="#d7cdb6" stroke-width="1" fill="none"/>` +
      `<rect x="-27" y="-32" width="54" height="94" rx="3" fill="url(#p-cloth)" stroke="#3d0f0f" stroke-width="1.5"/>` +
      `<rect x="-27" y="-32" width="54" height="10" rx="3" fill="#e9e2d0" opacity="0.9"/>` +
      `<path d="M-21 -16 H21 M-21 52 H21" stroke="#d6a84a" stroke-width="2" opacity="0.8"/>` +
      `<path d="M-10 0 q10 6 20 0 M-14 24 q14 5 28 0" stroke="#3d0f0f" stroke-width="1.2" fill="none" opacity="0.5"/>`,
  };
}

const BOOKS = ['#7a2430', '#2f4f7a', '#3e6b3a', '#a0782e', '#5a3a6b', '#8a4a20', '#2a5a5a'];

function shelf(rnd: () => number): Drawn {
  let x = -31;
  let books = '';
  while (x < 29) {
    const bw = Math.min(4 + rnd() * 4, 31 - x);
    const depth = 13 + rnd() * 5;
    const col = BOOKS[Math.floor(rnd() * BOOKS.length)];
    books += `<rect x="${n(x)}" y="${n(10 - depth)}" width="${n(bw - 0.6)}" height="${n(depth)}" fill="${col}"/>`;
    x += bw;
  }
  return {
    sh: `<rect x="-35" y="-14" width="70" height="28"/>`,
    body:
      `<rect x="-35" y="-14" width="70" height="28" rx="2" fill="url(#p-wood)" stroke="#24150a" stroke-width="2"/>` +
      `<rect x="-32" y="-11" width="64" height="22" fill="#2a1a0c"/>` +
      `<g stroke="#000" stroke-opacity="0.35" stroke-width="0.6">${books}</g>` +
      `<rect x="-32" y="-11" width="64" height="4" fill="#000" opacity="0.25"/>`,
  };
}

function pillar(): Drawn {
  return {
    sh: `<circle r="25"/>`,
    body:
      `<rect x="-25" y="-25" width="50" height="50" rx="3" fill="#6d6253" stroke="#2a231b" stroke-width="2"/>` +
      `<rect x="-21" y="-21" width="42" height="42" rx="2" fill="none" stroke="#000" stroke-width="1" opacity="0.25"/>` +
      `<circle r="20" fill="url(#p-stone)" stroke="#2a231b" stroke-width="2.5"/>` +
      `<circle r="13" fill="none" stroke="#000" stroke-width="2" opacity="0.18"/>` +
      `<path d="M-6 -15 a16 16 0 0 1 12 -1" stroke="#fff" stroke-width="2" opacity="0.25" fill="none"/>`,
  };
}

function torch(): Drawn {
  return {
    sh: '',
    body:
      `<circle r="${n(LAYOUT_CELL * 1.8)}" fill="url(#p-glow)"/>` +
      `<rect x="-3" y="-16" width="6" height="12" fill="url(#p-metal)" stroke="#1a1a1a" stroke-width="1"/>` +
      `<rect x="-8" y="-19" width="16" height="4" rx="1" fill="#2b2b2b"/>` +
      `<circle r="7" fill="#3a2614" stroke="#120b05" stroke-width="2"/>` +
      `<circle r="5.5" fill="url(#p-fire)"/><circle cx="-1" cy="-1" r="2" fill="#fff6c8"/>`,
  };
}

function stairs(): Drawn {
  const steps = 6;
  const sh = 70 / steps;
  let out = '';
  for (let i = 0; i < steps; i++) {
    const t = i / (steps - 1);
    const c = (a: number, b: number) => Math.round(a + (b - a) * t);
    const col = `rgb(${c(160, 36)},${c(150, 31)},${c(132, 26)})`;
    const y = n(-35 + i * sh);
    out += `<rect x="-30" y="${y}" width="60" height="${n(sh)}" fill="${col}"/><path d="M-30 ${n(y + sh)} H30" stroke="#000" stroke-width="1.5" opacity="0.45"/>`;
  }
  return {
    sh: '',
    body:
      out +
      `<rect x="-35" y="-35" width="5" height="70" fill="#4a4238" stroke="#2a231b" stroke-width="1"/>` +
      `<rect x="30" y="-35" width="5" height="70" fill="#4a4238" stroke="#2a231b" stroke-width="1"/>` +
      `<rect x="-30" y="10" width="60" height="25" fill="#000" opacity="0.25"/>`,
  };
}

function altar(): Drawn {
  const candle = (x: number) =>
    `<circle cx="${x}" cy="0" r="22" fill="url(#p-glow)"/><circle cx="${x}" cy="0" r="4" fill="#efe6cc" stroke="#8c826a" stroke-width="1"/><circle cx="${x}" cy="0" r="1.8" fill="#ffcf4a"/>`;
  return {
    sh: `<rect x="-42" y="-21" width="84" height="42" rx="3"/>`,
    body:
      `<rect x="-42" y="-21" width="84" height="42" rx="3" fill="url(#p-stone)" stroke="#2a231b" stroke-width="2.5"/>` +
      `<rect x="-38" y="-17" width="76" height="34" rx="2" fill="#a89c86" stroke="#5b5144" stroke-width="1"/>` +
      `<rect x="-11" y="-24" width="22" height="48" fill="#6b1e2a" stroke="#c9a243" stroke-width="1.5"/>` +
      `<path d="M-6 -24 V24 M6 -24 V24" stroke="#c9a243" stroke-width="0.8" opacity="0.7"/>` +
      `<circle r="7" fill="#c9a243" stroke="#6b5214" stroke-width="1.2"/><circle r="4" fill="#5a1015"/>` +
      candle(-30) +
      candle(30),
  };
}

function rug(): Drawn {
  const w = 70;
  const h = 105;
  let fringe = '';
  for (let x = -62; x <= 62; x += 6) fringe += `M${x} ${-h} v-5 M${x} ${h} v5`;
  return {
    sh: '',
    body:
      `<path d="${fringe}" stroke="#d9c79a" stroke-width="1.5"/>` +
      `<rect x="${-w}" y="${-h}" width="${2 * w}" height="${2 * h}" rx="3" fill="#5a1a22"/>` +
      `<rect x="-62" y="-97" width="124" height="194" fill="url(#p-weave)"/>` +
      `<rect x="-62" y="-97" width="124" height="194" fill="none" stroke="#d6a84a" stroke-width="4"/>` +
      `<rect x="-52" y="-87" width="104" height="174" fill="none" stroke="#2f3f63" stroke-width="5"/>` +
      `<path d="M0 -55 L36 0 L0 55 L-36 0 Z" fill="#2f3f63" stroke="#d6a84a" stroke-width="3"/>` +
      `<path d="M0 -30 L20 0 L0 30 L-20 0 Z" fill="#c99a45"/>` +
      `<rect x="${-w}" y="${-h}" width="${2 * w}" height="${2 * h}" rx="3" fill="#000" opacity="0.12"/>`,
  };
}

const DRAW: Record<PropKind, (rnd: () => number) => Drawn> = {
  table,
  chair,
  barrel,
  crate,
  chest,
  bed,
  shelf,
  pillar,
  torch,
  campfire,
  tree,
  bush,
  boulder,
  statue,
  well,
  stairs,
  altar,
  bones,
  rug,
  fountain,
  bridge,
  boat,
  tent,
  log,
  stump,
  mushrooms,
  reeds,
  rubble,
  coffin,
  throne,
  cauldron,
  web,
  crystals,
};

/** Ein Objekt in absoluten Kartenpixeln (Mitte p.x/p.y in Feldern, Drehung p.r Viertel). */
export function propSvg(p: Prop, rnd: () => number): string {
  const cx = n(p.x * LAYOUT_CELL);
  const cy = n(p.y * LAYOUT_CELL);
  const deg = ((((p.r ?? 0) % 4) + 4) % 4) * 90;
  const rot = deg ? ` transform="rotate(${deg})"` : '';
  const { sh, body } = DRAW[p.k](rnd);
  const shadow = sh
    ? `<g transform="translate(5 6)" fill="#000" opacity="0.45" filter="url(#p-shadow)"><g${rot}>${sh}</g></g>`
    : '';
  return `<g transform="translate(${cx} ${cy})">${shadow}<g${rot}>${body}</g></g>`;
}
