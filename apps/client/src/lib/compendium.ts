import {
  BUILTIN_ENTRIES,
  DEFAULT_EDITION,
  editionRank,
  inEdition,
  builtinEntry,
  crValue,
  entryPortrait,
  localizeEntry,
  matchesMonsterFilter,
  matchesQuery,
  nameRank,
  tokenSvg,
  type Asset,
  type Character,
  type CompendiumData,
  type CompendiumEntry,
  type CompendiumKind,
  type CompendiumSystem,
  type Edition,
  type MonsterFilter,
  type Portrait,
} from '@vtt/shared';
import { api } from './api';
import { buildFacts } from './buildFacts';
import { send } from './socket';
import { actorId } from './rights';
import { shownSceneId, useGame, type GameState } from './store';
import { freeTokenSpot } from './tokenPlacement';
import { rollHpOption } from './rollHp';
import type { IconName } from '../components/Icon';
import { lang, t, type TextKey } from '../i18n';
import { rollHpOption } from './rollHp';

export const KIND_LABEL: Record<CompendiumKind, TextKey> = {
  monster: 'compMonsters',
  item: 'compItems',
  spell: 'compSpells',
  class: 'compClasses',
  subclass: 'compSubclasses',
  species: 'compSpecies',
  background: 'compBackgrounds',
};

export const KIND_ICON: Record<CompendiumKind, IconName> = {
  monster: 'books',
  item: 'shield',
  spell: 'sparkle',
  class: 'swords',
  subclass: 'swords',
  species: 'people',
  background: 'quill',
};

/** Angezeigter Name je Sprache. */
export const entryName = (e: Pick<CompendiumEntry, 'name' | 'nameEn'>): string =>
  lang === 'en' && e.nameEn ? e.nameEn : e.name;

/** Sortierung: Monster nach HG, Zauber nach Grad, dann Name. */
function rank(e: CompendiumEntry): number {
  if (e.monster) return crValue(e.monster.cr);
  return e.level ?? 0;
}

/** Eingebauter Eintrag in der Sprache der Oberfläche. */
const builtinShown = BUILTIN_ENTRIES.map((e) => localizeEntry(e, lang));

export interface EntryFilter {
  system?: CompendiumSystem | 'all';
  /** System des Abenteuers: dessen Einträge zuerst, z. B. D&D-Goblin vor Shadowdark-Goblin. */
  prefer?: CompendiumSystem | null;
  monster?: MonsterFilter;
  /** Nur, was in diesem Regelstand gilt; fehlt = beide Fassungen. */
  edition?: Edition;
  /** Bei beiden Fassungen steht diese zuerst. */
  preferEdition?: Edition;
}

/**
 * Eingebaute + eigene Einträge, gefiltert (Art, System, Regelstand, Suche, bei Monstern Kreaturenart/HG)
 * und sortiert (Treffer im Namen zuerst).
 */
export function filterEntries(
  custom: readonly CompendiumEntry[],
  kind: CompendiumKind,
  query: string,
  { system = 'all', prefer = null, monster = {}, edition, preferEdition }: EntryFilter = {},
): CompendiumEntry[] {
  const other = (e: CompendiumEntry) => editionRank(e, edition ?? preferEdition ?? DEFAULT_EDITION);
  const first = (e: CompendiumEntry) => (prefer && e.system !== prefer ? 1 : 0);
  return [...custom, ...builtinShown]
    .filter(
      (e) =>
        e.kind === kind &&
        // Eigene Einträge immer zeigen, sonst verschwinden sie im System-Filter.
        (system === 'all' || e.system === system || e.source === 'custom') &&
        (!edition || inEdition(e, edition)) &&
        matchesMonsterFilter(e, monster) &&
        matchesQuery(e, query),
    )
    .sort(
      (a, b) =>
        first(a) - first(b) ||
        nameRank(entryName(a), query) - nameRank(entryName(b), query) ||
        rank(a) - rank(b) ||
        entryName(a).localeCompare(entryName(b)) ||
        other(a) - other(b),
    );
}

