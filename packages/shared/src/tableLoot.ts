import { LOOT_ITEMS_MAX, LOOT_NOTE_MAX, type LootInput } from './loot';
import { PARTY_COINS_MAX, PARTY_ITEM_NAME_MAX, PARTY_QTY_MAX } from './party';

/** Münzen in der Einheit des Bogens; Kleingeld (KM, SM) bleibt ein Gegenstand. */
const COINS_RE =
  /^(\d{1,8})\s*(?:gm|gp|gold|goldmünzen?|gold pieces?|münzen?|coins?|silber|silver)$/iu;
const QTY_RE = /^(\d{1,5})\s*[×x]\s*(?=\D)(.+)$/iu;
const NOTE_RE = /^(.+?)\s*\(([^()]+)\)$/u;

/**
 * Ergebnis einer Beutetabelle lesen: Teile mit Strichpunkt oder Zeilenumbruch trennen, „70 GM“ sind
 * Münzen, „3× Fackel“ eine Anzahl, Klammern am Ende die Notiz. „–“ steht für nichts.
 */
export function lootFromText(text: string): Pick<LootInput, 'coins' | 'items'> {
  const parts = text
    .split(/[;\n]/)
    .map((p) => p.trim())
    .filter((p) => p && !/^[-–—]+$/.test(p));
  const coins = parts.reduce((n, p) => n + Number(COINS_RE.exec(p)?.[1] ?? 0), 0);
  const items = parts
    .filter((p) => !COINS_RE.test(p))
    .slice(0, LOOT_ITEMS_MAX)
    .map((part) => {
      const counted = QTY_RE.exec(part);
      const rest = counted ? counted[2]!.trim() : part;
      const noted = NOTE_RE.exec(rest);
      return {
        name: (noted?.[1] ?? rest).slice(0, PARTY_ITEM_NAME_MAX).trim(),
        qty: Math.min(PARTY_QTY_MAX, Math.max(1, Number(counted?.[1] ?? 1))),
        note: (noted?.[2] ?? '').slice(0, LOOT_NOTE_MAX).trim(),
      };
    });
  return { coins: Math.min(PARTY_COINS_MAX, coins), items };
}
