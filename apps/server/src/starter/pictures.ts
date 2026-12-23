import { tokenSvg, type Portrait } from '@vtt/shared';

/** Bilder des Einstiegsabenteuers, alle im Code gemalt: Porträts und Joruns Skizze. */

export const STARTER_PORTRAITS = [
  ...(['fighter', 'cleric', 'rogue', 'wizard'] as const),
  ...(['host', 'merchant', 'miller'] as const),
] as const;
export type StarterPortrait = (typeof STARTER_PORTRAITS)[number];

/** Porträt und getauschte Farben (alt → neu), damit sich Kapuzenträger unterscheiden. */
type Look = readonly [Portrait, Readonly<Record<string, string>>];

/** Farben der Vorlage `npc`: Kapuze, Halstuch, Hintergrund, Haar, Iris. */
const hooded = (c: {
  hood: readonly [string, string, string];
  scarf: readonly [string, string];
  back: readonly [string, string, string];
  hair: string;
  iris: string;
}): Look => [
  'npc',
  {
    ...{ '#8a5a32': c.hood[0], '#4e2e16': c.hood[1], '#22130a': c.hood[2] },
    ...{ '#4fb07a': c.scarf[0], '#14502e': c.scarf[1] },
    ...{ '#6fbf8a': c.back[0], '#24553a': c.back[1], '#08170e': c.back[2] },
    ...{ '#3a2010': c.hair, '#5a3a1a': c.iris },
  },
];

const LOOKS: Readonly<Record<StarterPortrait, Look>> = {
  fighter: ['dwarf', {}],
  cleric: ['hero', {}],
  rogue: hooded({
    hood: ['#5a6472', '#2b323c', '#101318'],
    scarf: ['#c8553d', '#5c1a10'],
    back: ['#9a8a6a', '#4a3a24', '#140e07'],
    hair: '#b0702e',
    iris: '#3f6a3a',
  }),
  wizard: hooded({
    hood: ['#6a5ac0', '#33287a', '#140f36'],
    scarf: ['#d8c27a', '#7a5a1c'],
    back: ['#7aa8d8', '#2a4a78', '#081224'],
    hair: '#d9d3c4',
    iris: '#6a4ac0',
  }),
  host: ['npc', {}],
  merchant: hooded({
    hood: ['#7a2f3a', '#43141d', '#1c070b'],
    scarf: ['#e0d8c8', '#8a7a5a'],
    back: ['#c0a060', '#5a4018', '#181006'],
    hair: '#1c1712',
    iris: '#4a5a6a',
  }),
  miller: hooded({
    hood: ['#d8cdb4', '#93866a', '#4a4130'],
    scarf: ['#7f95a8', '#33485a'],
    back: ['#7fa6a0', '#2c4a48', '#0a1716'],
    hair: '#8a8074',
    iris: '#4a6a8a',
  }),
};

export function starterPortraitSvg(key: StarterPortrait): string {
  const [kind, colors] = LOOKS[key];
  return tokenSvg(kind).replace(/#[0-9a-f]{6}\b/g, (c) => colors[c] ?? c);
}

/** Kohleskizze des Schreins auf Papier; ohne Schrift, damit sie in jeder Sprache passt. */
export function sketchSvg(): string {
  const room = (x: number, y: number, w: number, h: number) =>
    `<path d="M${x} ${y + 4} Q${x + w / 2} ${y - 5} ${x + w} ${y + 2} Q${x + w + 5} ${y + h / 2} ${x + w - 3} ${y + h} Q${x + w / 2} ${y + h + 6} ${x + 2} ${y + h - 3} Q${x - 5} ${y + h / 2} ${x} ${y + 4} Z"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="640" viewBox="0 0 900 640">
  <defs>
    <radialGradient id="paper" cx="0.5" cy="0.45" r="0.8"><stop offset="0" stop-color="#f0e2bf"/><stop offset="0.7" stop-color="#dcc695"/><stop offset="1" stop-color="#a98a55"/></radialGradient>
    <filter id="coal" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="0.09" numOctaves="2" seed="4"/><feDisplacementMap in="SourceGraphic" scale="5"/></filter>
    <filter id="fibre" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.02 0.4" numOctaves="2" seed="8"/><feColorMatrix values="0 0 0 0 0.35  0 0 0 0 0.25  0 0 0 0 0.1  0 0 0 0.25 0"/></filter>
  </defs>
  <rect width="900" height="640" fill="url(#paper)"/>
  <rect width="900" height="640" filter="url(#fibre)" opacity="0.5"/>
  <path d="M450 0 V640 M0 320 H900" stroke="#7a5c2e" stroke-opacity="0.25" stroke-width="3"/>
  <g fill="none" stroke="#2c2620" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" filter="url(#coal)">
    ${room(70, 430, 170, 140)}${room(60, 120, 200, 160)}${room(390, 100, 170, 200)}${room(640, 90, 180, 210)}
    <path d="M130 430 V282 M160 430 V282 M260 190 H390 M260 218 H390 M560 190 H640 M560 218 H640"/>
    <path d="M110 545 h60 M118 530 h50 M126 515 h40 M134 500 h30" stroke-width="4"/>
    <path d="M95 160 h45 v24 h-45 Z M180 220 h45 v24 h-45 Z" stroke-width="4"/>
    <path d="M430 160 q20 -22 40 0 t40 0 M430 190 q20 -22 40 0 t40 0 M440 220 q18 -20 36 0 t36 0" stroke="#33506a" stroke-width="5"/>
    <path d="M700 130 h60 v26 h-60 Z M730 110 v-6" stroke-width="5"/>
    <path d="M318 176 l14 28 M332 176 l-14 28" stroke="#8a2a1c"/>
    <path d="M455 356 q2 -32 32 -30 q30 6 18 36 q-20 16 -20 34 M485 420 v3" stroke="#8a2a1c" stroke-width="8"/>
    <path d="M395 330 H555" stroke-dasharray="4 18" stroke-width="4"/>
  </g>
</svg>`;
}
