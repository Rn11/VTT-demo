import { LAYOUT_CELL } from './layout';

/**
 * Natur- und Steinobjekte für props.ts (Bäume, Büsche, Felsen, Lagerfeuer, Brunnen …).
 * Alle Zeichnungen lokal um (0,0); props.ts verschiebt und dreht.
 */

export const C = LAYOUT_CELL;

/** Zahl auf eine Nachkommastelle (hält das SVG klein). */
export const n = (v: number): number => Math.round(v * 10) / 10;

/** Ergebnis einer Zeichenfunktion: Schattenform (ohne Füllfarbe) und eigentliches Bild. */
export interface Drawn {
  sh: string;
  body: string;
}

const circle = (x: number, y: number, r: number, attrs = ''): string =>
  `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}"${attrs ? ' ' + attrs : ''}/>`;

/** Unregelmäßiges Vieleck (Fels, Stein). */
export function blobPoly(rnd: () => number, r: number, pts: number, jitter: number): string {
  const out: string[] = [];
  for (let i = 0; i < pts; i++) {
    const a = (i / pts) * Math.PI * 2 + (rnd() - 0.5) * 0.4;
    const rr = r * (1 - jitter + rnd() * jitter * 1.3);
    out.push(`${n(Math.cos(a) * rr)},${n(Math.sin(a) * rr)}`);
  }
  return out.join(' ');
}

interface Leaf {
  x: number;
  y: number;
  r: number;
}

/** Laubkrone aus überlappenden Kreisen mit dunklem Rand, zweiter heller Lage und Lichtpunkten. */
function crown(rnd: () => number, R: number, blobs: number, berries: boolean): string {
  const base: Leaf[] = [{ x: 0, y: 0, r: R * 0.55 }];
  for (let i = 0; i < blobs; i++) {
    const a = (i / blobs) * Math.PI * 2 + rnd() * 0.5;
    const d = R * (0.42 + rnd() * 0.12);
    base.push({ x: Math.cos(a) * d, y: Math.sin(a) * d, r: R * (0.4 + rnd() * 0.14) });
  }
  const top: Leaf[] = [];
  for (let i = 0; i < Math.ceil(blobs * 0.7); i++) {
    const a = rnd() * Math.PI * 2;
    const d = R * rnd() * 0.35;
    top.push({
      x: Math.cos(a) * d - R * 0.1,
      y: Math.sin(a) * d - R * 0.12,
      r: R * (0.26 + rnd() * 0.12),
    });
  }
  const rim = base.map((b) => circle(b.x, b.y, b.r + 2.5)).join('');
  const dark = base.map((b) => circle(b.x, b.y, b.r)).join('');
  const light = top.map((b) => circle(b.x, b.y, b.r)).join('');
  const hi = top
    .slice(0, 4)
    .map((b) => circle(b.x - b.r * 0.3, b.y - b.r * 0.35, b.r * 0.35))
    .join('');
  let dots = '';
  if (berries) {
    for (let i = 0; i < 6; i++) {
      const a = rnd() * Math.PI * 2;
      const d = R * (0.2 + rnd() * 0.6);
      dots += circle(Math.cos(a) * d, Math.sin(a) * d, 1.8);
    }
  }
  return (
    `<g fill="#18301a">${rim}</g><g fill="url(#p-leafD)">${dark}</g>` +
    `<g fill="url(#p-leaf)" opacity="0.9">${light}</g><g fill="#a9d36e" opacity="0.28">${hi}</g>` +
    (dots ? `<g fill="#b8323a" stroke="#5a1015" stroke-width="0.6">${dots}</g>` : '')
  );
}

export function tree(rnd: () => number): Drawn {
  const R = C * 0.8;
  return {
    sh: circle(8, 10, R * 0.95),
    body: circle(0, 0, 7, 'fill="#4a3020"') + crown(rnd, R, 9, false),
  };
}

export function bush(rnd: () => number): Drawn {
  const R = C * 0.45;
  return { sh: circle(2, 3, R * 0.9), body: crown(rnd, R, 6, rnd() < 0.5) };
}

