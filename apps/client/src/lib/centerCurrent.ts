/** Rückt den Eintrag am Zug in die Mitte einer wischbaren Zeile. */
export function centerCurrent(list: HTMLElement | null): void {
  const current = list?.querySelector<HTMLElement>(':scope > li.current');
  if (!list || !current) return;
  // Nur die Zeile verschieben: scrollIntoView würde auch die Seite bewegen.
  const a = list.getBoundingClientRect();
  const b = current.getBoundingClientRect();
  list.scrollLeft += b.left + b.width / 2 - (a.left + a.width / 2);
}
