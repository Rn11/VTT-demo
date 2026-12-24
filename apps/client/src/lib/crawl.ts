import { crawlRulesOf, type Crawl, type CrawlRules, type RollTable, type Token } from '@vtt/shared';
import { isOwn } from './ownTurn';
import { travelGroup } from './travel';
import { shownSceneId, type GameState } from './store';
import { tokenSitsOut } from './standIn';

/** Ist gerade die eigene Figur in der Erkundungsrunde dran (und kein Kampf)? */
export function ownCrawlTurn(
  s: Pick<GameState, 'me' | 'tokens' | 'characters' | 'crawl' | 'combat'>,
): boolean {
  const current = s.crawl?.currentId;
  if (!current || s.combat.active) return false;
  return isOwn(s, { tokenId: current, characterId: s.tokens[current]?.characterId ?? null });
}

/** Einstellungen der Szene, die die SL gerade ansieht. */
export function shownCrawlRules(s: GameState): { sceneId: string; rules: CrawlRules } | null {
  const scene = s.scenes[shownSceneId(s) ?? ''];
  return scene ? { sceneId: scene.id, rules: crawlRulesOf(scene) } : null;
}

/** Figuren für die Zugfolge: Auswahl auf der Karte, sonst alle sichtbaren Figuren der Spieler; ohne schon Eingetragene. */
export function crawlCandidates(s: GameState): Token[] {
  const id = shownSceneId(s);
  if (!id) return [];
  const known = new Set(s.crawl?.members.map((m) => m.tokenId));
  // Heute Abwesende nur, wenn die SL sie ausdrücklich auswählt.
  const chosen = new Set(s.selectedTokenIds);
  return travelGroup(s, { id }).filter(
    (t) => !known.has(t.id) && (chosen.has(t.id) || !tokenSitsOut(s, t)),
  );
}

/** Tabelle des offenen Vorschlags, wenn er zu einer Szene der Runde gehört (sonst von anderswo gewürfelt). */
export function crawlEncounterTable(s: GameState): RollTable | undefined {
  const id = s.tableResult?.tableId;
  const ours = s.crawl?.members.some((m) => {
    const scene = s.scenes[s.tokens[m.tokenId]?.sceneId ?? ''];
    return !!scene && crawlRulesOf(scene).tableId === id;
  });
  return id && ours ? s.rollTables[id] : undefined;
}

/** Zugfolge mit einer Figur um einen Platz verschoben (−1 = nach vorn). */
export function movedOrder(crawl: Pick<Crawl, 'members'>, tokenId: string, by: -1 | 1): string[] {
  const ids = crawl.members.map((m) => m.tokenId);
  const from = ids.indexOf(tokenId);
  const to = from + by;
  if (from < 0 || to < 0 || to >= ids.length) return ids;
  return ids.with(from, ids[to]!).with(to, tokenId);
}
