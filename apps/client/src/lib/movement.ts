import {
  armorSpeedPenalty,
  dragFactor,
  loadFactor,
  ridersOf,
  boostedSpeed,
  speedFromValues,
  markedSpeed,
  dazedStill,
  turnSpeed,
  type Combatant,
  type Token,
} from '@vtt/shared';
import { editionOf } from './edition';
import type { GameState } from './store';
import { topCarrier } from './carry';
import { lang } from '../i18n';

export interface MoveBudget {
  moved: number;
  /** Erlaubte Bewegung im Zug; null = Bewegungsrate unbekannt (oder Bogen nicht sichtbar). */
  limit: number | null;
  dash: boolean;
  /** Reitet oder fährt die Figur gerade? Dann zählt getrennt gegen die Rate des Trägers. */
  riding: boolean;
  rode: number;
  rideLimit: number | null;
}

/** Figur eines Kampfteilnehmers (direkt oder über den Bogen). */
export function combatantToken(s: GameState, c: Combatant): Token | undefined {
  if (c.tokenId) return s.tokens[c.tokenId];
  return c.characterId
    ? Object.values(s.tokens).find((t) => t.characterId === c.characterId)
    : undefined;
}

/** Faktor durch Getragene und Gepackte, auch solche der Reiter (gleiche Regeln wie der Server). */
function loadOf(s: GameState, tok: Token | undefined, c: Combatant): number {
  if (!tok) return 1;
  const aboard = ridersOf(Object.values(s.tokens), tok);
  const crew = [tok, ...aboard];
  const holders = s.combat.combatants.filter(
    (x) => x.id === c.id || crew.some((t) => t.id === x.tokenId),
  );
  const held = holders
    .flatMap((x) => x.grapples ?? [])
    .flatMap((id) => (crew.some((t) => t.id === id) ? [] : (s.tokens[id] ?? [])))
    .filter((t) => t.sceneId === tok.sceneId);
  const sizes = (list: readonly Token[]) => list.map((t) => t.size);
  return Math.min(
    dragFactor(tok.size, sizes(held)),
    loadFactor(tok.size, sizes(aboard.filter((r) => r.carrier === tok.id))),
  );
}

/** Bewegungsrate einer Figur in diesem Zug (gleiche Regeln wie der Server). */
function limitOf(
  s: GameState,
  tok: Token | undefined,
  charId: string | null | undefined,
  c: Combatant,
): number | null {
  if (c.surprised || dazedStill(c)) return 0;
  const edition = editionOf(s);
  const load = loadOf(s, tok, c);
  // Reittier der SL: Der Server nennt dem Reiter die Rate, der Bogen bleibt verborgen.
  if (tok?.rideSpeed !== undefined) return tok.rideSpeed * (c.dash ? 2 : 1) * load;
  const sheet = charId ? s.characters[charId] : undefined;
  const conditions = tok?.conditions ?? [];
  const raw = speedFromValues(edition, sheet?.values, conditions, armorSpeedPenalty(sheet));
  if (raw === null) return null;
  // Marken (Verlangsamen u. a.) treffen die Figur selbst, nicht ihr Reittier.
  const marks = tok && tok.id !== combatantToken(s, c)?.id ? undefined : c.marks;
  const base = markedSpeed(boostedSpeed(raw, tok), marks);
  const speed = turnSpeed(edition, base, conditions, c.dash ?? false);
  const slip = c.slip ? turnSpeed(edition, base, conditions, false) / 2 : 0;
  return (speed + slip) * load;
}

/** Bewegung des Teilnehmers in diesem Zug (gleiche Regeln wie der Server). */
export function moveBudget(s: GameState, c: Combatant): MoveBudget {
  const tok = combatantToken(s, c);
  const mount = tok && topCarrier(s.tokens, tok);
  return {
    moved: c.moved ?? 0,
    limit: limitOf(s, tok, tok?.characterId ?? c.characterId, c),
    dash: c.dash ?? false,
    riding: !!mount,
    rode: c.rode ?? 0,
    rideLimit: mount ? limitOf(s, mount, mount.characterId, c) : null,
  };
}

/** Meter für die Anzeige (deutsches Komma). */
export const meters = (n: number): string =>
  lang === 'de' ? String(n).replace('.', ',') : String(n);
