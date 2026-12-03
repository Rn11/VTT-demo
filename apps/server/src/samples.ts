import sharp from 'sharp';
import type { Db } from './db';
import { newId } from './db';
import { storeAsset } from './assets';
import { tokenSvg, type Portrait } from '@vtt/shared';
import { toAssetRow, type AssetRow } from './repo';

export { tokenSvg, type SampleToken } from '@vtt/shared';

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

const png = (svg: string) => sharp(Buffer.from(svg)).png().toBuffer();

/** Name der Porträt-Datei je Art (so findet ein zweiter Aufruf dieselbe Datei wieder). */
export const PORTRAIT_NAMES: Record<Portrait, string> = {
  monster: 'Kompendium: Ungeheuer',
  skeleton: 'Kompendium: Untoter',
  npc: 'Kompendium: Mensch',
  dwarf: 'Kompendium: Hüne',
  hero: 'Kompendium: Held',
  beast: 'Kompendium: Tier',
  dragon: 'Kompendium: Drache',
  ooze: 'Kompendium: Schleim',
  zombie: 'Kompendium: Wiedergänger',
  horror: 'Kompendium: Grauen',
  agent: 'Kompendium: Agent',
};

/** Porträt-Bild im Abenteuer: vorhandenes wiederverwenden, sonst im Code malen und speichern. */
export async function ensurePortrait(
  db: Db,
  dataDir: string,
  adventureId: string,
  kind: Portrait,
): Promise<{ row: AssetRow; created: boolean }> {
  const name = PORTRAIT_NAMES[kind];
  const found = db
    .prepare("SELECT * FROM assets WHERE adventure_id = ? AND name = ? AND kind = 'image' LIMIT 1")
    .get(adventureId, name) as Record<string, unknown> | undefined;
  if (found) return { row: toAssetRow(found), created: false };
  const row = await storeAsset(db, dataDir, {
    adventureId,
    name,
    mime: 'image/png',
    buffer: await png(tokenSvg(kind)),
  });
  return { row, created: true };
}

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
