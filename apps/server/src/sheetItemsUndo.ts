import { isDeepStrictEqual } from 'node:util';
import type { SheetItem } from '@vtt/shared';
import { diffJson, revertJson } from './jsonPatch';
import { matchItems, type Pair } from './sheetDiff';

/**
 * Gegenstände eines Schritts zurücknehmen. Anders als der allgemeine Abgleich (jsonPatch.ts) rechnet das
 * mit Stapeln: Was seither dazukam oder gleich heißt, bleibt liegen.
 */
export interface ItemsUndo {
  /** Mit alter Stelle. */
  lost: [number, SheetItem][];
  gained: SheetItem[];
  changed: Pair[];
}

export function itemsUndo(b: readonly SheetItem[], a: readonly SheetItem[]): ItemsUndo | null {
  const { pairs, lost, gained } = matchItems(b, a);
  const changed = pairs.filter(([x, y]) => !isDeepStrictEqual(x, y));
  if (lost.length + gained.length + changed.length === 0) return null;
  return { lost: lost.map((it) => [b.indexOf(it), it]), gained, changed };
}

const same = (x: SheetItem, y: SheetItem): boolean =>
  x.kind === y.kind && x.name === y.name && x.secret?.id === y.secret?.id;

/** Der gemeinte Eintrag: am besten unverändert, sonst der erste gleichen Namens. */
function find(list: readonly SheetItem[], it: SheetItem): number {
  const exact = list.findIndex((x) => isDeepStrictEqual(x, it));
  return exact >= 0 ? exact : list.findIndex((x) => same(x, it));
}

/** Gleicher Gegenstand bis auf Anzahl und „angelegt“: gehört auf denselben Stapel. */
const stacks = (x: SheetItem, y: SheetItem): boolean => {
  const plain = ({ qty: _qty, equipped: _equipped, ...rest }: SheetItem) => rest;
  return isDeepStrictEqual(plain(x), plain(y));
};

const replace = (list: readonly SheetItem[], i: number, it: SheetItem | null): SheetItem[] =>
  list.flatMap((x, k) => (k !== i ? [x] : it ? [it] : []));

export function revertItems(undo: ItemsUndo, now: readonly SheetItem[]): SheetItem[] {
  const changed = undo.changed.reduce<SheetItem[]>(
    (list, [b, a]) => {
      const i = find(list, a);
      const patch = diffJson(b, a);
      return i < 0 || !patch ? list : replace(list, i, revertJson(patch, list[i]) as SheetItem);
    },
    [...now],
  );
  const taken = undo.gained.reduce((list, it) => {
    const i = find(list, it);
    if (i < 0) return list;
    const qty = list[i]!.qty - it.qty;
    return replace(list, i, it.kind === 'item' && qty > 0 ? { ...list[i]!, qty } : null);
  }, changed);
  return undo.lost.reduce((list, [at, it]) => {
    const i = list.findIndex((x) => stacks(x, it));
    // Fähigkeiten hat man einmal; ein Stapel wächst wieder um das Verlorene.
    if (it.kind !== 'item' && list.some((x) => same(x, it))) return list;
    if (it.kind === 'item' && i >= 0)
      return replace(list, i, { ...list[i]!, qty: list[i]!.qty + it.qty });
    return [...list.slice(0, at), it, ...list.slice(at)];
  }, taken);
}
