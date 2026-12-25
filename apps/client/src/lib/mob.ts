import { liveReactions, openReactions, type Message, type MobSkips } from '@vtt/shared';
import type { GameState } from './store';

/** Gruppenangriff im Protokoll: einzelne Angriffe unter einer Zeile zusammenfassen. */

export const mobIdOf = (m: Message): string | undefined => m.attack?.mob?.id;

/** Anker der zusammengefassten Zeile (statt der einzelnen Einträge). */
export const mobEntryId = (mobId: string): string => `log-mob-${mobId}`;

export type LogRow =
  | { kind: 'one'; m: Message }
  /** `hp`: angewendeter Schaden aus diesen Angriffen. */
  | { kind: 'mob'; id: string; attacks: Message[]; hp: Message[] };

/** Protokollzeilen: Eine Gruppe steht an der Stelle ihres ersten Angriffs, samt angewendetem Schaden. */
export function logRows(messages: readonly Message[]): LogRow[] {
  const mobOf = new Map(messages.flatMap((m) => (mobIdOf(m) ? [[m.id, mobIdOf(m)!]] : [])));
  if (!mobOf.size) return messages.map((m) => ({ kind: 'one', m }));
  const groups = new Map<string, Extract<LogRow, { kind: 'mob' }>>();
  return messages.flatMap((m): LogRow[] => {
    const id = mobIdOf(m) ?? (m.hp?.source ? mobOf.get(m.hp.source) : undefined);
    if (!id) return [{ kind: 'one', m }];
    const known = groups.get(id);
    const group = known ?? { kind: 'mob' as const, id, attacks: [], hp: [] };
    (m.attack ? group.attacks : group.hp).push(m);
    if (known) return [];
    groups.set(id, group);
    return [group];
  });
}

/** Folgt dieser Wurf einem anderen derselben Gruppe? Dann rollen nicht noch einmal Würfel. */
export function followsInMob(messages: readonly Message[], m: Message): boolean {
  const id = mobIdOf(m);
  return !!id && messages.some((x) => x.id !== m.id && mobIdOf(x) === id);
}

/** Was auch zugeklappt zu sehen sein muss: Reaktionen, die gerade noch möglich sind. */
export const isPending = (m: Message, combat: GameState['combat']): boolean =>
  liveReactions(m, combat).length > 0;

/** Kann eine Reaktion den Schaden noch ändern? Dann erst abwarten. */
export const isReacting = (m: Message, combat: GameState['combat']): boolean =>
  openReactions(m, combat).length > 0;

export interface MobLine {
  tokenId: string;
  /** null = nicht sichtbar (verdecktes Ziel, für Spieler). */
  target: string | null;
  /** Angreifer nach Namen (ohne Nummer), je mit Anzahl. */
  attackers: [name: string, n: number][];
  hits: number;
  crits: number;
  /** Ziel ohne Rüstungsklasse: Ob es trifft, entscheidet die Spielleitung. */
  unknown: number;
  damage: number;
}

/** Zusammenfassung je Ziel; `damageOf` rechnet den Schaden eines Treffers. */
export function mobLines(
  attacks: readonly Message[],
  baseName: (name: string) => string,
  damageOf: (m: Message) => number,
): MobLine[] {
  const targets = new Map<string, string | null>();
  for (const m of attacks)
    for (const x of m.attack!.targets) if (!targets.has(x.tokenId)) targets.set(x.tokenId, x.name);
  if (attacks.some((m) => !m.attack!.targets.length)) targets.set('', null);
  return [...targets].map(([tokenId, target]) => {
    const own = attacks.flatMap((m) => {
      const x = m.attack!.targets.find((y) => y.tokenId === tokenId);
      const unseen = target === null && !m.attack!.targets.length;
      return x || unseen ? [{ m, outcome: x?.outcome }] : [];
    });
    const names = new Map(
      own.map(({ m }) => [m.attack!.mob!.by, baseName(m.characterName ?? '?')]),
    );
    const attackers = new Map<string, number>();
    for (const name of names.values()) attackers.set(name, (attackers.get(name) ?? 0) + 1);
    const struck = own.filter((x) => x.outcome === 'hit' || x.outcome === 'crit');
    return {
      tokenId,
      target,
      attackers: [...attackers],
      hits: struck.length,
      crits: struck.filter((x) => x.outcome === 'crit').length,
      unknown: own.filter((x) => x.outcome === 'unknown').length,
      damage: struck.reduce((sum, { m }) => sum + damageOf(m), 0),
    };
  });
}

/** Treffer, deren Schaden noch niemand angewendet hat (zurückgenommen = wieder offen). */
export function openHits(attacks: readonly Message[], hp: readonly Message[]): Message[] {
  const applied = new Set(hp.flatMap((m) => (m.hp?.undone ? [] : [m.hp?.source])));
  return attacks.filter(
    (m) =>
      m.attack!.damage &&
      !m.attack!.mob?.settled &&
      !applied.has(m.id) &&
      m.attack!.targets.some((x) => x.outcome === 'hit' || x.outcome === 'crit'),
  );
}

export const mobSkips = (attacks: readonly Message[]): MobSkips | undefined =>
  attacks.find((m) => m.attack!.mob!.skipped)?.attack!.mob!.skipped;
