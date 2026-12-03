/*
 * Beispiel-Porträts für Figuren: gemalt wirkende Büsten, komplett im Code erzeugt (SVG → PNG).
 * Licht kommt immer von oben links; jedes Bild hat Hintergrund mit Tiefe, Randlicht und Körnung.
 * Sichtbar ist nur der innere Kreis (Medaillon), Ecken dürfen leer bleiben.
 */

import type { Portrait } from './compendium';

export type SampleToken = Portrait;

const SIZE = 256;

/** Gemeinsame Filter: weiche Unschärfe für Licht/Tiefe, Leuchten, Körnung. */
const FILTERS = `
  <filter id="soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="7"/></filter>
  <filter id="softer" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="14"/></filter>
  <filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3.5"/></filter>
  <filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="7"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0.32 0"/></filter>
  <radialGradient id="vignette" cx="0.5" cy="0.46" r="0.6"><stop offset="0.55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.6"/></radialGradient>`;

/** Hintergrund: Lichtquelle oben links, dunkler Raum, unscharfe Lichtpunkte. */
function backdrop(light: string, mid: string, dark: string, bokeh: string): string {
  return `<defs><radialGradient id="bg" cx="0.3" cy="0.24" r="0.85"><stop offset="0" stop-color="${light}"/><stop offset="0.45" stop-color="${mid}"/><stop offset="1" stop-color="${dark}"/></radialGradient></defs>
  <rect width="${SIZE}" height="${SIZE}" fill="url(#bg)"/>
  <g filter="url(#soft)" fill="${bokeh}">
    <circle cx="44" cy="70" r="13" opacity="0.32"/><circle cx="206" cy="46" r="9" opacity="0.26"/>
    <circle cx="222" cy="132" r="7" opacity="0.2"/><circle cx="30" cy="150" r="6" opacity="0.18"/>
  </g>`;
}

/** Mandelförmiges Auge mit Iris, Glanzpunkt und Oberlid. */
function eye(x: number, y: number, iris: string, w = 12, lid = '#2c140c'): string {
  return `<path d="M${x - w} ${y} Q${x} ${y - 9} ${x + w} ${y} Q${x} ${y + 6} ${x - w} ${y} Z" fill="#f6ece0"/>
    <circle cx="${x}" cy="${y}" r="${w * 0.38}" fill="${iris}"/><circle cx="${x}" cy="${y}" r="${w * 0.17}" fill="#0d0a08"/>
    <circle cx="${x + w * 0.14}" cy="${y - w * 0.16}" r="${w * 0.1}" fill="#fff"/>
    <path d="M${x - w - 1} ${y} Q${x} ${y - 11} ${x + w + 1} ${y - 1}" fill="none" stroke="${lid}" stroke-width="2.6" stroke-linecap="round"/>`;
}

/** Heldin: Ritterin mit Stirnreif, rotbraunem Haar, Schulterplatten und blauem Umhang. */
function hero(): string {
  return `<defs>
    <radialGradient id="skin" cx="0.4" cy="0.36" r="0.75"><stop offset="0" stop-color="#ffe3cc"/><stop offset="0.6" stop-color="#e7ab8a"/><stop offset="1" stop-color="#a5634a"/></radialGradient>
    <linearGradient id="hair" x1="0" y1="0" x2="0.4" y2="1"><stop offset="0" stop-color="#c4562e"/><stop offset="0.6" stop-color="#7c2a16"/><stop offset="1" stop-color="#3e1209"/></linearGradient>
    <linearGradient id="steel" x1="0" y1="0" x2="1" y2="0.3"><stop offset="0" stop-color="#4d5560"/><stop offset="0.35" stop-color="#eef2f7"/><stop offset="0.6" stop-color="#8d97a5"/><stop offset="1" stop-color="#2c323a"/></linearGradient>
    <linearGradient id="cloak" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3561b8"/><stop offset="1" stop-color="#0f1d42"/></linearGradient>
  </defs>
  ${backdrop('#e0a35c', '#7a4220', '#1c0d06', '#ffd890')}
  <ellipse cx="132" cy="236" rx="110" ry="40" fill="#000" opacity="0.45" filter="url(#softer)"/>
  <path d="M74 104 C60 160 64 214 86 244 L172 244 C194 214 198 160 184 104 C176 52 82 52 74 104 Z" fill="url(#hair)"/>
  <path d="M14 256 C18 212 58 192 98 186 L158 186 C198 192 238 212 242 256 Z" fill="url(#cloak)"/>
  <path d="M106 150 L106 194 C118 204 138 204 150 194 L150 150 Z" fill="#b97a5e"/>
  <path d="M106 168 C118 178 138 178 150 168 L150 182 C138 190 118 190 106 182 Z" fill="#7a4632" opacity="0.6"/>
  <path d="M90 190 C108 206 148 206 166 190 L170 216 C142 232 114 232 86 216 Z" fill="url(#steel)" stroke="#1d2228" stroke-width="3"/>
  <path d="M26 252 C24 214 54 192 94 194 C104 214 102 236 92 256 Z" fill="url(#steel)" stroke="#1d2228" stroke-width="3"/>
  <path d="M230 252 C232 214 202 192 162 194 C152 214 154 236 164 256 Z" fill="url(#steel)" stroke="#1d2228" stroke-width="3"/>
  <path d="M40 222 C54 208 72 204 88 206 M216 222 C202 208 184 204 168 206" stroke="#fff" stroke-opacity="0.5" stroke-width="3" fill="none" stroke-linecap="round"/>
  <ellipse cx="128" cy="122" rx="40" ry="50" fill="url(#skin)"/>
  <path d="M152 82 C176 100 174 150 146 172 C160 140 160 108 152 82 Z" fill="#6e3424" opacity="0.32"/>
  <circle cx="104" cy="142" r="9" fill="#f08a78" opacity="0.22"/><circle cx="152" cy="142" r="9" fill="#f08a78" opacity="0.16"/>
  ${eye(111, 121, '#3f7aa0')}${eye(145, 121, '#3f7aa0')}
  <path d="M99 108 Q111 100 124 106 M132 106 Q145 100 157 108" stroke="#6a2414" stroke-width="3.6" fill="none" stroke-linecap="round"/>
  <path d="M129 122 C127 133 125 139 122 144 Q128 148 135 144" stroke="#9a5a44" stroke-width="2.2" fill="none" stroke-linecap="round"/>
  <path d="M115 157 Q121 153 128 155 Q135 153 141 157 Q128 167 115 157 Z" fill="#b55448"/>
  <path d="M120 158 Q128 161 136 158" stroke="#7a2e26" stroke-width="1.4" fill="none"/>
  <path d="M86 116 C80 74 108 58 132 60 C162 60 182 82 174 120 C166 96 152 84 130 86 C112 92 98 100 86 116 Z" fill="url(#hair)"/>
  <path d="M90 98 C72 132 76 172 98 200 C92 170 92 132 102 106 Z M166 98 C184 132 180 172 158 200 C164 170 164 132 154 106 Z" fill="url(#hair)"/>
  <path d="M100 72 C112 64 128 62 144 66 M84 128 C82 150 86 170 94 186" stroke="#f29a62" stroke-opacity="0.55" stroke-width="2.5" fill="none" stroke-linecap="round"/>
  <path d="M90 99 Q128 80 166 99" stroke="#e6ecf2" stroke-width="3.5" fill="none"/>
  <circle cx="128" cy="89" r="5" fill="#5ab0f0" stroke="#1b3a5a" stroke-width="1.5"/><circle cx="126.5" cy="87.5" r="1.5" fill="#fff"/>`;
}

