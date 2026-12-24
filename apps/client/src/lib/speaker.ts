import { useSyncExternalStore } from 'react';
import type { Character, Token } from '@vtt/shared';
import { shownSceneId, useGame, type GameState } from './store';

/*
 * „Ich spiele als …“: Für welchen Charakter dieser Browser spricht und würfelt.
 * Gespeichert pro Abenteuer im Browser; ohne Auswahl wird der einzige eigene Charakter genommen.
 */

const key = (adventureId: string) => `vtt.as.${adventureId}`;
const listeners = new Set<() => void>();

// In einem anderen Fenster gewählt (z. B. Protokoll im eigenen Fenster).
if (typeof window !== 'undefined')
  window.addEventListener('storage', (e) => {
    if (e.key === null || e.key.startsWith('vtt.as.')) listeners.forEach((l) => l());
  });

function read(adventureId: string | undefined): string | null | undefined {
  if (!adventureId) return undefined;
  try {
    const v = localStorage.getItem(key(adventureId));
    return v === null ? undefined : v || null;
  } catch {
    return undefined;
  }
}

export function setSpeaker(adventureId: string, characterId: string | null): void {
  try {
    localStorage.setItem(key(adventureId), characterId ?? '');
  } catch {
    /* privates Fenster o. Ä. */
  }
  listeners.forEach((l) => l());
}

/** Charaktere, für die dieser Browser sprechen darf. */
export function speakableCharacters(
  characters: Record<string, Character>,
  role: 'gm' | 'player' | undefined,
  playerId: string | null | undefined,
): Character[] {
  const all = Object.values(characters).sort((a, b) => a.name.localeCompare(b.name));
  return role === 'gm'
    ? all
    : all.filter((c) => c.ownerPlayerId !== null && c.ownerPlayerId === playerId);
}

export interface SpeakerOption {
  id: string;
  name: string;
  kind: 'character' | 'token';
}

/**
 * Alles, wofür dieser Browser sprechen und würfeln darf: Charaktere und – nur für die
 * Spielleitung – Figuren ohne Spieler (Monster, NSC) der gezeigten Szene.
 */
export function speakerOptions(
  characters: Record<string, Character>,
  tokens: Record<string, Token>,
  sceneId: string | null,
  role: 'gm' | 'player' | undefined,
  playerId: string | null | undefined,
): SpeakerOption[] {
  const chars: SpeakerOption[] = speakableCharacters(characters, role, playerId).map((c) => ({
    id: c.id,
    name: c.name,
    kind: 'character',
  }));
  if (role !== 'gm') return chars;
  const figures: SpeakerOption[] = Object.values(tokens)
    .filter((tok) => tok.sceneId === sceneId && tok.ownerPlayerId === null && tok.name.trim())
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((tok) => ({ id: tok.id, name: tok.name, kind: 'token' }));
  return [...chars, ...figures];
}

/**
 * NSC der gezeigten Szene für den Schnellwechsel. Steht der Bogen nur mit dieser einen Figur auf der
 * Szene und heißt gleich, spricht der Bogen: So bleiben seine Schnellwürfe zur Hand.
 */
export function sceneNpcs(
  characters: Record<string, Character>,
  tokens: Record<string, Token>,
  sceneId: string | null,
): { id: string; token: Token }[] {
  const here = Object.values(tokens).filter(
    (x) => x.sceneId === sceneId && x.ownerPlayerId === null && x.name.trim(),
  );
  return here
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
    .map((token) => {
      const sheet = token.characterId ? characters[token.characterId] : undefined;
      const alone = here.filter((x) => x.characterId === token.characterId).length === 1;
      return { id: sheet && alone && sheet.name === token.name ? sheet.id : token.id, token };
    });
}

type SpeakerState = Pick<GameState, 'characters' | 'tokens' | 'me'> & { sceneId: string | null };

function pickSpeaker(st: SpeakerState, stored: string | null | undefined): string | null {
  const { me } = st;
  const options = speakerOptions(st.characters, st.tokens, st.sceneId, me?.role, me?.playerId);
  if (stored === null) return null;
  if (stored && options.some((c) => c.id === stored)) return stored;
  // Nichts (Gültiges) gewählt: Spieler mit genau einem Charakter sprechen automatisch als dieser.
  // Vertretene zählen nicht: Die Übernahme darf den eigenen Sprecher nicht wegnehmen.
  const own = options.filter((o) => !st.characters[o.id]?.standInFor);
  const auto = own.length ? own : options;
  return me?.role === 'player' && auto.length === 1 ? auto[0]!.id : null;
}

/** Aktuell gewählter Sprecher (oder null = ohne Charakter). */
export function useSpeaker(): string | null {
  const adventureId = useGame((s) => s.adventure?.id);
  const characters = useGame((s) => s.characters);
  const tokens = useGame((s) => s.tokens);
  const sceneId = useGame(shownSceneId);
  const me = useGame((s) => s.me);
  const stored = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => read(adventureId),
  );
  return pickSpeaker({ characters, tokens, me, sceneId }, stored);
}

/** Sprecher außerhalb von React (z. B. Kartenwerkzeuge). */
export function currentSpeaker(): string | null {
  const s = useGame.getState();
  return pickSpeaker({ ...s, sceneId: shownSceneId(s) }, read(s.adventure?.id));
}
