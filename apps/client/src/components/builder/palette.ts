import type { DoorStyle, LayoutItem, PropKind, TileKind } from '@vtt/shared/mapgen';
import type { TextKey } from '../../i18n';

/** Grundfarbe je Bodenart (Farbfelder in der Palette, Vorschaubilder der Vorlagen). */
export const TILE_COLOR: Record<TileKind, string> = {
  rock: '#2b2622',
  wall: '#4a4540',
  forest: '#1f3a1c',
  stone: '#9c8f7c',
  wood: '#7a4f2a',
  cave: '#5a5047',
  grass: '#4f7f35',
  dirt: '#7a5c3c',
  cobble: '#6b665e',
  sand: '#d9c08c',
  water: '#2d6f95',
  carpet: '#7d1f22',
};

export const TILE_LABEL: Record<TileKind, TextKey> = {
  rock: 'tileRock',
  wall: 'tileWall',
  forest: 'tileForest',
  stone: 'tileStone',
  wood: 'tileWood',
  cave: 'tileCave',
  grass: 'tileGrass',
  dirt: 'tileDirt',
  cobble: 'tileCobble',
  sand: 'tileSand',
  water: 'tileWater',
  carpet: 'tileCarpet',
};

export const PROP_LABEL: Record<PropKind, TextKey> = {
  table: 'propTable',
  chair: 'propChair',
  barrel: 'propBarrel',
  crate: 'propCrate',
  chest: 'propChest',
  bed: 'propBed',
  shelf: 'propShelf',
  pillar: 'propPillar',
  torch: 'propTorch',
  campfire: 'propCampfire',
  tree: 'propTree',
  bush: 'propBush',
  boulder: 'propBoulder',
  statue: 'propStatue',
  well: 'propWell',
  stairs: 'propStairs',
  altar: 'propAltar',
  bones: 'propBones',
  rug: 'propRug',
  fountain: 'propFountain',
  bridge: 'propBridge',
  boat: 'propBoat',
  tent: 'propTent',
  log: 'propLog',
  stump: 'propStump',
  mushrooms: 'propMushrooms',
  reeds: 'propReeds',
  rubble: 'propRubble',
  coffin: 'propCoffin',
  throne: 'propThrone',
  cauldron: 'propCauldron',
  web: 'propWeb',
  crystals: 'propCrystals',
};

export type BuilderTool =
  'paint' | 'rect' | 'room' | 'fill' | 'door' | 'prop' | 'content' | 'erase';

export const DOOR_LABEL: Record<DoorStyle, TextKey> = {
  plain: 'builderDoorPlain',
  locked: 'builderDoorLocked',
  secret: 'builderDoorSecret',
};
export const DOOR_COLOR: Record<DoorStyle, string> = {
  plain: '#a8692c',
  locked: '#c0392b',
  secret: '#7d5fb2',
};

export type ItemKind = LayoutItem['kind'];
export const ITEM_KINDS: readonly ItemKind[] = ['trap', 'loot', 'encounter'];
export const ITEM_ICON: Record<ItemKind, string> = { trap: '⚠️', loot: '💰', encounter: '⚔️' };
export const ITEM_LABEL: Record<ItemKind, TextKey> = {
  trap: 'regionTrap',
  loot: 'lootDefaultName',
  encounter: 'builderEncounter',
};

export const TOOLS: readonly { id: BuilderTool; label: TextKey; icon: string; key: string }[] = [
  { id: 'paint', label: 'toolPaint', icon: '🖌', key: 'b' },
  { id: 'rect', label: 'toolRect', icon: '▭', key: 'r' },
  { id: 'room', label: 'toolRoom', icon: '⌂', key: 'm' },
  { id: 'fill', label: 'toolFill', icon: '🪣', key: 'f' },
  { id: 'door', label: 'toolDoor', icon: '🚪', key: 'd' },
  { id: 'prop', label: 'toolProp', icon: '🪑', key: 'o' },
  { id: 'content', label: 'toolContent', icon: '💰', key: 'i' },
  { id: 'erase', label: 'toolErase', icon: '⌫', key: 'e' },
];
