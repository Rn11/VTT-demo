import type { Speech, Token } from '@vtt/shared';
import type { Db } from './db';
import { linkedTokens } from './hplink';
import { getAdventure, getOne, toCharacter, toToken } from './repo';
import { visibleEntity, type Viewer, type VisibilityContext } from './visibility';

/** Wer spricht: die Figuren auf den Karten und das Porträt des Bogens. */
export interface Speaker {
  tokens: Token[];
  portrait: string | null;
  /** Bogen eines Spielers. */
  owned: boolean;
  /** Kennen Spieler das Aussehen neuer NSC (Voreinstellung des Abenteuers)? */
  open: boolean;
}

/** `id` = Figur oder Bogen (wie „Ich spiele als“). */
export function loadSpeaker(db: Db, advId: string, id: string): Speaker {
  const token = getOne(db, 'tokens', toToken, id, advId);
  const sheet = getOne(db, 'characters', toCharacter, token?.characterId ?? id, advId);
  return {
    tokens: token ? [token] : sheet ? linkedTokens(db, advId, sheet.id) : [],
    portrait: sheet?.portrait ?? null,
    owned: !!sheet?.ownerPlayerId,
    open: getAdventure(db, advId)?.foeKnowledge?.image !== false,
  };
}

/**
 * Anzeige für einen Empfänger, der die Chatzeile lesen darf; `null` = nichts zu zeigen. Verborgene
 * Figuren (versteckt, im Nebel, im Dunkeln) bekommen keine Blase, sonst stünde ihr Platz fest. Groß
 * gezeigt fehlt dann das Bild (auch auf anderen Szenen), ebenso bei unbekanntem Aussehen.
 */
export function speechFor(
  viewer: Viewer,
  { tokens, portrait, owned, open }: Speaker,
  ctx: VisibilityContext,
  messageId: string,
  big: boolean,
): Speech | null {
  const seen = tokens.flatMap((t) => visibleEntity(viewer, 'token', t, ctx) ?? []);
  // Mehrere Figuren am selben Bogen: Auf jeder Szene spricht nur eine.
  const figures = seen.filter((t, i) => seen.findIndex((x) => x.sceneId === t.sceneId) === i);
  const tokenIds = figures.map((t) => t.id);
  if (!big) return tokenIds.length ? { messageId, tokenIds, big, image: null } : null;
  // Wie bei Figuren: Spielercharaktere kennt jeder; ein NSC ohne Figur folgt der Voreinstellung.
  const known =
    viewer.role === 'gm' ||
    owned ||
    (tokens.length ? seen.length > 0 && tokens.every((t) => t.knowledge?.image !== false) : open);
  const image = figures.find((t) => t.assetId)?.assetId ?? (known ? portrait : null);
  return { messageId, tokenIds, big, image };
}