/** Zwerg: Nasenhelm mit Nieten, Pelzkragen, geflochtener Bart mit Ringen, Schmiedeglut. */
function dwarf(): string {
  return `<defs>
    <radialGradient id="skin" cx="0.4" cy="0.35" r="0.8"><stop offset="0" stop-color="#f8d2ad"/><stop offset="0.6" stop-color="#d49470"/><stop offset="1" stop-color="#8a4e32"/></radialGradient>
    <linearGradient id="iron" x1="0" y1="0" x2="1" y2="0.25"><stop offset="0" stop-color="#454a52"/><stop offset="0.38" stop-color="#d8dde4"/><stop offset="0.62" stop-color="#7d848e"/><stop offset="1" stop-color="#25292e"/></linearGradient>
    <linearGradient id="beard" x1="0" y1="0" x2="0.2" y2="1"><stop offset="0" stop-color="#e08a46"/><stop offset="0.5" stop-color="#a64e1e"/><stop offset="1" stop-color="#5a230a"/></linearGradient>
    <linearGradient id="fur" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8a6a4a"/><stop offset="1" stop-color="#2e1f12"/></linearGradient>
  </defs>
  ${backdrop('#ffb35a', '#8a3a12', '#1a0904', '#ffcf6a')}
  <ellipse cx="128" cy="238" rx="118" ry="40" fill="#000" opacity="0.5" filter="url(#softer)"/>
  <path d="M8 256 C10 206 50 182 92 178 L164 178 C206 182 246 206 248 256 Z" fill="url(#fur)"/>
  <path d="M30 214 l8 -10 l4 12 l8 -12 l4 12 l8 -12 M226 214 l-8 -10 l-4 12 l-8 -12 l-4 12 l-8 -12" stroke="#c9a678" stroke-opacity="0.45" stroke-width="2.5" fill="none" stroke-linejoin="round"/>
  <ellipse cx="128" cy="132" rx="56" ry="52" fill="url(#skin)"/>
  <path d="M168 104 C188 122 186 162 160 178 C172 150 174 126 168 104 Z" fill="#5a2a16" opacity="0.35"/>
  ${eye(105, 136, '#4a6a3a', 9.5, '#3a1a0a')}${eye(151, 136, '#4a6a3a', 9.5, '#3a1a0a')}
  <path d="M88 124 Q100 114 120 122 M136 122 Q156 114 168 124" stroke="#b8642e" stroke-width="7" fill="none" stroke-linecap="round"/>
  <path d="M68 122 C62 60 194 60 188 122 Z" fill="url(#iron)" stroke="#16191d" stroke-width="4"/>
  <path d="M128 64 V118" stroke="#f4f7fa" stroke-opacity="0.55" stroke-width="5" stroke-linecap="round"/>
  <path d="M90 84 Q128 70 166 84" stroke="#a4823a" stroke-width="4" fill="none"/>
  <rect x="62" y="112" width="132" height="16" rx="5" fill="#a07a30" stroke="#2a1d08" stroke-width="3.5"/>
  <g fill="#f1d98a" stroke="#4a3510" stroke-width="1"><circle cx="76" cy="120" r="3"/><circle cx="100" cy="120" r="3"/><circle cx="156" cy="120" r="3"/><circle cx="180" cy="120" r="3"/></g>
  <path d="M121 126 h14 l-2 32 h-10 Z" fill="url(#iron)" stroke="#16191d" stroke-width="3"/>
  <ellipse cx="128" cy="162" rx="12" ry="9" fill="#c87a5a"/><ellipse cx="124" cy="159" rx="4" ry="2.5" fill="#fff" opacity="0.45"/>
  <path d="M70 148 C78 170 98 166 110 166 Q128 174 146 166 C158 166 178 170 186 148 C196 198 168 240 128 250 C88 240 60 198 70 148 Z" fill="url(#beard)" stroke="#3a1505" stroke-width="3.5"/>
  <path d="M112 172 Q128 178 144 172" stroke="#3a1505" stroke-width="3" fill="none" stroke-linecap="round"/>
  <path d="M96 182 C94 204 100 222 110 236 M160 182 C162 204 156 222 146 236 M128 186 V244 M84 170 C82 190 86 206 94 220 M172 170 C174 190 170 206 162 220" stroke="#5a230a" stroke-width="2.5" fill="none"/>
  <path d="M104 186 C102 200 106 214 112 226 M150 178 C152 194 150 208 144 220" stroke="#f0a060" stroke-opacity="0.45" stroke-width="2" fill="none"/>
  <rect x="118" y="214" width="20" height="10" rx="3" fill="#e3c060" stroke="#5c4413" stroke-width="2"/>
  <rect x="100" y="204" width="14" height="8" rx="3" fill="#e3c060" stroke="#5c4413" stroke-width="2"/>
  <rect x="142" y="204" width="14" height="8" rx="3" fill="#e3c060" stroke="#5c4413" stroke-width="2"/>`;
}

