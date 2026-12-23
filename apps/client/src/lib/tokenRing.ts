import type { Stance, Token } from '@vtt/shared';

/** Ring einer Figur; `strong` = Besitzer oder Haltung (breites Farbband), sonst feine Figurenfarbe. */
export interface Ring {
  color: string;
  strong: boolean;
  /** Haltung für das Muster im Ring (Lesbarkeit); fehlt bei Besitzer- und Figurenfarbe. */
  stance?: Exclude<Stance, 'none'>;
}

/** Hell/dunkel verschieden, damit die Farben auch bei Rot-Grün-Schwäche unterscheidbar sind. */
export const STANCE_COLORS: Record<Exclude<Stance, 'none'>, string> = {
  friend: '#5fd3a6',
  neutral: '#f2d15c',
  foe: '#e23a2c',
};

/** Besitzerfarbe vor Haltung vor eigener Farbe der Figur. */
export function tokenRing(tok: Pick<Token, 'color' | 'stance'>, ownerColor: string | null): Ring {
  if (ownerColor) return { color: ownerColor, strong: true };
  if (tok.stance !== 'none')
    return { color: STANCE_COLORS[tok.stance], strong: true, stance: tok.stance };
  return { color: tok.color, strong: false };
}
