import sharp from 'sharp';
import type { Db } from './db';
import { newId } from './db';
import { storeAsset } from './assets';

/*
 * Beispielinhalte, die komplett im Code erzeugt werden (keine fremden Bilder, keine Lizenzfragen).
 */

const GRID = 70;

function dungeonSvg(): string {
  const w = GRID * 20;
  const h = GRID * 14;
  const room = (x: number, y: number, rw: number, rh: number) =>
    `<rect x="${x * GRID}" y="${y * GRID}" width="${rw * GRID}" height="${rh * GRID}" fill="url(#floor)" stroke="#3b2f22" stroke-width="10"/>`;
  const corridor = (x: number, y: number, cw: number, ch: number) =>
    `<rect x="${x * GRID}" y="${y * GRID}" width="${cw * GRID}" height="${ch * GRID}" fill="url(#floor)"/>`;
  const door = (x: number, y: number, vertical: boolean) =>
    vertical
      ? `<rect x="${x * GRID - 8}" y="${y * GRID + 15}" width="16" height="40" fill="#8a5a2b" stroke="#3b2f22" stroke-width="3"/>`
      : `<rect x="${x * GRID + 15}" y="${y * GRID - 8}" width="40" height="16" fill="#8a5a2b" stroke="#3b2f22" stroke-width="3"/>`;
  const pillar = (cx: number, cy: number) =>
    `<circle cx="${cx * GRID}" cy="${cy * GRID}" r="18" fill="#6d6253" stroke="#3b2f22" stroke-width="4"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs>
    <pattern id="floor" width="${GRID}" height="${GRID}" patternUnits="userSpaceOnUse">
      <rect width="${GRID}" height="${GRID}" fill="#c9b48f"/>
      <rect x="3" y="3" width="${GRID - 6}" height="${GRID - 6}" fill="#d6c3a0"/>
    </pattern>
    <radialGradient id="water"><stop offset="0" stop-color="#5aa3c9"/><stop offset="1" stop-color="#2a5f7f"/></radialGradient>
  </defs>
  <rect width="${w}" height="${h}" fill="#2b2620"/>
  ${corridor(6, 4, 3, 1)}${corridor(11, 6, 1, 3)}${corridor(5, 9, 6, 1)}${corridor(14, 3, 1, 3)}
  ${room(1, 1, 5, 6)}${room(9, 1, 5, 5)}${room(15, 1, 4, 6)}${room(1, 8, 4, 5)}${room(9, 9, 10, 4)}
  ${door(6, 4, true)}${door(9, 4, true)}${door(11, 6, false)}${door(5, 9, true)}${door(14, 3, true)}${door(15, 3, true)}
  ${pillar(11, 2.5)}${pillar(12.5, 2.5)}${pillar(11, 4.5)}${pillar(12.5, 4.5)}
  <ellipse cx="${16.5 * GRID}" cy="${11 * GRID}" rx="${1.8 * GRID}" ry="${1.1 * GRID}" fill="url(#water)" stroke="#1f3d52" stroke-width="5"/>
  <rect x="${2 * GRID}" y="${2 * GRID}" width="${GRID}" height="${GRID * 0.6}" fill="#7a4e24" stroke="#3b2f22" stroke-width="4"/>
  <rect x="${16 * GRID}" y="${2 * GRID}" width="${2 * GRID}" height="${GRID}" fill="#55606b" stroke="#2b3036" stroke-width="5"/>
</svg>`;
}

/** Hintergrund mit Lichtkegel, gemeinsam für alle Beispielfiguren. */
const portraitBg = (id: string, light: string, dark: string) =>
  `<radialGradient id="${id}" cx="0.4" cy="0.32" r="0.75"><stop offset="0" stop-color="${light}"/><stop offset="1" stop-color="${dark}"/></radialGradient>`;

function tokenSvg(kind: 'hero' | 'monster' | 'npc'): string {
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
    // Gehörntes Ungeheuer mit glühenden Augen
    monster: `<defs>${portraitBg('bg', '#b8322a', '#2a0605')}
      <radialGradient id="eye"><stop offset="0" stop-color="#fff6a0"/><stop offset="0.45" stop-color="#ffcf2e"/><stop offset="1" stop-color="#ff8a00" stop-opacity="0"/></radialGradient>
      <linearGradient id="horn" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f3ead2"/><stop offset="1" stop-color="#8f7d5a"/></linearGradient></defs>
      <rect width="256" height="256" fill="url(#bg)"/>
      <path d="M78 104 C46 84 38 44 52 22 C62 52 82 70 104 82 Z" fill="url(#horn)" stroke="#3a2a14" stroke-width="4"/>
      <path d="M178 104 C210 84 218 44 204 22 C194 52 174 70 152 82 Z" fill="url(#horn)" stroke="#3a2a14" stroke-width="4"/>
      <path d="M128 70 C76 70 54 108 58 150 C62 196 96 226 128 228 C160 226 194 196 198 150 C202 108 180 70 128 70 Z" fill="#5a1410" stroke="#1d0503" stroke-width="5"/>
      <path d="M80 122 L116 136 M176 122 L140 136" stroke="#1d0503" stroke-width="9" stroke-linecap="round"/>
      <circle cx="102" cy="146" r="26" fill="url(#eye)"/><circle cx="154" cy="146" r="26" fill="url(#eye)"/>
      <ellipse cx="102" cy="146" rx="4" ry="10" fill="#2a0605"/><ellipse cx="154" cy="146" rx="4" ry="10" fill="#2a0605"/>
      <path d="M90 186 C110 200 146 200 166 186 L160 206 C140 214 116 214 96 206 Z" fill="#1d0503"/>
      <path d="M100 190 l7 14 l7 -12 l7 13 l7 -13 l7 13 l7 -12 l7 13 l7 -15" fill="#f3ead2"/>`,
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
  }[kind];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">${art}</svg>`;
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
  token('Händlerin', npc.id, '#2e8b57', 11, 3, false);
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
