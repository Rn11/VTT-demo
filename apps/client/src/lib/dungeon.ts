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
  generateDungeon,
  seededRandom,
  type DungeonOptions,
  type DungeonSpot,
  type LayoutEncounter,
  type LayoutItem,
  type LootTier,
  type MapLayout,
} from '@vtt/shared/mapgen';
import { READY_TABLES } from '../i18n/tables';
import { lang, t, type TextKey } from '../i18n';
import { entryName, findCompendiumEntry } from './compendium';

/** Zufallsverlies für den Baukasten: Generator (shared) plus Namen und Beute je Sprache. */

export type DungeonForm = Omit<DungeonOptions, 'seed' | 'edition'>;

const DEFAULT_PARTY_SIZE = 4;

/** Vorgabe: System, Stufe und Größe der Gruppe am Tisch. */
export function defaultDungeon(characters: readonly Character[]): DungeonForm {
  const system = adventureSystem(characters) ?? 'dnd5e';
  const levels = characters
    .filter((c) => c.ownerPlayerId !== null && c.templateId === system)
    .map((c) => characterLevel(c.values));
  const mean = levels.reduce((sum, l) => sum + l, 0) / (levels.length || 1);
  return {
    ...{ system, extent: 'medium', rooms: 7 },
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

function toItem(s: DungeonSpot, rng: Rng, catalog: CatalogOptions): LayoutItem {
  const at = { x: s.x, y: s.y };
  if (s.kind === 'trap') {
    const damage = lang === 'de' ? germanExpression(s.effect.damage) : s.effect.damage;
    return {
      ...{ ...at, kind: 'trap', name: t(`dungeonTrap_${s.trap}` as TextKey) },
      ...{ ...s.effect, damage },
    };
  }
  if (s.kind === 'loot')
    return { ...at, kind: 'loot', name: t('lootIconChest'), ...rollLoot(s.tier, rng, catalog) };
  const who = groupsText(s.groups);
  const name = s.boss ? t('dungeonBoss', { name: who }) : who;
  return { ...at, kind: 'encounter', name: name.slice(0, 80), groups: s.groups };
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
  return { ...layout, items: spots.map((s) => toItem(s, rng, catalog)) };
}
