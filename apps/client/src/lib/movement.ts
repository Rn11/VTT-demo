import {
  armorSpeedPenalty,
  buffSpeedFactor,
  speedFromValues,
  turnSpeed,
  type Combatant,
  type Token,
} from '@vtt/shared';
import type { GameState } from './store';
import { lang } from '../i18n';

export interface MoveBudget {
  moved: number;
  /** Erlaubte Bewegung im Zug; null = Bewegungsrate unbekannt (oder Bogen nicht sichtbar). */
  limit: number | null;
  dash: boolean;
}

/** Figur eines Kampfteilnehmers (direkt oder über den Bogen). */
function combatantToken(s: GameState, c: Combatant): Token | undefined {
  if (c.tokenId) return s.tokens[c.tokenId];
  return c.characterId
    ? Object.values(s.tokens).find((t) => t.characterId === c.characterId)
    : undefined;
}

/** Bewegung des Teilnehmers in diesem Zug (gleiche Regeln wie der Server). */
export function moveBudget(s: GameState, c: Combatant): MoveBudget {
  const tok = combatantToken(s, c);
  const charId = tok?.characterId ?? c.characterId;
  const sheet = charId ? s.characters[charId] : undefined;
  const raw = speedFromValues(sheet?.values, tok?.conditions ?? [], armorSpeedPenalty(sheet));
  const base = raw === null ? null : raw * buffSpeedFactor(tok?.buffs);
  const dash = c.dash ?? false;
  return {
    moved: c.moved ?? 0,
    limit: c.surprised ? 0 : base === null ? null : turnSpeed(base, tok?.conditions ?? [], dash),
    dash,
  };
}

/** Meter für die Anzeige (deutsches Komma). */
export const meters = (n: number): string =>
  lang === 'de' ? String(n).replace('.', ',') : String(n);
