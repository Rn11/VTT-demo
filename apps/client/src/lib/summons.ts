import { builtinEntry, spiritLabel, type Character, type SummonKey, type Token } from '@vtt/shared';
import { lang } from '../i18n';
import { entryName } from './compendium';
import { realOwner } from './standIn';

/** Name einer Gestalt (eingebauter Eintrag oder Wesen aus spirits.ts) in der Sprache der Oberfläche. */
export function formName(id: string): string {
  const spirit = spiritLabel(id, lang);
  if (spirit) return spirit;
  const e = builtinEntry(id);
  if (!e) return id;
  return e.monster ? `${entryName(e)} (${e.monster.cr})` : entryName(e);
}

/** HG einer Gestalt (für die Anzahl bei „Tiere beschwören“). */
export const formCr = (id: string): string => builtinEntry(id)?.monster?.cr ?? '0';

/**
 * Laufende Beschwörungen eines Bogens. Die SL kennt den Wirker; Spieler sehen ihn nie und
 * erkennen eigene Beschwörungen am Besitzer.
 */
export function summonsOf(tokens: Record<string, Token>, c: Character, key: SummonKey): Token[] {
  return Object.values(tokens).filter(
    (t) =>
      t.summon?.key === key &&
      (t.summon.caster === c.id ||
        (t.summon.caster === null && !!c.ownerPlayerId && realOwner(t) === realOwner(c))),
  );
}

/** Begleiter-Bögen eines Charakters. */
export const companionsOf = (chars: Record<string, Character>, c: Character): Character[] =>
  Object.values(chars).filter((x) => x.companionOf === c.id);
