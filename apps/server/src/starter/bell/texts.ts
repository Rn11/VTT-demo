import type { Titled } from '../texts';
import type { CreatureKey } from './creatures';
import type { InvestigatorKey } from './investigators';
import type { BellScene } from './maps';

type Attack = { name: string; text: string };

/** Alle Texte zu „Die Glocke unter dem Watt“; je Sprache eine Fassung mit denselben Schlüsseln. */
export interface BellTexts {
  name: string;
  scenes: Record<BellScene, string>;
  images: { sketch: string };
  npcs: Record<'landlady' | 'teacher' | 'sexton' | 'bell', string>;
  /** `why`: Bezug zur Lehrerin, steht als eigenes Feld im Bogen. */
  investigators: Record<
    InvestigatorKey,
    { name: string; occupation: string; residence: string; why: string }
  >;
  whyLabel: string;
  folder: string;
  calendar: { months: readonly string[]; weekdays: readonly string[]; moon: string };
  creatures: Record<
    CreatureKey,
    {
      name: string;
      occupation: string;
      meta: string;
      body: string;
      notes: string;
      attacks: readonly [Attack, Attack];
    }
  >;
  handouts: Record<'welcome' | 'letter' | 'chronicle' | 'diary' | 'sketch' | 'farewell', Titled>;
  notes: Record<'start' | 'rules' | BellScene | 'ending', Titled>;
  tables: Record<'rumours' | 'unrest' | 'visions', { name: string; rows: readonly string[] }>;
  encounters: { grave: string; finale: string };
  quests: { teacher: Titled; bell: Titled };
  clock: string;
  pins: Record<
    'landlady' | 'room' | 'grave' | 'chapel' | 'hut' | 'ossuary' | 'cell' | 'bell' | 'sexton',
    Titled
  >;
  regions: Record<
    'leaveInn' | 'toInn' | 'toCrypt' | 'toChapel' | 'surf' | 'flooded' | 'lake',
    string
  >;
  loot: Record<
    'chest' | 'seaChest' | 'shotgun',
    { title: string; items: readonly { name: string; note: string }[] }
  >;
  /** Beschriftung der Makroleiste (höchstens 40 Zeichen). */
  macros: Record<
    | 'grave'
    | 'drowned'
    | 'bell'
    | 'listener'
    | 'spot'
    | 'listen'
    | 'library'
    | 'psychology'
    | 'luck'
    | 'unrest',
    string
  >;
  plan: Record<
    | 'assign'
    | 'inn'
    | 'welcome'
    | 'letter'
    | 'rumours'
    | 'chronicle'
    | 'diary'
    | 'chapel'
    | 'grave'
    | 'farewell'
    | 'sketch'
    | 'crypt'
    | 'visions'
    | 'finale'
    | 'ending',
    string
  >;
}
