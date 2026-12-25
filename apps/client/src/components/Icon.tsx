/**
 * Eigene Strich-Symbole (24×24, `currentColor`) statt Emojis: einheitlicher Look im
 * Dark-Fantasy-Stil, auf allen Systemen gleich. Alle Pfade selbst gezeichnet.
 */

const PATHS = {
  scroll:
    'M7 4h10a2 2 0 0 1 2 2v10 M5 4a2 2 0 0 1 2 2v12a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2v-2H9v2a2 2 0 0 1-4 0 M5 4a2 2 0 0 0-2 2v1h4 M10 9h5 M10 12h5',
  swords:
    'M4 4l11 11 M4 4h3l9 9 M20 4L9 15 M20 4h-3l-9 9 M7 14l3 3 M17 14l-3 3 M5 20l3-3 M19 20l-3-3',
  envelope: 'M4 6h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1z M3 7l9 6 9-6',
  shield: 'M12 3l7 3v5c0 5-3 8.5-7 10-4-1.5-7-5-7-10V6z M12 7v10 M8.5 11h7',
  music: 'M9 18V6l11-2v12 M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0z M20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  image: 'M4 5h16v14H4z M4 16l5-5 4 4 3-3 4 4 M15.5 9.5h.01',
  map: 'M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z M9 4v14 M15 6v14',
  book: 'M4 5c3-1 6-1 8 1v14c-2-2-5-2-8-1z M20 5c-3-1-6-1-8 1v14c2-2 5-2 8-1z M7 9h2 M15 9h2',
  quill: 'M20 3c-7 1-12 6-14 14 M20 3c0 6-4 11-11 12 M9 15l-3 2 M4 21h9 M14 7l-3 3',
  dice: 'M12 2l9 5v10l-9 5-9-5V7z M12 7l4.5 8h-9z M3 7l4.5 8 M21 7l-4.5 8 M12 2v5 M7.5 15L12 22l4.5-7',
  people:
    'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z M2.5 20c0-3.5 3-6 6.5-6s6.5 2.5 6.5 6 M16 4.5a3 3 0 0 1 0 6 M18 14c2 .5 3.5 2.5 3.5 5',
  speaker: 'M4 9h4l5-4v14l-5-4H4z M16.5 9a4 4 0 0 1 0 6 M19 6.5a7.5 7.5 0 0 1 0 11',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1 M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  eyeOff:
    'M3 3l18 18 M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3 3.9 M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7c1.9 0 3.5-.6 4.9-1.4 M9.9 9.9a3 3 0 0 0 4.2 4.2',
  speak: 'M4 5h16v11H10l-5 4v-4H4z M8 9.5h8 M8 12.5h5',
  whisper: 'M4 5h16v11H10l-5 4v-4H4z M9 10.5h.01 M12 10.5h.01 M15 10.5h.01',
  bell: 'M6 16v-5a6 6 0 0 1 12 0v5l2 2H4z M10 20.5a2 2 0 0 0 4 0',
  tree: 'M12 3l6 8h-3l4 6H5l4-6H6z M12 17v4',
  lock: 'M6 11h12a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1z M8 11V8a4 4 0 0 1 8 0v3 M12 15v2',
  pin: 'M12 21s-6-6.2-6-11a6 6 0 0 1 12 0c0 4.8-6 11-6 11z M12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  chair: 'M6 3h3v9 M6 3v18 M6 12h11v9 M6 16.5h11',
  candle: 'M9 11h6v10H9z M12 11V9 M12 9c-2-1.4-2-3.2 0-6 2 2.8 2 4.6 0 6z M6 21h12',
  chest: 'M4 11h16v9H4z M4 11a8 5 0 0 1 16 0 M4 14h16 M11 13h2v3h-2z',
  sparkle: 'M12 3l2 6.5L20.5 12 14 14.5 12 21l-2-6.5L3.5 12 10 9.5z',
  hourglass: 'M6 3h12 M6 21h12 M8 3c0 5 8 5.5 8 9s-8 4-8 9 M16 3c0 5-8 5.5-8 9s8 4 8 9',
  shuffle: 'M3 7h4l10 10h4 M3 17h4l3-3 M14 10l3-3h4 M18 4l3 3-3 3 M18 14l3 3-3 3',
  card: 'M7 3h10a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z M12 8l1.5 4L12 16l-1.5-4z',
  books: 'M4 4h4v16H4z M10 4h4v16h-4z M16 5.5l3.5-1 3 14.5-3.5 1z M4 8h4 M10 8h4',
  horseshoe:
    'M8 20H5v-3C3 9 6 3 12 3s9 6 7 14v3h-3 M8 20v-3c-2-6 0-10 4-10s6 4 4 10v3 M6 10h.01 M18 10h.01 M12 5h.01',
  pencil: 'M4 20l1-5L16 4l4 4L9 19z M13.5 6.5l4 4',
  copy: 'M9 9h11v11H9z M15 9V4H4v11h5',
  ruler: 'M3 16L16 3l5 5L8 21z M7 12l2 2 M10 9l2 2 M13 6l2 2 M5 14l1.5 1.5 M11 8l1.5 1.5',
  fog: 'M4 9h11a3 3 0 1 0-3-3 M2 13h16a3 3 0 1 1-3 3 M5 17h7 M3 5h4',
  wall: 'M3 5h18v14H3z M3 9.7h18 M3 14.3h18 M9 5v4.7 M15 5v4.7 M6 9.7v4.6 M12 9.7v4.6 M18 9.7v4.6 M9 14.3V19 M15 14.3V19',
  region:
    'M4 4h4 M10 4h4 M16 4h4v4 M20 10v4 M20 16v4h-4 M14 20h-4 M8 20H4v-4 M4 14v-4 M4 8V4 M12 8l4 4-4 4-4-4z',
  select: 'M3 8V3h5 M12 3h4v5 M3 12v4h5 M11 11l10 4-4.5 1.5L15 21z',
  pointer: 'M4 20L14 10 M18 9a3 3 0 1 0-6 0 3 3 0 0 0 6 0z M15 2v1.5 M20.5 9H22 M19.5 4.5l1-1',
  door: 'M5 21V4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v17 M3 21h18 M9 3v18 M15 12h.01',
  freehand: 'M3 17c3-6 5-6 6-2s3 4 5-1 4-6 7-3',
  line: 'M5 19L19 5 M5 19h.01 M19 5h.01',
  rect: 'M4 6h16v12H4z',
  circle: 'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16z',
  cone: 'M4 12l16-7v14z M4 12h.01',
  burst:
    'M12 2v4 M12 18v4 M2 12h4 M18 12h4 M5 5l3 3 M16 16l3 3 M5 19l3-3 M16 8l3-3 M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  text: 'M5 5h14 M12 5v14 M9 19h6',
  darkness: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M8 9a5 5 0 0 0 7 7 6 6 0 0 1-7-7z',
  eraser: 'M8 20l-4-4L14 6l6 6-8 8z M9 11l6 6 M8 20h12',
  poly: 'M12 3l8 6-3 11H7L4 9z',
  hex: 'M12 3l7.8 4.5v9L12 21l-7.8-4.5v-9z',
  brush: 'M14 4l6 6-7 7-6-6z M7 11l-3 3c-1 1-1 4-1 6 2 0 5 0 6-1l3-3',
  focus: 'M4 8V4h4 M16 4h4v4 M20 16v4h-4 M8 20H4v-4 M12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  stage: 'M3 4h18v13H3z M3 14l5-4 4 3 3-2 6 4 M8 21h8 M12 17v4',
  undo: 'M9 14L4 9l5-5 M4 9h10a6 6 0 0 1 0 12h-3',
  redo: 'M15 14l5-5-5-5 M20 9H10a6 6 0 0 0 0 12h3',
  trash: 'M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13 M10 11v6 M14 11v6',
  more: 'M5 12h.01 M12 12h.01 M19 12h.01',
  keyboard: 'M3 6h18v12H3z M7 10h.01 M11 10h.01 M15 10h.01 M7 14h10',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M3 12h18 M12 3c3 3 3 15 0 18 M12 3c-3 3-3 15 0 18',
  xcard: 'M6 3h12v18H6z M9 9l6 6 M15 9l-6 6',
  pause: 'M8 5v14 M16 5v14',
  play: 'M7 4l12 8-12 8z',
  back: 'M15 5l-7 7 7 7',
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13z M15.5 15.5L21 21',
  window: 'M10 5H4v15h15v-6 M14 4h6v6 M20 4l-9 9',
  wind: 'M3 9h11a3 3 0 1 0-3-3 M3 13h15a3 3 0 1 1-3 3 M3 17h7a2 2 0 1 1-2 2',
  folder: 'M3 6a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z',
} as const;

export type IconName = keyof typeof PATHS;
export const ICON_NAMES = Object.keys(PATHS) as IconName[];

export function Icon({ name, size = 16 }: { name: IconName; size?: number }) {
  return (
    <svg
      className="svg-icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
