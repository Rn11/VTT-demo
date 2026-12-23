import { tokenSvg } from '@vtt/shared';

/** Bilder zu „Die Glocke unter dem Watt“, alle im Code gemalt: Porträts der 1920er, Glocke, Skizze. */

const PEOPLE = [
  ...(['doctor', 'journalist', 'mechanic', 'scholar'] as const),
  ...(['landlady', 'teacher', 'sexton'] as const),
] as const;
type Person = (typeof PEOPLE)[number];
export const BELL_PORTRAITS = [...PEOPLE, 'drowned', 'bell'] as const;
export type BellPortrait = (typeof BELL_PORTRAITS)[number];

type HairCut = 'bob' | 'bun' | 'short' | 'bald';
type Hat = 'cloche' | 'fedora' | 'cap' | 'souwester';

interface Look {
  /** Hintergrund hell, dunkel. */
  back: readonly [string, string];
  skin: readonly [string, string];
  hair: string;
  cut: HairCut;
  coat: readonly [string, string];
  shirt: string;
  iris: string;
  hat?: readonly [Hat, string, string];
  tie?: string;
  glasses?: true;
  beard?: 'full' | 'moustache';
  /** Falten auf Stirn und Wangen. */
  old?: true;
}

const LOOKS: Readonly<Record<Person, Look>> = {
  doctor: {
    ...{ back: ['#8fb3b8', '#14282c'], skin: ['#f6d6bd', '#b87f62'], hair: '#5a2f1a', cut: 'bob' },
    ...{ coat: ['#e6e2d6', '#8f8b7e'], shirt: '#3e5f7a', iris: '#4a6a4a', glasses: true },
  },
  journalist: {
    ...{
      back: ['#c9a46a', '#2e1c0c'],
      skin: ['#f0cbaa', '#a56c4c'],
      hair: '#2a1c12',
      cut: 'short',
    },
    ...{ coat: ['#8a7355', '#3a2c1c'], shirt: '#efe9da', iris: '#5a4a2a', tie: '#8a2a20' },
    hat: ['fedora', '#6a543a', '#2c2014'],
  },
  mechanic: {
    ...{ back: ['#a98f7a', '#241a14'], skin: ['#edc4a0', '#9c6446'], hair: '#b8742e', cut: 'bob' },
    ...{ coat: ['#4a6076', '#1c2834'], shirt: '#b9a888', iris: '#3f6f8a' },
    hat: ['cap', '#5e564a', '#26221c'],
  },
  scholar: {
    ...{
      back: ['#8d8f6a', '#1e2012'],
      skin: ['#f0d2ba', '#a87a60'],
      hair: '#8f8a80',
      cut: 'short',
    },
    ...{ coat: ['#5a4636', '#231812'], shirt: '#e8e0cc', iris: '#5a6a7a', tie: '#3a4a2e' },
    ...{ glasses: true, beard: 'full', old: true },
  },
  landlady: {
    ...{ back: ['#d09a5a', '#33190a'], skin: ['#f4ccb0', '#b0705a'], hair: '#a9a194', cut: 'bun' },
    ...{ coat: ['#7a3a3a', '#331414'], shirt: '#f0ebdd', iris: '#4a5f7a', old: true },
  },
  teacher: {
    ...{ back: ['#7f94b0', '#121a2a'], skin: ['#f3d3bf', '#a8786a'], hair: '#c79a4e', cut: 'bob' },
    ...{ coat: ['#3f5a4a', '#16241c'], shirt: '#e6dcc4', iris: '#4a7a8a' },
    hat: ['cloche', '#3a5a6a', '#142430'],
  },
  sexton: {
    ...{ back: ['#6f858a', '#0c1518'], skin: ['#dcb69a', '#84584a'], hair: '#b9b4a8', cut: 'bald' },
    ...{
      coat: ['#3a4148', '#111417'],
      shirt: '#5e6a70',
      iris: '#7a93a0',
      beard: 'full',
      old: true,
    },
    hat: ['souwester', '#b08f3a', '#4c3a10'],
  },
};