/** Händlerin: Kapuze, Laternenlicht von unten, grünes Halstuch, Münzanhänger. */
function npc(): string {
  return `<defs>
    <radialGradient id="skin" cx="0.45" cy="0.7" r="0.8"><stop offset="0" stop-color="#ffe0b8"/><stop offset="0.55" stop-color="#d8a07a"/><stop offset="1" stop-color="#7a4a34"/></radialGradient>
    <linearGradient id="hood" x1="0" y1="0" x2="0.3" y2="1"><stop offset="0" stop-color="#8a5a32"/><stop offset="0.6" stop-color="#4e2e16"/><stop offset="1" stop-color="#22130a"/></linearGradient>
    <linearGradient id="scarf" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4fb07a"/><stop offset="1" stop-color="#14502e"/></linearGradient>
    <radialGradient id="lamp" cx="0.5" cy="1" r="0.8"><stop offset="0" stop-color="#ffc05a" stop-opacity="0.55"/><stop offset="1" stop-color="#ffc05a" stop-opacity="0"/></radialGradient>
  </defs>
  ${backdrop('#6fbf8a', '#24553a', '#08170e', '#d8ffb0')}
  <path d="M128 26 C66 26 40 90 46 150 C50 196 34 226 28 256 L228 256 C222 226 206 196 210 150 C216 90 190 26 128 26 Z" fill="url(#hood)"/>
  <path d="M128 40 C84 42 66 96 72 146 C74 168 70 186 66 200 L190 200 C186 186 182 168 184 146 C190 96 172 42 128 40 Z" fill="#1a0e06"/>
  <ellipse cx="128" cy="134" rx="40" ry="50" fill="url(#skin)"/>
  <path d="M90 104 C100 78 156 78 166 104 C150 92 106 92 90 104 Z" fill="#3a2010"/>
  <path d="M92 108 C86 130 88 152 96 172 M164 108 C170 130 168 152 160 172" stroke="#3a2010" stroke-width="6" fill="none" stroke-linecap="round"/>
  ${eye(112, 130, '#5a3a1a', 10)}${eye(144, 130, '#5a3a1a', 10)}
  <path d="M101 117 Q112 111 122 116 M134 116 Q144 111 155 117" stroke="#3a1c0c" stroke-width="3" fill="none" stroke-linecap="round"/>
  <path d="M129 132 C127 142 125 148 123 152 Q128 155 134 152" stroke="#9a5e40" stroke-width="2" fill="none" stroke-linecap="round"/>
  <path d="M114 164 Q128 174 142 164" stroke="#8a3424" stroke-width="3.5" fill="none" stroke-linecap="round"/>
  <path d="M114 164 Q128 169 142 164" stroke="#c46a5a" stroke-width="1.5" fill="none"/>
  <circle cx="102" cy="152" r="8" fill="#f08a78" opacity="0.25"/><circle cx="154" cy="152" r="8" fill="#f08a78" opacity="0.25"/>
  <rect x="60" y="120" width="136" height="110" fill="url(#lamp)"/>
  <path d="M72 196 C96 180 160 180 184 196 L196 256 L60 256 Z" fill="url(#scarf)" stroke="#0c3a20" stroke-width="3"/>
  <path d="M84 204 C110 194 146 194 172 204 M78 224 C110 212 146 212 178 224" stroke="#9ae0b4" stroke-opacity="0.35" stroke-width="2.5" fill="none"/>
  <path d="M128 200 V214" stroke="#c9a24a" stroke-width="2"/>
  <circle cx="128" cy="222" r="10" fill="#e8c35a" stroke="#6b5320" stroke-width="2.5"/><path d="M124 222 h8 M128 218 v8" stroke="#6b5320" stroke-width="1.8"/>
  <path d="M88 50 C104 36 124 32 140 34" stroke="#c48a52" stroke-opacity="0.6" stroke-width="4" fill="none" stroke-linecap="round"/>`;
}