const portraitCache = new Map<Portrait, string>();
/** Porträt als Bild-URL (im Code gemalt, kein Netz nötig). */
export function portraitUrl(kind: Portrait): string {
  let url = portraitCache.get(kind);
  if (!url) {
    url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(tokenSvg(kind))}`;
    portraitCache.set(kind, url);
  }
  return url;
}

/** Eingebauter oder eigener Eintrag zu einer ID. */
export const findCompendiumEntry = (id: string): CompendiumEntry | undefined =>
  builtinEntry(id) ?? useGame.getState().compendium[id];

/** Bild für Figuren eines Eintrags: eigenes Bild, sonst gemaltes Porträt als Bild des Abenteuers. */
export async function entryAsset(entry: CompendiumEntry): Promise<string | null> {
  if (entry.assetId) return entry.assetId;
  const advId = useGame.getState().adventure?.id;
  const portrait = entryPortrait(entry);
  if (!advId || !portrait) return null;
  try {
    const r = await api.post<{ asset: Asset }>(`/api/adventures/${advId}/portraits/${portrait}`);
    return r.asset.id;
  } catch {
    return null; // Ohne Porträt geht es auch (z. B. Vorschau ohne Bildserver).
  }
}

/** Monster auf die angezeigte Szene setzen (an `at` oder in die Bildmitte, freies Feld). */
export async function spawnMonster(
  entry: CompendiumEntry,
  hidden: boolean,
  at: { x: number; y: number } | null,
): Promise<void> {
  const st = useGame.getState();
  const sceneId = shownSceneId(st);
  const scene = sceneId ? st.scenes[sceneId] : undefined;
  const portrait = entryPortrait(entry);
  if (!scene || !portrait || !st.adventure) return;
  const center = at ?? { x: scene.mapWidth / 2, y: scene.mapHeight / 2 };
  const occupied = Object.values(st.tokens).filter((tk) => tk.sceneId === scene.id);
  const p = freeTokenSpot(center, occupied, scene);
  const assetId = await entryAsset(entry);
  send({
    type: 'compendium.spawn',
    entryId: entry.id,
    sceneId: scene.id,
    x: Math.round(p.x),
    y: Math.round(p.y),
    hidden,
    assetId,
    lang,
    ...rollHpOption(),
  });
}

/** Gegenstand/Zauber in einen Bogen legen (Server prüft Rechte); gleicher Gegenstand erhöht die Anzahl. */
export function giveToCharacter(entry: CompendiumEntry, c: Character, scroll = false): void {
  send({
    type: 'compendium.give',
    entryId: entry.id,
    target: { kind: 'character', id: c.id },
    ...(scroll ? { scroll } : {}),
    lang,
  });
}

/** Gegenstand/Zauber in den Bogen einer Figur legen. */
export function giveToToken(entry: CompendiumEntry, tokenId: string): void {
  send({
    type: 'compendium.give',
    entryId: entry.id,
    target: { kind: 'token', id: tokenId },
    lang,
  });
}

/** Bögen, in die der Betrachter Kompendium-Einträge legen darf (SL: alle, Spieler: eigene). */
export function droppableCharacters(st: Pick<GameState, 'me' | 'characters'>): Character[] {
  const me = st.me;
  return Object.values(st.characters).filter(
    (c) => me?.role === 'gm' || (!!actorId(me) && c.ownerPlayerId === actorId(me)),
  );
}

/** Anzeigename je Spielsystem (Eigennamen, nicht übersetzt). */
export const SYSTEM_LABEL: Record<CompendiumSystem, string> = {
  dnd5e: 'D&D 5e',
  coc7: 'Call of Cthulhu',
  deltagreen: 'Delta Green',
  shadowdark: 'Shadowdark',
  morkborg: 'Mörk Borg',
};

const META_MAX = 120;

/** Vorschlag für die Kurzinfo eines eigenen Monsters/einer Kreatur aus den Werten (sonst leer). */
export function suggestMeta(d: CompendiumData): string {
  if (d.build) return buildFacts(d.build)[0]?.slice(0, META_MAX) ?? '';
  if (d.kind !== 'monster') return '';
  if (d.monster)
    return [d.monster.type, `${t('compCr')} ${d.monster.cr}`].filter(Boolean).join(' · ');
  const v = d.creature?.values ?? {};
  const part = (label: string, key: string) =>
    v[key] === undefined || v[key] === '' ? [] : [`${label} ${v[key]}`];
  const parts =
    d.system === 'shadowdark'
      ? [...part(t('compLevelShort'), 'level'), ...part(t('compAc'), 'ac')]
      : part(t('compHp'), d.system === 'morkborg' ? 'hpMax' : 'hp');
  return parts.join(' · ');
}
