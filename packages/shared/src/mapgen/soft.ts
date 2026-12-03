import { softOutline } from './contour';
import { type MapLayout, type TileKind, tileAt } from './layout';

/*
 * Weiche, natürliche Übergänge (Wald, Wasser, Höhle, Gras, Sand, Erde, Fels) fürs Kartenbild.
 * Jede Naturart wird als geglätteter, leicht unregelmäßiger Umriss (contour.ts) mit ihrem
 * Muster gefüllt; höhere Arten liegen über tieferen. Wände/Sichtlinien bleiben am Raster.
 *
 * Gebaute Böden (Stein, Holz, Pflaster, Teppich, Mauer) bleiben gerade und liegen obenauf.
 * Für die Naturebene bekommen sie die Art des nächsten Naturfeldes (`natureMap`), damit
 * nichts aus Straßen oder Häusern herausquillt.
 */

/** Naturarten von unten nach oben; höhere legen sich über tiefere. */
export const SOFT_ORDER: readonly TileKind[] = [
  'sand',
  'dirt',
  'grass',
  'cave',
  'water',
  'rock',
  'forest',
];
const RANK = new Map<TileKind, number>(SOFT_ORDER.map((k, i) => [k, i]));

/** Gebaute Böden und Mauern: bleiben gerade, werden über die Naturarten gezeichnet. */
export const isBuilt = (k: TileKind): boolean => !RANK.has(k);

/** Verbiegung der Ränder in Feldbreiten. */
const AMP: Partial<Record<TileKind, number>> = {
  sand: 0.6,
  dirt: 0.6,
  grass: 0.6,
  cave: 0.5,
  water: 0.5,
  rock: 0.45,
  forest: 0.6,
};

const NB = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
] as const;

/** Naturkarte: gebaute Felder übernehmen per Breitensuche die Art des nächsten Naturfeldes. */
export function natureMap(l: MapLayout): TileKind[] {
  const out: (TileKind | null)[] = [];
  const queue: number[] = [];
  for (let i = 0; i < l.w * l.h; i++) {
    const k = tileAt(l, i % l.w, Math.floor(i / l.w))!;
    out.push(isBuilt(k) ? null : k);
    if (!isBuilt(k)) queue.push(i);
  }
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q]!;
    const x = i % l.w;
    const y = (i - x) / l.w;
    for (const [dx, dy] of NB) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= l.w || ny >= l.h) continue;
      const j = ny * l.w + nx;
      if (out[j] === null) {
        out[j] = out[i]!;
        queue.push(j);
      }
    }
  }
  return out.map((k, i) => k ?? tileAt(l, i % l.w, Math.floor(i / l.w))!);
}

/** Untergrund eines Feldes: häufigster tiefer liegender Natur-Nachbar, sonst die eigene Art. */
export function baseKind(nat: readonly TileKind[], w: number, x: number, y: number): TileKind {
  const h = nat.length / w;
  const k = nat[y * w + x]!;
  const rank = RANK.get(k);
  if (rank === undefined) return k;
  let best = k;
  let bestCount = 0;
  const count = new Map<TileKind, number>();
  for (const [dx, dy] of NB) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
    const nk = nat[ny * w + nx]!;
    const nr = RANK.get(nk);
    if (nr === undefined || nr >= rank) continue;
    const c = (count.get(nk) ?? 0) + 1;
    count.set(nk, c);
    if (c > bestCount || (c === bestCount && nr < RANK.get(best)!)) {
      best = nk;
      bestCount = c;
    }
  }
  return best;
}

/** Randzeichnung je Art um den gefüllten Umriss `d`. */
function layer(k: TileKind, d: string): string {
  const fill = `<path d="${d}" fill="url(#t-${k})" fill-rule="evenodd"/>`;
  const line = (attrs: string) =>
    `<path d="${d}" fill="none" fill-rule="evenodd" stroke-linejoin="round" ${attrs}/>`;
  switch (k) {
    case 'rock':
      return (
        line('stroke="#000" stroke-opacity="0.5" stroke-width="20" filter="url(#m-soft)"') +
        fill +
        line('stroke="#15110d" stroke-width="7"') +
        line('stroke="#6b6258" stroke-width="2.5"')
      );
    case 'water':
      return (
        fill +
        `<g clip-path="url(#sc-water)">${line('stroke="#8fd0e8" stroke-opacity="0.12" stroke-width="44"')}${line('stroke="#8fd0e8" stroke-opacity="0.14" stroke-width="20"')}</g>` +
        line('stroke="#eef8ff" stroke-opacity="0.45" stroke-width="4"')
      );
    case 'forest':
      return (
        line('stroke="#061006" stroke-opacity="0.55" stroke-width="22" filter="url(#m-soft)"') +
        fill +
        line('stroke="#0c1a0c" stroke-opacity="0.6" stroke-width="3"')
      );
    default:
      // Böden: weicher Saum aus dem eigenen Muster, nach außen ausblendend.
      return (
        line(`stroke="url(#t-${k})" stroke-opacity="0.3" stroke-width="22"`) +
        line(`stroke="url(#t-${k})" stroke-opacity="0.5" stroke-width="11"`) +
        fill
      );
  }
}

export interface SoftLayers {
  defs: string;
  /** Untergrund (Raster, je Feld `baseKind`). */
  base: (x: number, y: number) => TileKind;
  /** Naturarten außer Wald (unter den gebauten Böden). */
  ground: string;
  /** Wald (über allem Boden, Kronen dürfen über Häuser ragen). */
  canopy: string;
  /** Naturarten der Naturkarte (deren Muster gebraucht werden). */
  kinds: ReadonlySet<TileKind>;
}

export function softLayers(l: MapLayout): SoftLayers {
  const nat = natureMap(l);
  const kinds = new Set<TileKind>(nat);
  let defs = '';
  let ground = '';
  let canopy = '';
  for (const k of SOFT_ORDER) {
    if (!kinds.has(k)) continue;
    // Wald nur auf echten Waldfeldern (sonst Kronen über ganzen Häusern).
    const inside =
      k === 'forest'
        ? (x: number, y: number) => tileAt(l, x, y) === 'forest'
        : (x: number, y: number) => nat[y * l.w + x] === k;
    const d = softOutline(l.w, l.h, inside, {
      amp: AMP[k] ?? 0.5,
      seed: l.seed + k.charCodeAt(0) * 131 + k.length,
    });
    if (!d) continue;
    if (k === 'water')
      defs += `<clipPath id="sc-water"><path d="${d}" clip-rule="evenodd"/></clipPath>`;
    if (k === 'forest') canopy += layer(k, d);
    else ground += layer(k, d);
  }
  return { defs, base: (x, y) => baseKind(nat, l.w, x, y), ground, canopy, kinds };
}
