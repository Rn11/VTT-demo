import { z } from 'zod';

/**
 * Kartennotizen (Pins, wie Foundry Map Notes): Symbol auf der Karte mit Titel und Text,
 * z. B. Raumbeschreibung. Verborgene Pins bleiben SL-Notizen, aufgedeckte sehen alle.
 */

export const PIN_ICONS = ['info', 'alert', 'secret', 'star', 'door', 'treasure'] as const;
export type PinIcon = (typeof PIN_ICONS)[number];

export const PINS_MAX = 200;
export const PIN_TITLE_MAX = 60;
export const PIN_TEXT_MAX = 4000;

export interface Pin {
  id: string;
  x: number;
  y: number;
  title: string;
  text: string;
  icon: PinIcon;
  /** Spieler sehen den Pin samt Text. */
  visible: boolean;
  /** Verknüpftes Handout; Spieler bekommen die ID nur, wenn sie das Handout sehen dürfen. */
  handoutId: string | null;
}

const COORD_MAX = 100_000;
const coord = z.number().finite().min(-COORD_MAX).max(COORD_MAX);
const id = z.string().min(1).max(64);

export const pinSchema = z.object({
  /** Fehlt = neuer Pin (Server vergibt die ID). */
  id: id.optional(),
  x: coord,
  y: coord,
  title: z.string().trim().max(PIN_TITLE_MAX),
  text: z.string().max(PIN_TEXT_MAX),
  icon: z.enum(PIN_ICONS),
  visible: z.boolean(),
  /** Fehlt bei älteren Exporten. */
  handoutId: id.nullable().default(null),
});
export type PinInput = z.infer<typeof pinSchema>;

export const pinMessages = [
  /** Pin anlegen oder ersetzen (nur SL). */
  z.object({ type: z.literal('pin.save'), sceneId: id, pin: pinSchema }),
  z.object({ type: z.literal('pin.remove'), sceneId: id, id }),
  /** Alle Pins der Szene auf einmal auf- oder zudecken, auf Wunsch nur ein Symbol (nur SL). */
  z.object({
    type: z.literal('pin.reveal'),
    sceneId: id,
    visible: z.boolean(),
    icon: z.enum(PIN_ICONS).nullable(),
  }),
] as const;

/** Neuer Pin an einer Kartenstelle (Voreinstellung: verborgen, Info-Symbol). */
export function newPinInput(x: number, y: number): PinInput {
  return {
    x: Math.round(x),
    y: Math.round(y),
    title: '',
    text: '',
    icon: 'info',
    visible: false,
    handoutId: null,
  };
}

/** Pins für Spieler: nur aufgedeckte, Verknüpfung nur zu Handouts, die sie sehen dürfen. */
export function playerPins(
  pins: readonly Pin[],
  seesHandout: (handoutId: string) => boolean,
): Pin[] {
  return pins
    .filter((p) => p.visible)
    .map((p) => (p.handoutId && !seesHandout(p.handoutId) ? { ...p, handoutId: null } : p));
}

/** Pins, die ein gesammeltes Auf-/Zudecken ändert (`icon` null = alle Symbole). */
export function pinsToReveal(pins: readonly Pin[], visible: boolean, icon: PinIcon | null): Pin[] {
  return pins.filter((p) => p.visible !== visible && (!icon || p.icon === icon));
}