export function boulder(rnd: () => number): Drawn {
  const poly = blobPoly(rnd, C * 0.4, 9, 0.28);
  const crack = `M${n(-8 + rnd() * 6)} ${n(-14 + rnd() * 6)} l${n(5 + rnd() * 4)} ${n(9 + rnd() * 4)} l${n(-3 + rnd() * 6)} ${n(8 + rnd() * 4)}`;
  return {
    sh: `<polygon points="${poly}"/>`,
    body:
      `<polygon points="${poly}" fill="url(#p-rock)" stroke="#2b2824" stroke-width="2" stroke-linejoin="round"/>` +
      `<polygon points="${poly}" transform="translate(-4 -5) scale(0.55)" fill="#fff" opacity="0.13"/>` +
      `<path d="${crack}" fill="none" stroke="#2b2824" stroke-width="1.5" stroke-linecap="round" opacity="0.6"/>`,
  };
}

export function campfire(rnd: () => number): Drawn {
  let stones = '';
  const count = 9;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + rnd() * 0.2;
    const x = Math.cos(a) * 23;
    const y = Math.sin(a) * 23;
    stones += `<polygon points="${blobPoly(rnd, 6.5, 6, 0.3)}" transform="translate(${n(x)} ${n(y)})"/>`;
  }
  const logs = [0, 60, 120]
    .map(
      (deg) =>
        `<g transform="rotate(${n(deg + rnd() * 20)})"><rect x="-16" y="-3.5" width="32" height="7" rx="3.5" fill="url(#p-wood)" stroke="#24150a" stroke-width="1.2"/>` +
        `<circle cx="16" cy="0" r="3" fill="#1d1109"/></g>`,
    )
    .join('');
  let embers = '';
  for (let i = 0; i < 6; i++) {
    embers += circle((rnd() - 0.5) * 26, (rnd() - 0.5) * 26, 1 + rnd());
  }
  return {
    sh: '',
    body:
      circle(0, 0, C * 2.2, 'fill="url(#p-glow)"') +
      circle(0, 0, 19, 'fill="#2b2420"') +
      `<g fill="url(#p-rock)" stroke="#2d2a26" stroke-width="1.2">${stones}</g>` +
      logs +
      circle(0, 0, 15, 'fill="url(#p-fire)"') +
      `<path d="M-9 5 Q-11 -6 -2 -16 Q1 -7 5 -12 Q12 -2 6 8 Q0 11 -9 5 Z" fill="#ff8a1e" opacity="0.8"/>` +
      `<path d="M-5 3 Q-6 -5 0 -10 Q2 -4 5 -6 Q7 0 3 5 Z" fill="#ffd34a"/>` +
      circle(0, 0, 3.5, 'fill="#fff6c8"') +
      `<g fill="#ffb347">${embers}</g>`,
  };
}

export function bones(rnd: () => number): Drawn {
  let out = '';
  for (let i = 0; i < 4; i++) {
    const x = (rnd() - 0.5) * C * 0.6;
    const y = (rnd() - 0.5) * C * 0.6;
    const deg = rnd() * 180;
    const len = 9 + rnd() * 6;
    out +=
      `<g transform="translate(${n(x)} ${n(y)}) rotate(${n(deg)})">` +
      `<path d="M${n(-len)} 0 H${n(len)}" stroke="#8c826a" stroke-width="5" stroke-linecap="round"/>` +
      `<path d="M${n(-len)} 0 H${n(len)}" stroke="url(#p-bone)" stroke-width="3" stroke-linecap="round"/>` +
      `<g fill="url(#p-bone)" stroke="#8c826a" stroke-width="0.8">${circle(-len, -2, 2.6)}${circle(-len, 2, 2.6)}${circle(len, -2, 2.6)}${circle(len, 2, 2.6)}</g></g>`;
  }
  const sx = (rnd() - 0.5) * 14;
  const sy = (rnd() - 0.5) * 14;
  const skull =
    `<g transform="translate(${n(sx)} ${n(sy)}) rotate(${n(rnd() * 60 - 30)})">` +
    `<rect x="-4.5" y="2" width="9" height="6" rx="2" fill="url(#p-bone)" stroke="#8c826a" stroke-width="0.8"/>` +
    circle(0, -1, 7.5, 'fill="url(#p-bone)" stroke="#8c826a" stroke-width="1"') +
    `<g fill="#2a2218">${circle(-2.8, 0, 2)}${circle(2.8, 0, 2)}</g><path d="M0 3 l-1 2 h2 z" fill="#2a2218"/></g>`;
  return { sh: '', body: `<g opacity="0.95">${out}${skull}</g>` };
}