/** Skelett: rissiger Schädel unter zerfetzter Kapuze, kaltes Glühen in den Augenhöhlen. */
function skeleton(): string {
  return `<defs>
    <radialGradient id="bone" cx="0.4" cy="0.32" r="0.8"><stop offset="0" stop-color="#fbf4e2"/><stop offset="0.55" stop-color="#cfc3a2"/><stop offset="1" stop-color="#6e6450"/></radialGradient>
    <radialGradient id="socket" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#d8fbff"/><stop offset="0.3" stop-color="#46c8e6"/><stop offset="0.7" stop-color="#0a2a33"/><stop offset="1" stop-color="#030607"/></radialGradient>
    <linearGradient id="rag" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a3f44"/><stop offset="1" stop-color="#0d0f11"/></linearGradient>
  </defs>
  ${backdrop('#5f8a96', '#1e3740', '#060c0f', '#a8f0ff')}
  <ellipse cx="128" cy="200" rx="120" ry="30" fill="#bfe8f5" opacity="0.14" filter="url(#softer)"/>
  <path d="M128 24 C62 24 34 92 40 150 C44 196 30 230 22 256 L234 256 C226 230 212 196 216 150 C222 92 194 24 128 24 Z" fill="url(#rag)"/>
  <path d="M30 256 l14 -26 l8 18 l12 -24 l10 22 M226 256 l-14 -26 l-8 18 l-12 -24 l-10 22" stroke="#050607" stroke-width="3" fill="none"/>
  <path d="M128 44 C80 44 60 82 64 122 C66 146 76 158 86 166 L88 192 C102 208 154 208 168 192 L170 166 C180 158 190 146 192 122 C196 82 176 44 128 44 Z" fill="url(#bone)" stroke="#2c271c" stroke-width="4"/>
  <path d="M170 70 C186 92 188 130 172 160 C180 126 180 96 170 70 Z" fill="#3e3626" opacity="0.4"/>
  <g filter="url(#glow)" opacity="0.85"><circle cx="102" cy="124" r="17" fill="#3cd6f5"/><circle cx="154" cy="124" r="17" fill="#3cd6f5"/></g>
  <path d="M82 126 C82 104 122 104 120 128 C118 148 84 148 82 126 Z" fill="url(#socket)"/>
  <path d="M174 126 C174 104 134 104 136 128 C138 148 172 148 174 126 Z" fill="url(#socket)"/>
  <path d="M128 144 L119 166 Q128 170 137 166 Z" fill="#1c1810"/>
  <path d="M96 182 H160" stroke="#2c271c" stroke-width="3.5" stroke-linecap="round"/>
  <path d="M104 176 V196 M116 176 V200 M128 176 V201 M140 176 V200 M152 176 V196" stroke="#2c271c" stroke-width="3" stroke-linecap="round"/>
  <path d="M100 56 l10 20 l-7 13 l9 12 M168 92 l-12 6 l-4 12" stroke="#4a4232" stroke-width="2.2" fill="none" stroke-linejoin="round"/>
  <path d="M104 58 C116 50 132 48 146 52" stroke="#fffaf0" stroke-opacity="0.7" stroke-width="5" fill="none" stroke-linecap="round"/>`;
}

/** Seeschlange taucht aus dem Wasser auf: glühendes Auge, Reißzähne, Gischt. */
function monster(): string {
  return `<defs>
  <linearGradient id="skinS" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7aa684"/><stop offset="0.5" stop-color="#2f5240"/><stop offset="1" stop-color="#0e2018"/></linearGradient>
  <linearGradient id="belly" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d9cf96"/><stop offset="1" stop-color="#6d6a44"/></linearGradient>
  <radialGradient id="eye"><stop offset="0" stop-color="#fffbc2"/><stop offset="0.5" stop-color="#d8ff4a"/><stop offset="1" stop-color="#3f8f12"/></radialGradient>
  <linearGradient id="water" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a8696" stop-opacity="0.92"/><stop offset="1" stop-color="#041013"/></linearGradient>
  <linearGradient id="fin" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a8382f"/><stop offset="1" stop-color="#3a0f0d"/></linearGradient>
  </defs>
  ${backdrop('#3d7f8a', '#123238', '#03090b', '#b8f4ff')}
  <g transform="translate(-24 26)">
  <path d="M60 250 C52 196 66 150 100 118 C126 94 150 84 172 70" fill="none" stroke="#06110c" stroke-width="60" stroke-linecap="round"/>
  <path d="M60 250 C52 196 66 150 100 118 C126 94 150 84 172 70" fill="none" stroke="url(#skinS)" stroke-width="50" stroke-linecap="round"/>
  <path d="M44 236 C42 200 50 168 72 140" fill="none" stroke="url(#belly)" stroke-width="12" stroke-linecap="round" opacity="0.85"/>
  <path d="M86 104 l-12 -26 l20 16 l-2 -30 l18 24 l4 -30 l14 28 l10 -26 l6 30" fill="url(#fin)" stroke="#1d0605" stroke-width="3" stroke-linejoin="round"/>
  <path d="M120 60 C150 34 206 36 226 62 C236 76 232 92 216 100 L176 112 C150 118 124 104 116 88 C112 78 112 68 120 60 Z" fill="url(#skinS)" stroke="#07120d" stroke-width="5" stroke-linejoin="round"/>
  <path d="M150 104 L214 98 C222 112 214 128 196 132 C176 136 158 126 150 112 Z" fill="#3a1412" stroke="#07120d" stroke-width="5" stroke-linejoin="round"/>
  <path d="M160 106 l5 11 l5 -10 l6 12 l5 -12 l6 11 l5 -12 l6 10 l5 -11" fill="none" stroke="#f1ead0" stroke-width="4" stroke-linejoin="round"/>
  <path d="M168 128 l4 -9 l5 8 l5 -9 l5 8 l5 -9" fill="none" stroke="#f1ead0" stroke-width="3.5" stroke-linejoin="round"/>
  <circle cx="171" cy="65" r="18" fill="#d8ff4a" opacity="0.6" filter="url(#glow)"/>
  <path d="M152 68 C160 54 182 52 190 64 C182 76 162 78 152 68 Z" fill="url(#eye)" stroke="#07120d" stroke-width="3"/>
  <ellipse cx="171" cy="65" rx="3" ry="9" fill="#0b1a05"/>
  <path d="M146 56 C160 44 184 42 198 54" fill="none" stroke="#07120d" stroke-width="6" stroke-linecap="round"/>
  <path d="M128 70 C134 62 142 60 148 62 M70 170 C76 150 88 134 102 122" fill="none" stroke="#bfe0c0" stroke-opacity="0.5" stroke-width="4" stroke-linecap="round"/>
  <g fill="#9fc2a0" fill-opacity="0.22"><path d="M96 150 a8 6 0 0 1 16 0 a8 6 0 0 1 -16 0z"/><path d="M80 176 a8 6 0 0 1 16 0 a8 6 0 0 1 -16 0z"/><path d="M110 128 a8 6 0 0 1 16 0 a8 6 0 0 1 -16 0z"/><path d="M72 204 a8 6 0 0 1 16 0 a8 6 0 0 1 -16 0z"/></g>
  </g>
  <path d="M0 214 C40 204 80 222 128 212 C176 202 216 220 256 210 L256 256 L0 256 Z" fill="url(#water)"/>
  <ellipse cx="70" cy="214" rx="50" ry="10" fill="#e8fbff" opacity="0.35" filter="url(#glow)"/>
  <path d="M14 214 C44 206 74 220 104 212 M150 208 C180 200 214 216 244 208" fill="none" stroke="#d8f4ff" stroke-opacity="0.6" stroke-width="3" stroke-linecap="round"/>
  <path d="M200 132 C202 146 198 160 202 176" fill="none" stroke="#7fc6d6" stroke-opacity="0.6" stroke-width="3" stroke-linecap="round"/>
  <circle cx="203" cy="186" r="3" fill="#7fc6d6" fill-opacity="0.7"/>`;
}

