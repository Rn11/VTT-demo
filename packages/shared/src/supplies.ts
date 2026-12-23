import { SHEET_ITEMS_MAX } from './sheet-item';

/** Vorräte auf Reisen: Gegenstände, die nach Rationen heißen, sättigen je Stück einen Tag. */
const RATION =
  /^(?:(?:tages|reise)?ration(?:en|s)?|(?:reise)?proviant|(?:reise)?verpflegung|provisions|(?:trail|travel) rations?)(?![\p{L}])/iu;
/** „(3 Tage)“, „(1 day)“: So lange reicht ein Stück. */
const PACK = /\((\d{1,2})\s*(tage?|days?)\)/i;

/** Eintrag in Bogen oder Gruppeninventar. */
export interface Food {
  name: string;
  qty: number;
  /** Nur im Bogen: Fähigkeiten und Zauber sind nicht essbar. */
  kind?: string;
  /** Unerkanntes: Was wie Proviant heißt, muss keiner sein. */
  secret?: unknown;
  stats?: { secret?: unknown };
}

/** So viele Tage sättigt ein Stück. */
export const packDays = (it: Food): number => Math.max(1, Number(PACK.exec(it.name)?.[1] ?? 1));
export const isRation = (it: Food): boolean =>
  (it.kind ?? 'item') === 'item' &&
  it.qty > 0 &&
  !it.secret &&
  !it.stats?.secret &&
  RATION.test(it.name.trim());

/** Für so viele Tage reichen die Rationen. */
export const rationDays = (items: readonly Food[]): number =>
  items.filter(isRation).reduce((n, it) => n + it.qty * packDays(it), 0);

/** Angebrochenes Päckchen: der Rest als einzelne Tage. */
const single = <T extends Food>(it: T, qty: number): T => ({
  ...it,
  qty,
  name: it.name.replace(PACK, (_, _n, unit: string) => (/^d/i.test(unit) ? '(1 day)' : '(1 Tag)')),
});

function addSingles<T extends Food>(items: T[], opened: T, max: number): T[] {
  const same = items.findIndex((x) => x.kind === opened.kind && x.name === opened.name);
  if (same >= 0) return items.map((x, i) => (i === same ? { ...x, qty: x.qty + opened.qty } : x));
  const empty = items.findIndex((x) => x.qty === 0 && single(x, 0).name === opened.name);
  if (empty >= 0) return items.map((x, i) => (i === empty ? opened : x));
  return items.length < max ? [...items, opened] : items;
}

/** So viele Tage essen, Angebrochenes zuerst; `missing` = Tage ohne Essen. */
export function eatRations<T extends Food>(
  items: readonly T[],
  days: number,
  max = SHEET_ITEMS_MAX,
): { items: T[]; missing: number } {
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
    if (rest > 0) list = addSingles(list, single(it, rest), max);
  }
  return { items: list, missing: left };
}