const HAIR_BACK: Readonly<Record<HairCut, string>> = {
  bob: '<path d="M78 120 C74 66 182 66 178 120 C184 150 180 168 168 174 L88 174 C76 168 72 150 78 120 Z"/>',
  bun: '<circle cx="128" cy="52" r="22"/><path d="M82 122 C78 66 178 66 174 122 Z"/>',
  short: '<path d="M84 124 C78 68 178 68 172 124 Z"/>',
  bald: '<path d="M84 128 C82 108 84 100 88 96 L168 96 C172 100 174 108 172 128 Z"/>',
};
const HAIR_FRONT: Readonly<Record<HairCut, string>> = {
  bob: '<path d="M84 126 C82 84 104 72 128 72 C152 72 174 84 172 126 C164 104 150 96 118 98 C100 100 90 108 84 126 Z"/>',
  bun: '<path d="M86 118 C86 84 106 72 128 72 C150 72 170 84 170 118 C160 96 144 90 128 90 C112 90 96 96 86 118 Z"/>',
  short:
    '<path d="M86 112 C84 82 108 68 132 70 C156 70 174 86 170 112 C162 96 150 92 132 94 C112 94 98 92 86 112 Z"/>',
  bald: '',
};

/** Hüte sitzen auf der Stirn (y ≈ 98); `a` hell, `b` dunkel. */
const HATS: Readonly<Record<Hat, (a: string, b: string) => string>> = {
  cloche: (a, b) =>
    `<path d="M76 114 C72 46 184 46 180 114 C160 100 96 100 76 114 Z" fill="${a}"/><path d="M76 114 C96 98 160 98 180 114 L180 100 C160 86 96 86 76 100 Z" fill="${b}"/><circle cx="164" cy="96" r="7" fill="#d8c69a"/>`,
  fedora: (a, b) =>
    `<path d="M84 92 C84 40 108 44 128 52 C148 44 172 40 172 92 Z" fill="${a}"/><path d="M84 92 C100 84 156 84 172 92 L172 78 C156 70 100 70 84 78 Z" fill="${b}"/><ellipse cx="128" cy="96" rx="70" ry="13" fill="${a}"/><path d="M58 96 C80 110 176 110 198 96 C176 104 80 104 58 96 Z" fill="${b}"/>`,
  cap: (a, b) =>
    `<path d="M74 96 C66 50 190 50 182 96 C160 84 96 84 74 96 Z" fill="${a}"/><path d="M80 98 C100 84 156 84 176 98 C168 112 88 112 80 98 Z" fill="${b}"/><path d="M128 58 V84 M102 62 L108 86 M154 62 L148 86" stroke="${b}" stroke-width="2" opacity="0.6"/>`,
  souwester: (a, b) =>
    `<path d="M82 104 C78 42 178 42 174 104 Z" fill="${a}"/><path d="M56 118 C70 84 186 84 200 118 C170 98 86 98 56 118 Z" fill="${a}"/><path d="M56 118 C86 98 170 98 200 118 C170 106 86 106 56 118 Z" fill="${b}"/>`,
};

function eye(x: number, iris: string): string {
  return `<path d="M${x - 11} 124 Q${x} 115 ${x + 11} 124 Q${x} 131 ${x - 11} 124 Z" fill="#f4ece0"/>
    <circle cx="${x}" cy="123.500" r="4.600" fill="${iris}"/><circle cx="${x}" cy="123.500" r="2.200" fill="#0d0a08"/><circle cx="${x + 1.6}" cy="121.800" r="1.200" fill="#fff"/>
    <path d="M${x - 12} 124 Q${x} 113 ${x + 12} 123" fill="none" stroke="#2c1a12" stroke-width="2.400" stroke-linecap="round"/>`;
}

function face(l: Look): string {
  const brow = l.old ? l.hair : '#2e1c12';
  return `<ellipse cx="128" cy="126" rx="42" ry="52" fill="url(#skin)"/>
  <path d="M154 86 C178 106 176 154 146 176 C160 144 160 112 154 86 Z" fill="#3a1c14" opacity="0.28"/>
  ${eye(111, l.iris)}${eye(145, l.iris)}
  <path d="M98 111 Q110 104 123 110 M133 110 Q146 104 158 111" stroke="${brow}" stroke-width="3.400" fill="none" stroke-linecap="round"/>
  <path d="M129 126 C127 138 125 144 121 149 Q128 154 135 149" stroke="#7e4a38" stroke-width="2.200" fill="none" stroke-linecap="round"/>
  <path d="M114 163 Q128 168 142 163" stroke="#7a3228" stroke-width="3.400" fill="none" stroke-linecap="round"/>
  ${l.old ? '<path d="M100 141 Q106 145 114 142 M142 142 Q150 145 156 141 M106 158 Q104 164 106 170 M150 158 Q152 164 150 170" stroke="#6a3c2e" stroke-opacity="0.55" stroke-width="1.800" fill="none"/>' : ''}`;
}

