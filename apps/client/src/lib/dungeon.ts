import {
  BUILTIN_ENTRIES,
  DEFAULT_EDITION,
  adventureSystem,
  characterLevel,
  germanExpression,
  lootFromText,
  lootWithStats,
  rollOnTable,
  type CatalogOptions,
  type Character,
  type CompendiumEntry,
  type Edition,
  type Rng,
} from '@vtt/shared';
import {
  DUNGEON_MAX_LEVEL,
  DUNGEON_MAX_PARTY,
  MonsterPicker,
  generateDungeon,
  seededDice,
  seededRandom,
  trapEffect,
  type DungeonOptions,
  type DungeonSpot,
  type LayoutEncounter,
  type LayoutItem,
  type LayoutTrap,
  type LootTier,
  type MapLayout,
  type TrapKind,
} from '@vtt/shared/mapgen';
import { editionOf } from './edition';
import { useGame } from './store';
import { READY_TABLES } from '../i18n/tables';
import { lang, t, type TextKey } from '../i18n';
import { entryName, findCompendiumEntry } from './compendium';

/** Zufallsverlies für den Baukasten: Generator (shared) plus Namen und Beute je Sprache. */

export type DungeonForm = Omit<DungeonOptions, 'seed' | 'edition'>;

const DEFAULT_PARTY_SIZE = 4;
/** Wie im Bauplan (`layoutEncounterSchema`). */
const ENCOUNTER_NAME_MAX = 80;

/** Vorgabe: System, Stufe und Größe der Gruppe am Tisch. */
export function defaultDungeon(characters: readonly Character[]): DungeonForm {
  const system = adventureSystem(characters) ?? 'dnd5e';
  const levels = characters
    .filter((c) => c.ownerPlayerId !== null && c.templateId === system)
    .map((c) => characterLevel(c.values));
  const mean = levels.reduce((sum, l) => sum + l, 0) / (levels.length || 1);
  return {
    ...{ system, shape: 'rooms', extent: 'medium', rooms: 7 },
    level: Math.min(DUNGEON_MAX_LEVEL, Math.max(1, Math.round(mean))),
    size: Math.min(DUNGEON_MAX_PARTY, levels.length || DEFAULT_PARTY_SIZE),
    ...{ secrets: true, traps: true, loot: true, encounters: true },
  };
}

const LOOT_TABLES: Record<LootTier, string> = {
  small: 'loot-pockets',
  chest: 'loot-chest',
  hoard: 'loot-hoard',
};
/** Tabellen in der Form, die der Tabellenwürfel erwartet. */
const tables = READY_TABLES[lang].map((x) => ({
  ...{ id: x.id, name: x.name, rows: [...x.rows], dice: x.dice ?? '', images: [] },
}));

function rollLoot(tier: LootTier, rng: Rng, catalog: CatalogOptions) {
  const table = tables.find((x) => x.id === LOOT_TABLES[tier]);
  if (!table) return { coins: 0, items: [] };
  return lootWithStats(lootFromText(rollOnTable(table, tables, rng).text), catalog);
}

/** „Goblin ×3, Ork“. */
export const groupsText = (groups: LayoutEncounter['groups']): string =>
  groups
    .map((g) => {
      const entry = findCompendiumEntry(g.entryId);
      const name = entry ? entryName(entry) : '?';
      return g.count > 1 ? `${name} ×${g.count}` : name;
    })
    .join(', ');

type Party = Pick<DungeonForm, 'system' | 'level' | 'size'>;

/** Falle dieser Art mit Namen und Werten passend zur Stufe. */
export function trapItem(
  trap: TrapKind,
  at: { x: number; y: number },
  party: Pick<Party, 'system' | 'level'>,
): LayoutTrap {
  const effect = trapEffect(trap, party);
  const damage = lang === 'de' ? germanExpression(effect.damage) : effect.damage;
  const name = t(`dungeonTrap_${trap}` as TextKey);
  return { x: at.x, y: at.y, kind: 'trap', name, ...effect, damage };
}

/** Beute aus den fertigen Tabellen, für eine Truhe im Baukasten. */
export function rollChest(tier: LootTier, seed: number, { system }: Pick<Party, 'system'>) {
  const st = useGame.getState();
  const custom = Object.values(st.compendium);
  const rnd = seededRandom(seed);
  const rng: Rng = (sides) => 1 + Math.floor(rnd() * sides);
  return rollLoot(tier, rng, { custom, system, lang, edition: editionOf(st) });
}

/** Passende Monster für eine Begegnung; null, wenn das System keine hat. */
export function rollMonsters(
  need: { space: number; boss: boolean },
  seed: number,
  { system, level, size }: Party,
): LayoutEncounter['groups'] | null {
  const st = useGame.getState();
  const entries = [...BUILTIN_ENTRIES, ...Object.values(st.compendium)];
  const party = { system, level, size, edition: editionOf(st) };
  return new MonsterPicker(entries, party, seededDice(seed)).pick(need);
}

/** Von Hand gesetzter Inhalt mit brauchbaren Vorgaben; Begegnungen warten noch auf Monster. */
export function newItem(
  kind: LayoutItem['kind'],
  at: { x: number; y: number },
  party: Party,
): LayoutItem {
  if (kind === 'trap') return trapItem('pit', at, party);
  if (kind === 'loot') return { ...at, kind, name: t('lootIconChest'), coins: 0, items: [] };
  return { ...at, kind, name: '', groups: [] };
}

/** Neue Monster eintragen; ein Name, der nur die alten aufzählt, zieht mit. */
export function withGroups(
  item: LayoutEncounter,
  groups: LayoutEncounter['groups'],
): LayoutEncounter {
  const auto = !item.name || item.name === encounterName(item.groups);
  return { ...item, groups, name: auto ? encounterName(groups) : item.name };
}

const encounterName = (groups: LayoutEncounter['groups']): string =>
  groupsText(groups).slice(0, ENCOUNTER_NAME_MAX).trim();

function toItem(s: DungeonSpot, rng: Rng, catalog: CatalogOptions, party: Party): LayoutItem {
  const at = { x: s.x, y: s.y };
  if (s.kind === 'trap') return trapItem(s.trap, at, party);
  if (s.kind === 'loot')
    return { ...at, kind: 'loot', name: t('lootIconChest'), ...rollLoot(s.tier, rng, catalog) };
  const who = groupsText(s.groups);
  const name = s.boss ? t('dungeonBoss', { name: who }) : who;
  return { ...at, kind: 'encounter', name: name.slice(0, ENCOUNTER_NAME_MAX), groups: s.groups };
}

/** Fertiger Bauplan samt Inhalt; gleicher Samen = gleiches Verlies. */
export function buildDungeonLayout(
  form: DungeonForm,
  seed: number,
  custom: readonly CompendiumEntry[],
  edition: Edition = DEFAULT_EDITION,
): MapLayout {
  const { layout, spots } = generateDungeon({ ...form, edition, seed }, [
    ...BUILTIN_ENTRIES,
    ...custom,
  ]);
  const rnd = seededRandom(seed);
  const rng: Rng = (sides) => 1 + Math.floor(rnd() * sides);
  const catalog: CatalogOptions = { custom, system: form.system, lang, edition };
  return { ...layout, items: spots.map((s) => toItem(s, rng, catalog, form)) };
}