/** Wolf: graues Fell, gelbe Augen, gefletschte Zähne, Mondlicht von oben links. */
function beast(): string {
  return `<defs>
    <linearGradient id="fur" x1="0" y1="0" x2="0.6" y2="1"><stop offset="0" stop-color="#c9c4ba"/><stop offset="0.5" stop-color="#7a746a"/><stop offset="1" stop-color="#2a2620"/></linearGradient>
    <linearGradient id="muzzle" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e8e2d6"/><stop offset="1" stop-color="#8a8276"/></linearGradient>
    <radialGradient id="iris"><stop offset="0" stop-color="#fff4a0"/><stop offset="0.6" stop-color="#e0a020"/><stop offset="1" stop-color="#7a4a08"/></radialGradient>
  </defs>
  ${backdrop('#8aa0c0', '#2c3a52', '#080c14', '#e8f0ff')}
  <ellipse cx="128" cy="240" rx="116" ry="36" fill="#000" opacity="0.5" filter="url(#softer)"/>
  <path d="M20 256 C30 200 70 176 128 172 C186 176 226 200 236 256 Z" fill="url(#fur)"/>
  <path d="M60 104 L52 30 L104 78 Z M196 104 L204 30 L152 78 Z" fill="url(#fur)" stroke="#1c1914" stroke-width="3" stroke-linejoin="round"/>
  <path d="M64 92 L60 46 L92 76 Z M192 92 L196 46 L164 76 Z" fill="#5a3a34"/>
  <path d="M128 60 C80 60 52 96 56 140 C60 176 92 200 128 220 C164 200 196 176 200 140 C204 96 176 60 128 60 Z" fill="url(#fur)" stroke="#1c1914" stroke-width="3"/>
  <path d="M60 140 l-18 10 l20 4 l-14 14 l22 -2 M196 140 l18 10 l-20 4 l14 14 l-22 -2" stroke="#3a352c" stroke-width="3" fill="none" stroke-linejoin="round"/>
  <path d="M104 130 C100 170 108 200 128 214 C148 200 156 170 152 130 C144 120 112 120 104 130 Z" fill="url(#muzzle)"/>
  <path d="M110 196 C118 210 138 210 146 196 L140 204 L134 198 L128 206 L122 198 L116 204 Z" fill="#5a1a14" stroke="#1c1914" stroke-width="2"/>
  <path d="M114 198 l3 8 l3 -7 M136 199 l3 7 l3 -8" fill="#f4efe2"/>
  <ellipse cx="128" cy="168" rx="14" ry="10" fill="#141210"/><ellipse cx="124" cy="164" rx="4" ry="2.5" fill="#fff" opacity="0.5"/>
  <path d="M128 178 V190" stroke="#141210" stroke-width="3"/>
  <circle cx="102" cy="122" r="14" fill="#e0a020" opacity="0.45" filter="url(#glow)"/><circle cx="154" cy="122" r="14" fill="#e0a020" opacity="0.45" filter="url(#glow)"/>
  <path d="M88 124 Q102 110 116 122 Q102 132 88 124 Z" fill="url(#iris)" stroke="#141210" stroke-width="2.5"/>
  <path d="M168 124 Q154 110 140 122 Q154 132 168 124 Z" fill="url(#iris)" stroke="#141210" stroke-width="2.5"/>
  <ellipse cx="102" cy="122" rx="2.5" ry="6" fill="#141210"/><ellipse cx="154" cy="122" rx="2.5" ry="6" fill="#141210"/>
  <path d="M84 110 Q102 100 118 112 M172 110 Q154 100 138 112" stroke="#2a2620" stroke-width="4" fill="none" stroke-linecap="round"/>
  <path d="M90 74 C108 64 130 62 150 68 M66 150 C72 170 86 186 102 196" stroke="#f4f0e8" stroke-opacity="0.45" stroke-width="3" fill="none" stroke-linecap="round"/>`;
}