function personSvg(l: Look): string {
  const beard =
    l.beard === 'full'
      ? `<path d="M87 138 C90 154 104 154 114 155 Q128 150 142 155 C152 154 166 154 169 138 C172 178 152 204 128 206 C104 204 84 178 87 138 Z" fill="${l.hair}"/><path d="M116 165 Q128 169 140 165" stroke="#5a241c" stroke-width="3" fill="none"/>`
      : l.beard === 'moustache'
        ? `<path d="M108 158 Q128 146 148 158 Q128 162 108 158 Z" fill="${l.hair}"/>`
        : '';
  const glasses = l.glasses
    ? '<g fill="#dff0ff" fill-opacity="0.16" stroke="#2a2018" stroke-width="2.600"><circle cx="110" cy="124" r="15"/><circle cx="146" cy="124" r="15"/><path d="M125 122 Q128 119 131 122 M95 121 L86 117 M161 121 L170 117" fill="none"/></g>'
    : '';
  const tie = l.tie
    ? `<path d="M121 200 L135 200 L131 212 L138 256 L118 256 L125 212 Z" fill="${l.tie}"/>`
    : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
  <defs>
    <radialGradient id="bg" cx="0.32" cy="0.26" r="0.9"><stop offset="0" stop-color="${l.back[0]}"/><stop offset="1" stop-color="${l.back[1]}"/></radialGradient>
    <radialGradient id="skin" cx="0.38" cy="0.34" r="0.8"><stop offset="0" stop-color="${l.skin[0]}"/><stop offset="1" stop-color="${l.skin[1]}"/></radialGradient>
    <linearGradient id="coat" x1="0" y1="0" x2="0.3" y2="1"><stop offset="0" stop-color="${l.coat[0]}"/><stop offset="1" stop-color="${l.coat[1]}"/></linearGradient>
    <radialGradient id="edge" cx="0.5" cy="0.45" r="0.75"><stop offset="0.6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.6"/></radialGradient>
    <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="2" seed="5"/><feColorMatrix values="0 0 0 0 0.4  0 0 0 0 0.35  0 0 0 0 0.3  0 0 0 0.22 0"/></filter>
  </defs>
  <rect width="256" height="256" fill="url(#bg)"/>
  <g fill="${l.hair}">${HAIR_BACK[l.cut]}</g>
  <path d="M10 256 C14 208 58 192 104 184 L152 184 C198 192 242 208 246 256 Z" fill="url(#coat)"/>
  <path d="M104 184 L128 236 L152 184 L150 176 L106 176 Z" fill="${l.shirt}"/>
  <path d="M110 160 L108 190 Q128 206 148 190 L146 160 Z" fill="${l.skin[1]}"/>
  ${tie}
  <path d="M104 182 L82 204 L112 256 L124 256 Z M152 182 L174 204 L144 256 L132 256 Z" fill="${l.coat[1]}"/>
  ${face(l)}
  <g fill="${l.hair}">${HAIR_FRONT[l.cut]}</g>
  ${beard}${glasses}${l.hat ? HATS[l.hat[0]](l.hat[1], l.hat[2]) : ''}
  <rect width="256" height="256" filter="url(#grain)" opacity="0.5"/>
  <rect width="256" height="256" fill="url(#edge)"/>
</svg>`;
}

/** Wasserleiche: der Wiedergänger der Beispielfiguren, ins Blaugrüne verschoben. */
const DROWNED: Readonly<Record<string, string>> = {
  ...{ '#c8d0a0': '#c4dcd8', '#7a8a5a': '#5f8a8a', '#2e3a22': '#16303a' },
  ...{ '#8a9a7a': '#5f8a96', '#2a3424': '#10303a', '#080a06': '#030a0e' },
  ...{ '#6a5a4a': '#3e5560', '#1e1812': '#0c1a20', '#5e6c44': '#3f6464' },
};
const drownedSvg = () => tokenSvg('zombie').replace(/#[0-9a-f]{6}\b/g, (c) => DROWNED[c] ?? c);

/** Umriss der Glocke, Mitte bei x = 0, Krone bei y = 0, 200 hoch. */
const BELL_SHAPE =
  'M-22 0 C-46 8 -56 40 -60 88 C-64 128 -78 150 -98 168 L-98 184 L98 184 L98 168 C78 150 64 128 60 88 C56 40 46 8 22 0 Z';
/** Zeichen auf dem Rand: Striche und Bögen, keine echte Schrift. */
const SIGNS =
  'M-52 112 v16 M-44 120 h10 M-24 112 q8 8 0 16 M-8 112 v16 l10 -8 M18 112 q-8 8 0 16 M30 120 h10 M52 112 v16';

function bellSvg(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
  <defs>
    <radialGradient id="deep" cx="0.5" cy="0.5" r="0.75"><stop offset="0" stop-color="#2f6a70"/><stop offset="1" stop-color="#02080b"/></radialGradient>
    <linearGradient id="metal" x1="0" y1="0" x2="1" y2="0.2"><stop offset="0" stop-color="#182a28"/><stop offset="0.35" stop-color="#7fb0a0"/><stop offset="0.6" stop-color="#3e6258"/><stop offset="1" stop-color="#0c1514"/></linearGradient>
    <filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="5"/></filter>
  </defs>
  <rect width="256" height="256" fill="url(#deep)"/>
  <g fill="none" stroke="#9fe0d8" stroke-opacity="0.35" stroke-width="3"><circle cx="128" cy="128" r="96"/><circle cx="128" cy="128" r="112" stroke-opacity="0.2"/><circle cx="128" cy="128" r="124" stroke-opacity="0.12"/></g>
  <path d="M128 0 V44" stroke="#3a3226" stroke-width="10"/>
  <g transform="translate(128 40)">
    <circle cx="0" cy="186" r="15" fill="#101a18"/>
    <path d="${BELL_SHAPE}" fill="url(#metal)" stroke="#050b0a" stroke-width="5"/>
    <path d="M-59 98 H59 M-66 140 H66" stroke="#0a1412" stroke-width="3" opacity="0.7"/>
    <path d="${SIGNS}" fill="none" stroke="#8ff0e0" stroke-width="7" opacity="0.6" filter="url(#glow)"/>
    <path d="${SIGNS}" fill="none" stroke="#d4fff6" stroke-width="3"/>
  </g>
</svg>`;
}

