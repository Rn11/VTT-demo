import type { FolderKind } from '@vtt/shared';

const keyOf = (advId: string, kind: FolderKind) => `vtt.foldersClosed.${advId}.${kind}`;

/** Zugeklappte Ordner dieses Geräts. */
export function closedFolders(advId: string, kind: FolderKind): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(keyOf(advId, kind)) ?? '[]');
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return []; // Speicher gesperrt oder unlesbar: alles offen.
  }
}

export function setFolderClosed(
  advId: string,
  kind: FolderKind,
  name: string,
  closed: boolean,
): void {
  const rest = closedFolders(advId, kind).filter((n) => n !== name);
  try {
    localStorage.setItem(keyOf(advId, kind), JSON.stringify(closed ? [...rest, name] : rest));
  } catch {
    // Speicher gesperrt (privates Fenster): gilt dann nur bis zum Reiterwechsel.
  }
}