/** Drache: roter Schuppenkopf im Profil, Hörner, glühendes Auge, Glut und Rauch. */
function dragon(): string {
  return `<defs>
    <linearGradient id="scale" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f06a3a"/><stop offset="0.5" stop-color="#9a1e14"/><stop offset="1" stop-color="#3a0806"/></linearGradient>
    <linearGradient id="horn" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#f4e6c4"/><stop offset="1" stop-color="#6a5a3a"/></linearGradient>
    <radialGradient id="eyeD"><stop offset="0" stop-color="#fffbd0"/><stop offset="0.5" stop-color="#ffb020"/><stop offset="1" stop-color="#a03a00"/></radialGradient>
  </defs>
  ${backdrop('#ff9a4a', '#6a1a0a', '#120402', '#ffd080')}
  <g filter="url(#soft)" fill="#ffb050" opacity="0.5"><circle cx="200" cy="200" r="6"/><circle cx="220" cy="170" r="4"/><circle cx="180" cy="226" r="5"/></g>
  <path d="M30 256 C40 210 60 180 84 160 L120 200 C110 220 104 240 104 256 Z" fill="url(#scale)" stroke="#1a0402" stroke-width="4"/>
  <path d="M70 70 C50 40 40 24 26 14 C56 22 80 40 96 64 Z M100 58 C92 30 92 14 86 0 C108 16 120 36 122 58 Z" fill="url(#horn)" stroke="#2a1a08" stroke-width="3"/>
  <path d="M64 90 C70 60 110 48 140 60 C170 70 200 92 230 104 C242 110 244 124 232 130 L196 138 C210 150 214 166 200 172 C170 176 140 170 116 186 C96 198 70 190 60 164 C50 140 56 110 64 90 Z" fill="url(#scale)" stroke="#1a0402" stroke-width="5" stroke-linejoin="round"/>
  <path d="M196 138 C180 146 150 150 126 150" stroke="#1a0402" stroke-width="4" fill="none"/>
  <path d="M150 140 l6 10 l5 -9 l6 10 l5 -10 l6 9 l5 -10" fill="#f4efe2" stroke="#1a0402" stroke-width="1.5"/>
  <circle cx="226" cy="114" r="3" fill="#1a0402"/>
  <circle cx="118" cy="96" r="18" fill="#ffb020" opacity="0.55" filter="url(#glow)"/>
  <path d="M100 98 C108 84 130 84 136 96 C128 106 108 108 100 98 Z" fill="url(#eyeD)" stroke="#1a0402" stroke-width="3"/>
  <ellipse cx="118" cy="96" rx="2.5" ry="8" fill="#1a0402"/>
  <path d="M94 84 C110 70 134 72 146 84" stroke="#1a0402" stroke-width="6" fill="none" stroke-linecap="round"/>
  <g fill="none" stroke="#3a0806" stroke-width="2" opacity="0.7"><path d="M80 120 q8 -8 16 0 q8 -8 16 0"/><path d="M72 146 q8 -8 16 0 q8 -8 16 0"/><path d="M150 112 q8 -8 16 0 q8 -8 16 0"/></g>
  <path d="M84 70 C110 58 140 60 170 76" stroke="#ffd0a0" stroke-opacity="0.55" stroke-width="4" fill="none" stroke-linecap="round"/>
  <path d="M236 130 C246 150 238 170 250 190" stroke="#c8c0b8" stroke-opacity="0.35" stroke-width="8" fill="none" stroke-linecap="round" filter="url(#glow)"/>`;
}

/** Schleim: durchscheinende grüne Masse, Blasen, ein halb aufgelöster Schädel darin. */
function ooze(): string {
  return `<defs>
    <radialGradient id="goo" cx="0.38" cy="0.3" r="0.8"><stop offset="0" stop-color="#d8ff9a" stop-opacity="0.95"/><stop offset="0.45" stop-color="#5ac83a" stop-opacity="0.85"/><stop offset="1" stop-color="#0e3a10" stop-opacity="0.95"/></radialGradient>
    <radialGradient id="bub" cx="0.35" cy="0.35" r="0.6"><stop offset="0" stop-color="#fff" stop-opacity="0.9"/><stop offset="1" stop-color="#9aff7a" stop-opacity="0.1"/></radialGradient>
  </defs>
  ${backdrop('#6a8a5a', '#1e2e1a', '#050a04', '#d0ffb0')}
  <ellipse cx="128" cy="236" rx="118" ry="26" fill="#7aff5a" opacity="0.22" filter="url(#softer)"/>
  <path d="M22 236 C16 180 40 120 70 90 C96 62 120 50 140 56 C176 64 210 96 226 140 C238 176 240 210 234 236 C200 248 60 250 22 236 Z" fill="url(#goo)" stroke="#0a2a08" stroke-width="4"/>
  <g opacity="0.55">
    <path d="M100 150 C100 126 156 126 156 150 C156 166 148 172 146 182 L110 182 C108 172 100 166 100 150 Z" fill="#e8e0c0"/>
    <circle cx="116" cy="152" r="8" fill="#1a2a10"/><circle cx="140" cy="152" r="8" fill="#1a2a10"/>
    <path d="M118 176 v8 M128 176 v9 M138 176 v8" stroke="#1a2a10" stroke-width="3"/>
  </g>
  <circle cx="70" cy="180" r="12" fill="url(#bub)"/><circle cx="182" cy="120" r="9" fill="url(#bub)"/><circle cx="196" cy="196" r="14" fill="url(#bub)"/><circle cx="96" cy="100" r="6" fill="url(#bub)"/><circle cx="160" cy="214" r="5" fill="url(#bub)"/>
  <path d="M70 96 C90 72 116 60 138 62" stroke="#fff" stroke-opacity="0.7" stroke-width="6" fill="none" stroke-linecap="round"/>
  <path d="M60 236 C58 246 62 252 66 256 M200 238 C204 246 200 252 196 256" stroke="#5ac83a" stroke-width="6" fill="none" stroke-linecap="round" opacity="0.8"/>`;
}

