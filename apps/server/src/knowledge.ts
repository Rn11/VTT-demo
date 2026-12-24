import {
  acFromValues,
  buffAc,
  CodedError,
  healthOf,
  isDefaultKnowledge,
  nameUnknown,
  normalizeKnowledge,
  sheetDefenses,
  NAME_SLOTS,
  UNKNOWN_NAME,
  type Character,
  type ClientMessage,
  type Message,
  type Stance,
  type Token,
  type TokenKnowledge,
  effectAc,
} from '@vtt/shared';
import type { Db } from './db';
import { getAdventure, getOne, toAdventure, toCharacter, toToken } from './repo';
import type { FigureRef, MessageScope } from './audience';
import { linkedTokens } from './hplink';
import type { Rooms } from './rooms';
import type { Viewer } from './visibility';

/** Was Spieler über Gegner wissen: speichern, Namen im Protokoll und in Fehlern verbergen. */

type KnowledgeMessage = Extract<ClientMessage, { type: `knowledge.${string}` }>;

/** Spaltenwert; Voreinstellung bleibt leer. */
export const knowledgeColumn = (k: TokenKnowledge | undefined): string =>
  !k || isDefaultKnowledge(k) ? '{}' : JSON.stringify(k);

/** Spaltenwert aus Export oder Baustein (kann fehlen oder unvollständig sein). */
export const importedKnowledge = (raw: unknown): string => knowledgeColumn(normalizeKnowledge(raw));

/** Startwert einer neuen Figur: Gegner und NSC nach Voreinstellung, Verbündete und Spieler offen. */
export function newTokenKnowledge(
  db: Db,
  advId: string,
  t: { ownerPlayerId?: string | null; stance?: Stance },
): string {
  if (t.ownerPlayerId || t.stance === 'friend') return '{}';
  return knowledgeColumn(getAdventure(db, advId)?.foeKnowledge);
}

export function handleKnowledge(
  ctx: { db: Db; rooms: Rooms; advId: string },
  msg: KnowledgeMessage,
): void {
  const { db, rooms, advId } = ctx;
  if (msg.type === 'knowledge.defaults') {
    const adv = getAdventure(db, advId)!;
    const foeKnowledge = normalizeKnowledge({ ...adv.foeKnowledge, ...msg.knowledge });
    db.prepare('UPDATE adventures SET foe_knowledge = ? WHERE id = ?').run(
      knowledgeColumn(foeKnowledge),
      advId,
    );
    rooms.broadcastEntity(advId, 'adventure', toAdventure({ ...adv, foeKnowledge }));
    return;
  }
  const tokens = [...new Set(msg.ids)].flatMap(
    (id) => getOne(db, 'tokens', toToken, id, advId) ?? [],
  );
  if (!tokens.length) throw new CodedError('notFound', { what: 'token' });
  for (const t of tokens) {
    const knowledge = normalizeKnowledge({ ...t.knowledge, ...msg.knowledge });
    db.prepare('UPDATE tokens SET knowledge = ? WHERE id = ?').run(
      knowledgeColumn(knowledge),
      t.id,
    );
    rooms.broadcastEntity(advId, 'token', getOne(db, 'tokens', toToken, t.id, advId)!);
  }
}

/**
 * Fremde Figur nach Wissensstand der Spieler. `shown` = Fassung nach allen anderen Regeln
 * (z. B. ohne verdeckte Wirkungen), `t` = die echte Figur.
 */
export function knownToken(
  t: Token,
  shown: Token,
  sheetOf: (characterId: string) => Character | null,
): Token {
  const { knowledge, ...open } = shown;
  // Dass jemand am Boden liegt, sieht jeder, der die Figur sieht; Zahlen bleiben verborgen.
  const state = t.hpVisible ? null : healthOf(t);
  const down = state === 'down' ? { health: state } : {};
  if (!knowledge || t.ownerPlayerId !== null) return { ...open, ...down };
  const health = knowledge.health ? state : null;
  const sheet =
    (knowledge.ac || knowledge.defense) && t.characterId ? sheetOf(t.characterId) : null;
  const ac = knowledge.ac && sheet ? acFromValues(sheet.values) : null;
  const defenses = knowledge.defense && sheet ? sheetDefenses(sheet.values) : null;
  return {
    ...open,
    ...(knowledge.name ? {} : { name: UNKNOWN_NAME }),
    ...(knowledge.image ? {} : { assetId: null }),
    ...down,
    ...(health ? { health } : {}),
    ...(ac === null
      ? {}
      : { ac: ac + buffAc(open.buffs) + effectAc(t.effects?.filter((e) => !e.hidden)) }),
    ...(defenses ? { defenses } : {}),
  };
}

