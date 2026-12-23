import type { HeroKey } from './heroes';

/** Titel und Text von Handout, Notiz oder Kartennotiz. */
export interface Titled {
  title: string;
  body: string;
}

/** Alle Texte des Einstiegsabenteuers; je Sprache eine Fassung mit denselben Schlüsseln. */
export interface StarterTexts {
  name: string;
  scenes: { inn: string; mill: string; shrine: string };
  images: { sketch: string };
  npcs: { host: string; merchant: string; miller: string };
  /** `why`: Bezug des Helden zum Dorf, steht als eigenes Feld im Bogen. */
  heroes: Record<HeroKey, { name: string; background: string; why: string }>;
  whyLabel: string;
  heroFolder: string;
  handouts: Record<'welcome' | 'slip' | 'debt' | 'sketch', Titled>;
  notes: Record<'start' | 'inn' | 'mill' | 'shrine' | 'ending', Titled>;
  tables: Record<'rumours' | 'unrest' | 'debris', { name: string; rows: readonly string[] }>;
  encounters: { thugs: string; guards: string; drowned: string };
  quests: { miller: Titled; bowl: Titled };
  clock: string;
  shop: string;
  pins: Record<
    'host' | 'merchant' | 'wheel' | 'grinding' | 'chamber' | 'tomb' | 'well' | 'hideout' | 'altar',
    Titled
  >;
  regions: Record<'leaveInn' | 'toInn' | 'toShrine' | 'toMill' | 'trap' | 'brook' | 'pool', string>;
  loot: {
    chest: { title: string; diary: string; diaryNote: string };
    niche: { title: string; brooch: string; broochNote: string };
    gift: string;
  };
  plan: Record<
    | 'assign'
    | 'inn'
    | 'welcome'
    | 'rumours'
    | 'leave'
    | 'mill'
    | 'thugs'
    | 'slip'
    | 'debt'
    | 'shrine'
    | 'guards'
    | 'sketch'
    | 'drowned'
    | 'ending',
    string
  >;
}
