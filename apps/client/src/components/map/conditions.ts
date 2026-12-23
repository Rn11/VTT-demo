import type { Condition } from '@vtt/shared';

/** Kurzsymbol je Zustand (Anzeige an der Figur). */
export const CONDITION_ICONS: Record<Condition, string> = {
  poisoned: '☣',
  unconscious: '☾',
  prone: '⤓',
  blinded: '◌',
  stunned: '✶',
  restrained: '⛓',
  frightened: '!',
  charmed: '♥',
  invisible: '◐',
  bleeding: '♦',
  concentrating: '◎',
  dead: '✝',
  burning: '♨',
  blessed: '✧',
  paralyzed: '‖',
  grappled: '✊',
  hidden: '◍',
  flying: '⇡',
  dying: '☠',
  turned: '☀',
};
