import { SHEET_ITEMS_MAX } from './sheet-item';
import type { SheetItem } from './types';

/** Vorräte auf Reisen: Gegenstände, die nach Rationen heißen, sättigen je Stück einen Tag. */
const RATION =
  /^(?:(?:tages|reise)?ration(?:en|s)?|(?:reise)?proviant|(?:reise)?verpflegung|provisions|(?:trail|travel) rations?)(?![\p{L}])/iu;
/** „(3 Tage)“, „(1 day)“: So lange reicht ein Stück. */
const PACK = /\((\d{1,2})\s*(tage?|days?)\)/i;

const packDays = (it: SheetItem): number => Math.max(1, Number(PACK.exec(it.name)?.[1] ?? 1));
const isRation = (it: SheetItem): boolean =>
  it.kind === 'item' && it.qty > 0 && RATION.test(it.name.trim());

/** Für so viele Tage reichen die Rationen. */
export const rationDays = (items: readonly SheetItem[]): number =>
  items.filter(isRation).reduce((n, it) => n + it.qty * packDays(it), 0);

/** Angebrochenes Päckchen: der Rest als einzelne Tage. */
const single = (it: SheetItem, qty: number): SheetItem => ({
  ...it,
  qty,
  name: it.name.replace(PACK, (_, _n, unit: string) => (/^d/i.test(unit) ? '(1 day)' : '(1 Tag)')),
});

function addSingles(items: SheetItem[], opened: SheetItem): SheetItem[] {
  const same = items.findIndex((x) => x.kind === 'item' && x.name === opened.name);
  if (same >= 0) return items.map((x, i) => (i === same ? { ...x, qty: x.qty + opened.qty } : x));
  const empty = items.findIndex((x) => x.qty === 0 && single(x, 0).name === opened.name);
  if (empty >= 0) return items.map((x, i) => (i === empty ? opened : x));
  return items.length < SHEET_ITEMS_MAX ? [...items, opened] : items;
}

/** So viele Tage essen, Angebrochenes zuerst; `missing` = Tage ohne Essen. */
export function eatRations(
  items: readonly SheetItem[],
  days: number,
): { items: SheetItem[]; missing: number } {
  let list = [...items];
  let left = days;
  const order = items
    .map((it, i) => ({ i, size: packDays(it), ok: isRation(it) }))
    .filter((x) => x.ok)
    .sort((a, b) => a.size - b.size);
  for (const { i, size } of order) {
    if (left <= 0) break;
    const it = list[i]!;
    const used = Math.min(it.qty, Math.ceil(left / size));
    const rest = Math.max(0, used * size - left);
    left = Math.max(0, left - used * size);
    list = list.map((x, k) => (k === i ? { ...x, qty: x.qty - used } : x));
    if (rest > 0) list = addSingles(list, single(it, rest));
  }
  return { items: list, missing: left };
}
