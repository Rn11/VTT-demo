import { RULE_TITLES, isRefName, nameRank, refKey } from '@vtt/shared';
import { rulesVersion } from './rules';
import {
  SEARCH_SLICES,
  linkTargets,
  searchState,
  type LinkTarget,
  type SearchHit,
  type SearchState,
} from './search';

/** Verweise in Texten auflösen: nur gegen das, was dieser Client kennt (vom Server gefiltert). */

/** So viele Vorschläge beim Tippen. */
const SUGGEST_MAX = 6;

/** Übersichten vom SL-Schirm fehlen hier: Spieler schlagen sie nicht nach. */
const RULE_KEYS: ReadonlySet<string> = new Set(RULE_TITLES.map(refKey));

interface RefIndex {
  targets: LinkTarget[];
  byKey: Map<string, SearchHit>;
}

let cache: { from: SearchState; rules: number; index: RefIndex } | null = null;

/** Verzeichnis zum Zustand; bleibt dasselbe, solange sich keine der Listen ändert. */
function refIndex(s: SearchState): RefIndex {
  const last = cache;
  const rules = rulesVersion();
  if (last?.rules === rules && SEARCH_SLICES.every((k) => last.from[k] === s[k])) return last.index;
  const targets = linkTargets(s);
  const byKey = new Map<string, SearchHit>();
  // Gleicher Name: das erste Ziel gilt (Szene vor Bogen vor Handout … vor Kompendium).
  for (const { hit, names } of targets)
    for (const key of names.map(refKey)) if (!byKey.has(key)) byKey.set(key, hit);
  cache = { from: searchState(s), rules, index: { targets, byKey } };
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
    case 'lore':
      return s.lore[hit.id]?.shown === true;
    case 'houseRule':
      return s.houseRules[hit.id]?.shown === true;
    case 'journal':
      return true;
    case 'compendium':
      return hit.label !== 'compMonsters';
    case 'quest':
      return s.quests.some((q) => q.id === hit.id && q.shown);
    case 'pin':
      // Nur auf ihrer Szene: Dort sind die Spieler, solange die Gruppe nicht aufgeteilt ist.
      return (
        hit.sceneId === s.adventure?.activeSceneId &&
        !!s.scenes[hit.sceneId ?? '']?.pins.some((p) => p.id === hit.id && p.visible)
      );
    case 'rule':
      return RULE_KEYS.has(refKey(hit.title));
    default:
      return false;
  }
}

/** Vorschläge zum angefangenen Namen; `shared` = nur, was auch die Spieler sehen. */
export function suggestRefs(s: SearchState, query: string, shared: boolean): SearchHit[] {
  const key = refKey(query);
  if (!key) return [];
  const { targets, byKey } = refIndex(s);
  return targets
    .filter(
      ({ hit, other }) =>
        !other &&
        refKey(hit.title).includes(key) &&
        isRefName(hit.title) &&
        // Von Gleichnamigen nur das, zu dem der Verweis springt.
        byKey.get(refKey(hit.title)) === hit &&
        (!shared || playersSee(s, hit)),
    )
    .map((x) => ({ hit: x.hit, rank: nameRank(x.hit.title, query) }))
    .sort((a, b) => a.rank - b.rank)
    .slice(0, SUGGEST_MAX)
    .map((x) => x.hit);
}
