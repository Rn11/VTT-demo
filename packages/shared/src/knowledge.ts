import { z } from 'zod';
import { DEFENSE_FIELDS, DEFENSES, parseDamageTypes, type DamageDefenses } from './damage';
import { baseName, TOKEN_GROUP_MAX } from './tokenGroup';
import type { Token } from './types';

/**
 * Was Spieler über eine Figur ohne Besitzer (Gegner, NSC) wissen: Name, Bild, Zustand statt LP,
 * Rüstungsklasse und Abwehr gibt die SL einzeln frei. Gespeichert je Figur (`tokens.knowledge`),
 * Voreinstellung für neue Gegner je Abenteuer (`adventures.foe_knowledge`).
 */
export const KNOWLEDGE = ['name', 'image', 'health', 'ac', 'defense'] as const;
export type KnowledgeKey = (typeof KNOWLEDGE)[number];
export type TokenKnowledge = Record<KnowledgeKey, boolean>;

/** Voreinstellung wie vor Einführung: Name und Bild offen, alles andere SL-Wissen. */
export const DEFAULT_KNOWLEDGE: TokenKnowledge = {
  name: true,
  image: true,
  health: false,
  ac: false,
  defense: false,
};

/** Gespeichertes Wissen lesen; Fehlendes oder Kaputtes gilt wie die Voreinstellung. */
export function normalizeKnowledge(raw: unknown): TokenKnowledge {
  const given = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return Object.fromEntries(
    KNOWLEDGE.map((k) => [k, typeof given[k] === 'boolean' ? given[k] : DEFAULT_KNOWLEDGE[k]]),
  ) as TokenKnowledge;
}

export const isDefaultKnowledge = (k: TokenKnowledge): boolean =>
  KNOWLEDGE.every((key) => k[key] === DEFAULT_KNOWLEDGE[key]);

/**
 * Platzhalter für einen Namen, den Spieler nicht kennen. Der Server kennt ihre Sprache nicht:
 * Der Client ersetzt ihn beim Empfang durch „Unbekannt“ bzw. „Unknown“.
 */
export const UNKNOWN_NAME = '⟨?⟩';

/** Kennen die Spieler den Namen dieser Figur nicht? Figuren mit Besitzer sind nie unbekannt. */
export const nameUnknown = (t: Pick<Token, 'ownerPlayerId' | 'knowledge'>): boolean =>
  t.ownerPlayerId === null && t.knowledge?.name === false;

/** Wo eine Protokollzeile eine Figur nennt: als Sprecher oder im gleichnamigen Textwert. */
export const NAME_SLOTS = ['speaker', 'name', 'target', 'token'] as const;
export type NameSlot = (typeof NAME_SLOTS)[number];

/** Grober Zustand statt LP-Zahlen. */
export const HEALTH_LEVELS = ['unhurt', 'hurt', 'bad', 'down'] as const;
export type Health = (typeof HEALTH_LEVELS)[number];

/** Zustand aus LP: ab der Hälfte abwärts schwer verletzt; null = keine LP bekannt. */
export function healthOf(t: Pick<Token, 'hp' | 'hpMax'>): Health | null {
  if (t.hp === null || !t.hpMax) return null;
  if (t.hp <= 0) return 'down';
  if (t.hp >= t.hpMax) return 'unhurt';
  return t.hp > t.hpMax / 2 ? 'hurt' : 'bad';
}

/** Abwehr eines Bogens als Listen von Schadensarten (leere entfallen); null = keine. */
export function sheetDefenses(values: Readonly<Record<string, unknown>>): DamageDefenses | null {
  const lists = DEFENSES.flatMap((d) => {
    const raw = values[DEFENSE_FIELDS[d]];
    const types = typeof raw === 'string' ? parseDamageTypes(raw) : [];
    return types.length ? [[d, types] as const] : [];
  });
  return lists.length ? Object.fromEntries(lists) : null;
}

/** Gleichartige Figuren („Goblin“, „Goblin 2“) ohne Besitzer auf derselben Szene, samt dieser. */
export function sameKind(tokens: readonly Token[], t: Token): Token[] {
  const kind = baseName(t.name).toLocaleLowerCase();
  return tokens
    .filter(
      (x) =>
        x.id === t.id ||
        (x.sceneId === t.sceneId &&
          x.ownerPlayerId === null &&
          baseName(x.name).toLocaleLowerCase() === kind),
    )
    .slice(0, TOKEN_GROUP_MAX);
}

export const knowledgePatch = z.object({
  name: z.boolean().optional(),
  image: z.boolean().optional(),
  health: z.boolean().optional(),
  ac: z.boolean().optional(),
  defense: z.boolean().optional(),
});

export const knowledgeMessages = [
  /** Was Spieler über diese Figuren wissen (nur SL); fehlende Felder bleiben. */
  z.object({
    type: z.literal('knowledge.set'),
    ids: z.array(z.string().min(1).max(64)).min(1).max(TOKEN_GROUP_MAX),
    knowledge: knowledgePatch,
  }),
  /** Voreinstellung für neue Gegner (nur SL); fehlende Felder bleiben. */
  z.object({ type: z.literal('knowledge.defaults'), knowledge: knowledgePatch }),
] as const;
