import type { Character } from '@vtt/shared';
import { READY_TABLES, NPC_TABLE_ID } from '../i18n/tables';

/** Bogenvorlage der Runde: die häufigste unter den Spielercharakteren, sonst der freie Bogen. */
export function npcTemplate(
  characters: readonly Pick<Character, 'templateId' | 'ownerPlayerId'>[],
): string {
  const count = new Map<string, number>();
  for (const c of characters)
    if (c.ownerPlayerId) count.set(c.templateId, (count.get(c.templateId) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'free';
}

const NPC_TABLE_NAMES = Object.values(READY_TABLES).flatMap((tables) =>
  tables.filter((x) => x.id === NPC_TABLE_ID).map((x) => x.name),
);

/** Würfelt diese Tabelle Personen aus? Erkannt am Namen, die Tabelle gehört der SL. */
export const isNpcTable = (name: string): boolean => NPC_TABLE_NAMES.includes(name.trim());
