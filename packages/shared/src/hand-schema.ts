import { z } from 'zod';
import { MAX_SIDES } from './dice';

/** Höchstens so viele eingetragene Augen je Wurf (samt Wiederwurf und Explodieren). */
export const HAND_MAX_VALUES = 200;

/**
 * Echte Würfel (siehe hand.ts): Augen in der Folge, in der `handDice` danach fragt, oder
 * `server` = der Server würfelt. Fehlt die Angabe, fragt der Server Spieler mit Recht `ownDice` nach
 * (`dice.ask`), die Spielleitung nur bei `ask` (Schalter auf ihrem Gerät).
 */
export const handShape = {
  hand: z
    .union([
      z.literal('server'),
      z.literal('ask'),
      z.array(z.number().int().min(1).max(MAX_SIDES)).max(HAND_MAX_VALUES),
    ])
    .optional(),
};
