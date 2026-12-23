import type { ClientMessage, SortedKind } from '@vtt/shared';

/*
 * Szenen und Bögen von Hand sortieren: Griff ziehen (Maus, Finger, Stift) oder Pfeiltasten. Zeilen
 * tragen `sortRow`, Ziele für ganze Ordner `folderDrop`; ausgewertet wird, was unter dem Zeiger liegt.
 */

type Place = Pick<Extract<ClientMessage, { type: 'folder.place' }>, 'folder' | 'before'>;

export interface DropTarget extends Place {
  el: HTMLElement;
  mark: 'drop-before' | 'drop-after' | 'drop-into';
}

/** Attribute einer sortierbaren Zeile. */
export const sortRow = (kind: SortedKind, item: { id: string; folder?: string }) => ({
  'data-sort-kind': kind,
  'data-sort-id': item.id,
  'data-sort-folder': item.folder ?? '',
});

/** Attribute einer Fläche, die in den Ordner legt (Ordnerkopf, „kein Ordner“). */
export const folderDrop = (kind: SortedKind, folder: string) => ({
  'data-drop-kind': kind,
  'data-drop-folder': folder,
});

/** Eintrag hinter `from`, ohne den gezogenen `moved` (er zieht ja gerade um); null = `from` ist der letzte. */
export function neighbourId(ids: readonly string[], from: string, moved: string): string | null {
  const rest = ids.filter((id) => id !== moved);
  return rest[rest.indexOf(from) + 1] ?? null;
}

/** Ziel einer Pfeiltaste: `before` für den Server; undefined = schon am Rand. */
export function stepTarget(
  ids: readonly string[],
  id: string,
  dir: 'up' | 'down',
): string | null | undefined {
  const i = ids.indexOf(id);
  if (i < 0) return undefined;
  if (dir === 'up') return i === 0 ? undefined : ids[i - 1];
  return i === ids.length - 1 ? undefined : (ids[i + 2] ?? null);
}

const rowsOf = (list: Element | null): string[] =>
  [...(list?.children ?? [])].flatMap((el) =>
    el instanceof HTMLElement && el.dataset.sortId ? [el.dataset.sortId] : [],
  );

/** IDs der Zeilen, die im selben Ordner angezeigt werden wie `el`. */
export const siblingIds = (el: Element): string[] =>
  rowsOf(el.closest('[data-sort-id]')?.parentElement ?? null);

/** Was liegt unter dem Zeiger? null = kein gültiges Ziel. */
export function dropTargetAt(
  kind: SortedKind,
  moved: string,
  x: number,
  y: number,
): DropTarget | null {
  const under = document.elementFromPoint(x, y);
  const row = under?.closest<HTMLElement>(`[data-sort-kind="${kind}"]`);
  if (row) {
    const id = row.dataset.sortId!;
    if (id === moved) return null;
    const folder = row.dataset.sortFolder ?? '';
    const box = row.getBoundingClientRect();
    return y < box.top + box.height / 2
      ? { el: row, mark: 'drop-before', folder, before: id }
      : { el: row, mark: 'drop-after', folder, before: neighbourId(siblingIds(row), id, moved) };
  }
  const drop = under?.closest<HTMLElement>(`[data-drop-kind="${kind}"]`);
  // Ohne `before`: nur der Ordner wechselt, die Sortierung darin bleibt.
  return drop ? { el: drop, mark: 'drop-into', folder: drop.dataset.dropFolder ?? '' } : null;
}

const EDGE = 40;
const SCROLL_STEP = 14;

/** Am Rand der Liste weiterrollen. */
export function scrollAtEdge(el: Element, y: number): void {
  let box = el.parentElement;
  while (
    box &&
    !(box.scrollHeight > box.clientHeight && getComputedStyle(box).overflowY !== 'visible')
  )
    box = box.parentElement;
  if (!box) return;
  const { top, bottom } = box.getBoundingClientRect();
  if (y < top + EDGE) box.scrollBy(0, -SCROLL_STEP);
  else if (y > bottom - EDGE) box.scrollBy(0, SCROLL_STEP);
}