/** Kennen die Spieler den Namen dieser Figur nicht? Entscheidet die ID, nie der Text. */
export function isUnknown(db: Db, advId: string, ref: FigureRef): boolean {
  if (!ref || ref === true) return ref === true;
  if (typeof ref !== 'string') {
    const t = ref.tokenId ? getOne(db, 'tokens', toToken, ref.tokenId, advId) : null;
    if (t) return nameUnknown(t);
    return ref.unknown === true || isUnknown(db, advId, ref.characterId);
  }
  const t = getOne(db, 'tokens', toToken, ref, advId);
  if (t) return nameUnknown(t);
  const c = getOne(db, 'characters', toCharacter, ref, advId);
  return c !== null && !c.ownerPlayerId && linkedTokens(db, advId, c.id).some(nameUnknown);
}

/** Name für eine Meldung an diesen Betrachter. */
export const nameFor = (viewer: Viewer, t: Token): string =>
  viewer.role === 'player' && nameUnknown(t) ? UNKNOWN_NAME : t.name;

/** Vor dem Löschen von Figuren: Ihr Kampfeintrag bleibt stehen und für Spieler unbekannt. */
export function keepUnknown(db: Db, advId: string, tokenIds: readonly string[]): void {
  const combat = getAdventure(db, advId)?.combat;
  const gone = (id: string | null) =>
    id !== null && tokenIds.includes(id) && isUnknown(db, advId, id);
  if (!combat?.combatants.some((c) => gone(c.tokenId))) return;
  const combatants = combat.combatants.map((c) => (gone(c.tokenId) ? { ...c, unknown: true } : c));
  db.prepare('UPDATE adventures SET combat = ? WHERE id = ?').run(
    JSON.stringify({ ...combat, combatants }),
    advId,
  );
}

/**
 * Vor dem Speichern festhalten, welche Namen Spieler gerade nicht kennen. Spätere Freigabe gilt für
 * neue Zeilen; alte bleiben, wie sie waren (auch wenn die Figur inzwischen gelöscht ist).
 */
export function noteUnknown(
  db: Db,
  advId: string,
  m: Message,
  who: MessageScope['who'] = {},
): Message {
  const flag = <T extends { tokenId: string }>(targets: T[]): T[] =>
    targets.map((x) => (isUnknown(db, advId, x.tokenId) ? { ...x, unknown: true } : x));
  const masked = NAME_SLOTS.filter((slot) => isUnknown(db, advId, who[slot]));
  return {
    ...m,
    ...(m.attack ? { attack: { ...m.attack, targets: flag(m.attack.targets) } } : {}),
    ...(m.save ? { save: { ...m.save, targets: flag(m.save.targets) } } : {}),
    ...(m.hp ? { hp: { ...m.hp, targets: flag(m.hp.targets) } } : {}),
    ...(m.heal ? { heal: { ...m.heal, targets: flag(m.heal.targets) } } : {}),
    ...(masked.length ? { masked } : {}),
  };
}

const named = <T extends { name: string; unknown?: boolean }>({ unknown, ...x }: T) =>
  unknown ? { ...x, name: UNKNOWN_NAME } : x;

/** Nachricht für Spieler: unbekannte Namen ersetzen, Vermerke darüber entfernen. */
export function hideUnknown({ masked = [], ...m }: Message): Message {
  const { attack, save, hp, heal, reactions, i18n } = m;
  const by = reactions?.countered;
  const slots = masked.filter((x) => x !== 'speaker');
  const hidden = Object.fromEntries(slots.map((x) => [x, UNKNOWN_NAME]));
  return {
    ...m,
    ...(attack ? { attack: { ...attack, targets: attack.targets.map(named) } } : {}),
    ...(save ? { save: { ...save, targets: save.targets.map(named) } } : {}),
    ...(hp ? { hp: { ...hp, targets: hp.targets.map(named) } } : {}),
    ...(heal ? { heal: { ...heal, targets: heal.targets.map(named) } } : {}),
    ...(by
      ? {
          reactions: {
            ...reactions,
            countered: { by: by.unknown ? UNKNOWN_NAME : by.by, ok: by.ok },
          },
        }
      : {}),
    ...(masked.includes('speaker') && m.characterName !== null
      ? { characterName: UNKNOWN_NAME }
      : {}),
    // Der deutsche Rückfalltext nennt den Namen ebenfalls: Es bleibt der übersetzbare Text.
    ...(i18n && slots.length
      ? { text: '', i18n: { ...i18n, params: { ...i18n.params, ...hidden } } }
      : {}),
  };
}
