import { nameRank, refKey } from '@vtt/shared';
import { linkTargets, type LinkTarget, type SearchHit, type SearchState } from './search';

/** Verweise in Texten auflösen: nur gegen das, was dieser Client kennt (vom Server gefiltert). */

/** So viele Vorschläge beim Tippen. */
const SUGGEST_MAX = 6;

interface RefIndex {
  targets: LinkTarget[];
  byKey: Map<string, SearchHit>;
}

const SLICES = [
  'me',
  'adventure',
  'players',
  'scenes',
  'characters',
  'handouts',
  'notes',
  'journal',
  'rollTables',
  'compendium',
] as const satisfies readonly (keyof SearchState)[];

let cache: { from: SearchState; index: RefIndex } | null = null;

/** Verzeichnis zum Zustand; bleibt dasselbe, solange sich keine der Listen ändert. */
function refIndex(s: SearchState): RefIndex {
  const last = cache;
  if (last && SLICES.every((k) => last.from[k] === s[k])) return last.index;
  const targets = linkTargets(s);
  const byKey = new Map<string, SearchHit>();
  // Gleicher Name: das erste Ziel gilt (Szene vor Bogen vor Handout … vor Kompendium).
  for (const { hit, names } of targets)
    for (const key of names.map(refKey)) if (!byKey.has(key)) byKey.set(key, hit);
  const from = Object.fromEntries(SLICES.map((k) => [k, s[k]])) as unknown as SearchState;
  cache = { from, index: { targets, byKey } };
  return cache.index;
}

/** Ziel eines Verweises, `null` = gibt es nicht oder kennt dieser Client nicht. */
export const findRef = (s: SearchState, name: string): SearchHit | null =>
  refIndex(s).byKey.get(refKey(name)) ?? null;

/** Sehen alle Spieler dieses Ziel? Sonst lesen sie nur den Text (siehe refs.ts im Server). */
export function playersSee(s: SearchState, hit: SearchHit): boolean {
  switch (hit.kind) {
    case 'handout':
      return s.handouts[hit.id]?.visibility === 'all';
    case 'character':
      return !!s.characters[hit.id]?.ownerPlayerId;
    case 'journal':
      return true;
    case 'compendium':
      return hit.label !== 'compMonsters';
    default:
      return false;
  }
}

/** Zeichen, die in einem Verweis nicht vorkommen können. */
const UNLINKABLE = /[[\]|\n]/;

/** Vorschläge zum angefangenen Namen; `shared` = nur, was auch die Spieler sehen. */
export function suggestRefs(s: SearchState, query: string, shared: boolean): SearchHit[] {
  const key = refKey(query);
  if (!key) return [];
  const { targets, byKey } = refIndex(s);
  return targets
    .filter(
      ({ hit }) =>
        refKey(hit.title).includes(key) &&
        !UNLINKABLE.test(hit.title) &&
        // Von Gleichnamigen nur das, zu dem der Verweis springt.
        byKey.get(refKey(hit.title)) === hit &&
        (!shared || playersSee(s, hit)),
    )
    .map((x) => ({ hit: x.hit, rank: nameRank(x.hit.title, query) }))
    .sort((a, b) => a.rank - b.rank)
    .slice(0, SUGGEST_MAX)
    .map((x) => x.hit);
}
