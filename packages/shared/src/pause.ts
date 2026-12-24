import { z } from 'zod';

/** Spiel anhalten (`adventures.paused`): Figuren der Spieler stehen still, Würfeln und Chat gehen weiter. */
export const pauseMessages = [
  z.object({ type: z.literal('game.pause'), paused: z.boolean() }),
] as const;

/**
 * Ruht diese Aktion eines Spielers, solange das Spiel angehalten ist? Alles, was Figuren auf der
 * Karte bewegt, dazu Türen und neues Licht (öffnen neue Sicht), liegende
 * Zauberflächen und Erkundungsrunden (stellen die Uhr vor). Die SL darf weiter alles.
 */
export function haltedByPause(msg: { type: string; maneuver?: unknown; mode?: unknown }): boolean {
  switch (msg.type) {
    case 'token.move':
    case 'token.moveMany':
    case 'token.undoMove':
    case 'token.elevate':
    case 'token.mount':
    case 'door.toggle':
    case 'door.try':
    case 'door.search':
    case 'crawl.next':
    case 'chest.try':
    case 'trap.disarm':
    case 'prop.use':
    case 'light.use':
    case 'area.move':
    case 'torch.light':
    case 'spell.light':
    case 'spell.use':
    case 'scroll.read':
      return true;
    case 'combat.maneuver':
      return msg.maneuver === 'shove' && msg.mode === 'push';
    default:
      return false;
  }
}