export function well(): Drawn {
  const R = C * 0.45;
  let joints = '';
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    joints += `M${n(Math.cos(a) * 21)} ${n(Math.sin(a) * 21)} L${n(Math.cos(a) * R)} ${n(Math.sin(a) * R)}`;
  }
  return {
    sh: circle(0, 0, R),
    body:
      circle(0, 0, R, 'fill="url(#p-stone)" stroke="#2a231b" stroke-width="2.5"') +
      `<path d="${joints}" stroke="#3d362d" stroke-width="1.5" opacity="0.7"/>` +
      circle(0, 0, 21, 'fill="url(#p-deep)" stroke="#2a231b" stroke-width="2"') +
      circle(-4, -5, 7, 'fill="#9fd4ea" opacity="0.15"') +
      `<rect x="-37" y="-3.5" width="74" height="7" rx="2" fill="url(#p-wood)" stroke="#24150a" stroke-width="1.2"/>` +
      `<rect x="-6" y="-6" width="12" height="12" rx="2" fill="#5e3818" stroke="#24150a" stroke-width="1.2"/>` +
      circle(10, 10, 5, 'fill="#7a5428" stroke="#2b2b2b" stroke-width="1.5"'),
  };
}

export function fountain(): Drawn {
  const R = C * 0.95;
  let spray = '';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    spray += circle(Math.cos(a) * 20, Math.sin(a) * 20, 1.6);
  }
  return {
    sh: circle(0, 0, R),
    body:
      circle(0, 0, R, 'fill="url(#p-stone)" stroke="#2a231b" stroke-width="3"') +
      circle(0, 0, R - 9, 'fill="url(#p-water)" stroke="#3d362d" stroke-width="2"') +
      `<g fill="none" stroke="#d8f1fb" stroke-width="1.5" opacity="0.35">${circle(0, 0, 44)}${circle(0, 0, 32)}</g>` +
      circle(-18, -20, 16, 'fill="#fff" opacity="0.08"') +
      circle(0, 0, 14, 'fill="url(#p-stone)" stroke="#2a231b" stroke-width="2"') +
      circle(0, 0, 6, 'fill="#bfe6f5" stroke="#5aa6c8" stroke-width="1.5"') +
      `<g fill="#e6f7fd" opacity="0.7">${spray}</g>`,
  };
}

export function statue(): Drawn {
  return {
    sh: `<rect x="-29" y="-29" width="58" height="58" rx="3"/>`,
    body:
      `<rect x="-29" y="-29" width="58" height="58" rx="3" fill="url(#p-stone)" stroke="#2a231b" stroke-width="2.5"/>` +
      `<rect x="-22" y="-22" width="44" height="44" rx="2" fill="#8c8170" stroke="#4a4136" stroke-width="1.5"/>` +
      `<ellipse cx="2" cy="3" rx="16" ry="10" fill="#000" opacity="0.25"/>` +
      `<path d="M14 -2 L24 -18" stroke="#b9b2a4" stroke-width="3.5" stroke-linecap="round"/>` +
      `<ellipse cx="0" cy="0" rx="15" ry="8.5" fill="url(#p-marble)" stroke="#5b564c" stroke-width="1.5"/>` +
      circle(-13, 1, 4, 'fill="url(#p-marble)" stroke="#5b564c" stroke-width="1"') +
      circle(0, -1, 6.5, 'fill="url(#p-marble)" stroke="#5b564c" stroke-width="1.2"'),
  };
}
