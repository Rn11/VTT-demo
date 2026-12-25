import { flyMeters } from './movement';
import { FT_TO_M } from './range';
import { fieldNumber } from './sheets';
import type { Character } from './types';

/**
 * Gestaltwandler (D&D 5e) mit eigenem Tempo je Gestalt: Werwolf („12 m (nur in Wolfsgestalt)“),
 * Quasit („… einer Kröte (12 m, Schwimmen 12 m)“), Vampir. Gelesen aus dem Bogen, damit es auch bei
 * schon gesetzten und eigenen Monstern geht; die übrigen Werte bleiben gleich.
 */
export interface ShapeSpeed {
  /** Bezeichnung aus dem Text; leer = Gestalt ohne Flügel (Sukkubus als Humanoider). */
  label: string;
  /** Meter. */
  speed: number;
  fly: number;
}

type Values = Character['values'];

/** Bogenwerte: gewählte Gestalt und eigenes Tempo, solange sie gilt. */
export const SPEED_SHAPE_KEY = 'speedShape';
const OWN_SPEED_KEY = 'ownSpeed';
const OWN_FLY_KEY = 'ownFlySpeed';

/** Längere Angaben sind kein Tempo. */
const NOTE_MAX = 80;
const NUMBER = String.raw`(\d+(?:[.,]\d+)?)\s*(m|ft\.?)(?!\p{L})`;
const FORM_ONLY = new RegExp(String.raw`^${NUMBER}\s*\((?:nur in\s+)?([^()]+?)(\s+only)?\)$`, 'iu');
const SHAPE = new RegExp(
  String.raw`(?:[:,]\s+(?:or\s+|oder\s+)?|(?<!\p{L})(?=(?:eine|an?\s)))(?:(eines)\s+|(?:eine[rnm]?|an?)\s+)?((?:\p{L}+\s+){0,3}?\p{L}+)\s+\((?:Bewegungsrate\s+|Speed\s+)?${NUMBER}([^)]*)`,
  'giu',
);
const FLY_RATE = /(?:flugbewegungsrate|fly speed)\s*(?=\d)/i;
const TRUE_FORM_FLIGHT =
  /flugbewegungsrate nur in seiner wahren gestalt|fly speed is available only in its true form/i;
const SHIFTS = /gestalt|shape-shift|shapechanger/i;

const meters = (n: string, unit: string): number => {
  const value = Number(n.replace(',', '.'));
  return unit.toLowerCase() === 'm' ? value : Math.round(value * FT_TO_M * 10) / 10;
};

/** Mehrfache Leerzeichen zusammengezogen: hält die Suche auch bei Unsinn im Bogen schnell. */
const text = (v: unknown): string => (typeof v === 'string' ? v.replace(/[^\S\n]+/g, ' ') : '');

/** Gestalten mit eigenem Tempo laut Bogentext; leer = keine. */
export function shapeSpeeds(values: Values): ShapeSpeed[] {
  const own = ownSpeed(values);
  const notes = text(values['skills'])
    .split(/\n|,\s+/)
    .filter((part) => part.length <= NOTE_MAX)
    .flatMap((part): ShapeSpeed[] => {
      const m = FORM_ONLY.exec(part.trim());
      const marked = m && (m[4] || /\(nur in/i.test(part));
      return marked ? [{ label: m[3]!, speed: meters(m[1]!, m[2]!), fly: own.fly }] : [];
    });
  const lines = [values['features'], values['attacks']]
    .flatMap((v) => text(v).split('\n'))
    .filter((line) => SHIFTS.test(line));
  const shapes = lines.flatMap((line) =>
    [...line.matchAll(SHAPE)].map((m) => ({
      // „eines Tausendfüßlers“ → „Tausendfüßler“.
      label: m[1] ? m[2]!.replace(/s$/, '') : m[2]!,
      speed: meters(m[3]!, m[4]!),
      fly: flyMeters(m[5]!.replace(FLY_RATE, 'fly ')),
    })),
  );
  const grounded = own.fly > 0 && lines.some((line) => TRUE_FORM_FLIGHT.test(line));
  return [...notes, ...shapes, ...(grounded ? [{ label: '', speed: own.speed, fly: 0 }] : [])];
}

const shaped = (values: Values): boolean =>
  values[OWN_SPEED_KEY] !== undefined && values[OWN_SPEED_KEY] !== '';

/** Tempo der wahren Gestalt. */
function ownSpeed(values: Values): { speed: number; fly: number } {
  const [speed, fly] = shaped(values)
    ? [values[OWN_SPEED_KEY], values[OWN_FLY_KEY]]
    : [values['speed'], values['flySpeed']];
  return { speed: fieldNumber(speed) ?? 0, fly: fieldNumber(fly) ?? 0 };
}

/** Gewählte Gestalt; null = wahre Gestalt. */
export const currentShape = (values: Values): string | null =>
  shaped(values) ? text(values[SPEED_SHAPE_KEY]) : null;

/** Bogenwerte beim Wechsel; null = zurück in die wahre Gestalt. */
export function shapeSpeedValues(values: Values, shape: ShapeSpeed | null): Values {
  const own = ownSpeed(values);
  return shape
    ? {
        speed: shape.speed,
        flySpeed: shape.fly,
        [SPEED_SHAPE_KEY]: shape.label,
        [OWN_SPEED_KEY]: own.speed,
        [OWN_FLY_KEY]: own.fly,
      }
    : {
        speed: own.speed,
        flySpeed: own.fly,
        [SPEED_SHAPE_KEY]: '',
        [OWN_SPEED_KEY]: '',
        [OWN_FLY_KEY]: '',
      };
}