/** Wiedergänger: fahle, eingefallene Haut, trübe Augen, Nähte und zerrissenes Hemd. */
function zombie(): string {
  return `<defs>
    <radialGradient id="rot" cx="0.4" cy="0.35" r="0.8"><stop offset="0" stop-color="#c8d0a0"/><stop offset="0.55" stop-color="#7a8a5a"/><stop offset="1" stop-color="#2e3a22"/></radialGradient>
    <linearGradient id="shirt" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6a5a4a"/><stop offset="1" stop-color="#1e1812"/></linearGradient>
  </defs>
  ${backdrop('#8a9a7a', '#2a3424', '#080a06', '#e0f0c0')}
  <ellipse cx="128" cy="238" rx="116" ry="34" fill="#000" opacity="0.5" filter="url(#softer)"/>
  <path d="M18 256 C24 206 64 186 104 182 L152 182 C192 186 232 206 238 256 Z" fill="url(#shirt)"/>
  <path d="M60 226 l14 -16 l6 18 l10 -14 M196 230 l-12 -18 l-8 16" stroke="#0e0a06" stroke-width="3" fill="none"/>
  <path d="M110 160 L108 192 C120 200 136 200 148 192 L146 160 Z" fill="#5e6c44"/>
  <path d="M128 52 C88 52 72 86 74 122 C76 156 96 182 128 186 C160 182 180 156 182 122 C184 86 168 52 128 52 Z" fill="url(#rot)" stroke="#1e2414" stroke-width="3"/>
  <path d="M84 70 C96 60 116 56 136 58 M80 90 C92 80 100 70 120 66" stroke="#3a3426" stroke-width="5" fill="none" stroke-linecap="round" opacity="0.8"/>
  <path d="M90 116 C92 104 120 102 120 118 C120 132 92 132 90 116 Z M166 116 C164 104 136 102 136 118 C136 132 164 132 166 116 Z" fill="#2a2a1a"/>
  <circle cx="105" cy="118" r="7" fill="#d8dcc8"/><circle cx="151" cy="118" r="7" fill="#d8dcc8"/>
  <circle cx="105" cy="118" r="2.5" fill="#8a8e7a"/><circle cx="151" cy="118" r="2.5" fill="#8a8e7a"/>
  <path d="M124 124 L118 146 Q128 150 136 146 L132 124" fill="#4a5434"/>
  <path d="M104 164 Q128 174 152 164 L148 170 Q128 180 108 170 Z" fill="#2a1a12"/>
  <path d="M112 166 v5 M120 167 v6 M128 168 v6 M136 167 v6 M144 166 v5" stroke="#c8c0a0" stroke-width="2.5"/>
  <path d="M150 80 l14 22 M152 86 l8 -4 M156 92 l8 -4 M160 98 l8 -4" stroke="#2a1a12" stroke-width="2" fill="none"/>
  <path d="M86 140 C90 150 96 156 100 160" stroke="#6a2a1a" stroke-width="4" fill="none" opacity="0.6"/>
  <path d="M100 64 C112 58 128 56 142 60" stroke="#f0f4d8" stroke-opacity="0.5" stroke-width="4" fill="none" stroke-linecap="round"/>`;
}

/** Grauen: violette Masse aus Tentakeln mit vielen Augen, kaltes Licht. */
function horror(): string {
  return `<defs>
    <radialGradient id="flesh" cx="0.4" cy="0.35" r="0.8"><stop offset="0" stop-color="#c890d8"/><stop offset="0.5" stop-color="#5a2a6a"/><stop offset="1" stop-color="#16061c"/></radialGradient>
    <linearGradient id="tent" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7a3a8a"/><stop offset="1" stop-color="#1a0620"/></linearGradient>
    <radialGradient id="eyeH"><stop offset="0" stop-color="#fffbe0"/><stop offset="0.5" stop-color="#f0e060"/><stop offset="1" stop-color="#7a6a10"/></radialGradient>
  </defs>
  ${backdrop('#7a6aa0', '#24183a', '#06040c', '#d8c8ff')}
  <g fill="none" stroke="url(#tent)" stroke-linecap="round">
    <path d="M70 170 C40 190 30 220 46 256" stroke-width="22"/><path d="M100 186 C92 214 100 236 86 256" stroke-width="18"/>
    <path d="M160 186 C170 214 160 236 176 256" stroke-width="18"/><path d="M190 168 C220 186 236 214 222 256" stroke-width="22"/>
    <path d="M60 130 C30 120 16 140 10 166" stroke-width="14"/><path d="M196 124 C228 110 244 130 250 150" stroke-width="14"/>
  </g>
  <g fill="#e0b0f0" opacity="0.5"><circle cx="40" cy="206" r="3"/><circle cx="48" cy="226" r="3"/><circle cx="222" cy="210" r="3"/><circle cx="226" cy="230" r="3"/></g>
  <path d="M128 50 C76 50 54 96 60 140 C64 172 92 196 128 198 C164 196 192 172 196 140 C202 96 180 50 128 50 Z" fill="url(#flesh)" stroke="#0e0412" stroke-width="4"/>
  <g filter="url(#glow)" fill="#f0e060" opacity="0.5"><circle cx="128" cy="112" r="18"/><circle cx="92" cy="132" r="10"/><circle cx="164" cy="132" r="10"/></g>
  <circle cx="128" cy="112" r="16" fill="url(#eyeH)" stroke="#0e0412" stroke-width="3"/><ellipse cx="128" cy="112" rx="4" ry="11" fill="#0e0412"/>
  <circle cx="92" cy="134" r="9" fill="url(#eyeH)" stroke="#0e0412" stroke-width="2.5"/><circle cx="92" cy="134" r="3" fill="#0e0412"/>
  <circle cx="164" cy="134" r="9" fill="url(#eyeH)" stroke="#0e0412" stroke-width="2.5"/><circle cx="164" cy="134" r="3" fill="#0e0412"/>
  <circle cx="104" cy="84" r="6" fill="url(#eyeH)" stroke="#0e0412" stroke-width="2"/><circle cx="154" cy="82" r="5" fill="url(#eyeH)" stroke="#0e0412" stroke-width="2"/>
  <circle cx="140" cy="160" r="5" fill="url(#eyeH)" stroke="#0e0412" stroke-width="2"/>
  <path d="M104 168 Q128 186 152 168 Q128 178 104 168 Z" fill="#0e0412"/>
  <path d="M110 170 l3 6 l3 -5 l3 6 l3 -6 l3 6 l3 -6 l3 6 l3 -5 l3 5" stroke="#f0e8f8" stroke-width="2" fill="none"/>
  <path d="M84 70 C100 58 122 54 142 58" stroke="#f0d8ff" stroke-opacity="0.55" stroke-width="4" fill="none" stroke-linecap="round"/>`;
}