export function bellPortraitSvg(key: BellPortrait): string {
  if (key === 'drowned') return drownedSvg();
  return key === 'bell' ? bellSvg() : personSvg(LOOKS[key]);
}

/** Wiebkes Bleistiftzeichnung der Glocke; ohne Schrift, damit sie in jeder Sprache passt. */
export function bellSketchSvg(): string {
  const waves = [0, 1, 2]
    .map((i) => {
      const y = 520 + i * 28;
      return `<path d="M120 ${y} q35 -18 70 0 t70 0 t70 0 t70 0 t70 0 t70 0"/>`;
    })
    .join('');
  const strokes = Array.from({ length: 12 }, (_, i) => `M${70 + i * 17} 70 v34`).join(' ');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="660" height="820" viewBox="0 0 660 820">
  <defs>
    <linearGradient id="paper" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f4efe0"/><stop offset="1" stop-color="#d9cfb4"/></linearGradient>
    <filter id="pencil" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="0.12" numOctaves="2" seed="9"/><feDisplacementMap in="SourceGraphic" scale="4"/></filter>
  </defs>
  <rect width="660" height="820" fill="url(#paper)"/>
  <path d="${Array.from({ length: 25 }, (_, i) => `M0 ${40 + i * 32} H660`).join(' ')}" stroke="#7fa0c0" stroke-opacity="0.28" stroke-width="1.500"/>
  <path d="M46 0 V820" stroke="#c06a5a" stroke-opacity="0.4" stroke-width="2"/>
  <g fill="none" stroke="#34343a" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" filter="url(#pencil)">
    <g transform="translate(330 170) scale(1.700)"><path d="${BELL_SHAPE}" stroke-width="3"/><path d="M-59 98 H59 M-66 140 H66" stroke-width="2"/><path d="${SIGNS}" stroke-width="2.500"/><path d="M0 0 V-32 M-14 186 q14 26 28 0" stroke-width="3"/>
      <path d="M40 20 l12 40 M44 48 l14 44 M48 80 l14 40 M56 116 l16 30" stroke-width="1.500" opacity="0.6"/></g>
    ${waves}
    <path d="M190 690 C250 620 410 620 470 690 C410 750 250 750 190 690 Z M190 690 L160 676 M470 690 L502 676" stroke-width="5"/>
    <circle cx="330" cy="688" r="34" stroke-width="5"/><path d="M330 662 V714" stroke-width="9"/>
    <path d="${strokes}" stroke-width="5"/>
    <path d="M290 58 q4 -22 24 -18 q18 8 4 26 q-10 8 -10 22 M308 104 v2" stroke="#a03024" stroke-width="7"/>
  </g>
</svg>`;
}