/** Agent: dunkler Anzug, weißes Hemd, schmale Krawatte, Sonnenbrille, Ohrhörer. */
function agent(): string {
  return `<defs>
    <radialGradient id="skin" cx="0.4" cy="0.35" r="0.8"><stop offset="0" stop-color="#f0c8a8"/><stop offset="0.6" stop-color="#c08868"/><stop offset="1" stop-color="#6a4232"/></radialGradient>
    <linearGradient id="suit" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a4250"/><stop offset="1" stop-color="#0c0e12"/></linearGradient>
    <linearGradient id="glass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5a6a80"/><stop offset="0.4" stop-color="#10141a"/><stop offset="1" stop-color="#020304"/></linearGradient>
  </defs>
  ${backdrop('#8ab0a0', '#24403a', '#050c0a', '#e0fff0')}
  <ellipse cx="128" cy="240" rx="116" ry="34" fill="#000" opacity="0.5" filter="url(#softer)"/>
  <path d="M10 256 C16 206 56 186 100 180 L156 180 C200 186 240 206 246 256 Z" fill="url(#suit)"/>
  <path d="M100 180 L128 250 L156 180 L146 178 L128 210 L110 178 Z" fill="#eef0f2"/>
  <path d="M122 196 L128 190 L134 196 L130 246 L128 250 L126 246 Z" fill="#1a1e26"/>
  <path d="M100 180 L84 206 L118 240 Z M156 180 L172 206 L138 240 Z" fill="#20252e" stroke="#06080a" stroke-width="2"/>
  <path d="M108 156 L108 186 C118 194 138 194 148 186 L148 156 Z" fill="#a8745a"/>
  <ellipse cx="128" cy="120" rx="40" ry="50" fill="url(#skin)"/>
  <path d="M152 84 C174 102 172 148 146 168 C158 140 158 110 152 84 Z" fill="#5a3426" opacity="0.32"/>
  <path d="M88 108 C82 70 106 56 130 58 C158 58 178 74 170 110 C164 88 148 78 128 80 C110 80 96 90 88 108 Z" fill="#1c1612"/>
  <path d="M90 116 H166 L162 132 C156 142 140 142 134 132 L130 122 H126 L122 132 C116 142 100 142 94 132 Z" fill="url(#glass)" stroke="#020304" stroke-width="2.5"/>
  <path d="M96 120 L110 120 M140 120 L154 120" stroke="#9ab0c8" stroke-opacity="0.6" stroke-width="2" stroke-linecap="round"/>
  <path d="M128 132 C126 142 124 148 121 152 Q128 156 135 152" stroke="#8a5a44" stroke-width="2" fill="none" stroke-linecap="round"/>
  <path d="M114 164 Q128 168 142 164" stroke="#6a3a2a" stroke-width="3" fill="none" stroke-linecap="round"/>
  <path d="M168 120 C176 124 178 136 172 144 C176 156 172 170 162 180" stroke="#d8dce0" stroke-width="2" fill="none"/>
  <circle cx="168" cy="122" r="4" fill="#2a2e34"/>
  <path d="M96 70 C110 62 128 60 144 64" stroke="#8a7a6a" stroke-opacity="0.5" stroke-width="3" fill="none" stroke-linecap="round"/>`;
}

const ART: Record<SampleToken, () => string> = {
  hero,
  monster,
  npc,
  dwarf,
  skeleton,
  beast,
  dragon,
  ooze,
  zombie,
  horror,
  agent,
};

/** Porträt als SVG (256 × 256); gemeinsamer Feinschliff: Körnung und Abdunklung zum Rand. */
export function tokenSvg(kind: SampleToken): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}"><defs>${FILTERS}</defs>${ART[kind]()}<rect width="${SIZE}" height="${SIZE}" filter="url(#grain)" opacity="0.45"/><rect width="${SIZE}" height="${SIZE}" fill="url(#vignette)"/></svg>`;
}
