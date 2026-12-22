import { crValue, type CompendiumEntry } from './compendium';

/** Kreaturenarten nach D&D 5e (samt Schwarm), für den Filter im Kompendium. */
export const CREATURE_KINDS = [
  'aberration',
  'beast',
  'celestial',
  'construct',
  'dragon',
  'elemental',
  'fey',
  'fiend',
  'giant',
  'humanoid',
  'monstrosity',
  'ooze',
  'plant',
  'swarm',
  'undead',
] as const;
export type CreatureKind = (typeof CREATURE_KINDS)[number];

/** Erkennung im Typ-Text; Schwarm zuerst („Schwarm winziger Tiere“). */
const KIND_WORDS: readonly [CreatureKind, RegExp][] = [
  ['swarm', /schwarm|swarm/i],
  ['aberration', /aberration/i],
  ['beast', /\btiere?\b|\bbeast/i],
  ['celestial', /celesti|himmlisch/i],
  ['construct', /konstrukt|construct/i],
  ['dragon', /drache|dragon/i],
  ['elemental', /elementar|elemental/i],
  ['fey', /feenwesen|\bfey\b/i],
  ['fiend', /unhold|fiend/i],
  ['humanoid', /humanoid/i],
  ['monstrosity', /monstrosit/i],
  ['ooze', /schlick|\booze/i],
  ['plant', /pflanze|\bplant/i],
  ['undead', /untot|undead/i],
  ['giant', /\briesen?\b|\bgiant\b/i],
];

/** Art aus dem Typ-Text („Großer Riese“, „Humanoid (dragonborn)“ ohne Zusatz); unbekannt = null. */
export function creatureKind(type: string): CreatureKind | null {
  const main = type.replace(/\([^)]*\)/g, '');
  return KIND_WORDS.find(([, re]) => re.test(main))?.[0] ?? null;
}

/** Auswahl im Kompendium; leere Felder schränken nicht ein. */
export interface MonsterFilter {
  kind?: CreatureKind;
  crMin?: string;
  crMax?: string;
}

/** Passt der Eintrag zu Art und HG? Werte anderer Systeme kennen beides nicht. */
export function matchesMonsterFilter(e: CompendiumEntry, f: MonsterFilter): boolean {
  if (!f.kind && !f.crMin && !f.crMax) return true;
  if (!e.monster) return false;
  const cr = crValue(e.monster.cr);
  return (
    (!f.kind || creatureKind(e.monster.type) === f.kind) &&
    (!f.crMin || cr >= crValue(f.crMin)) &&
    (!f.crMax || cr <= crValue(f.crMax))
  );
}

/** HG-Stufen nach D&D 5e (0 bis 30). */
export const CR_STEPS: readonly string[] = [
  '0',
  '1/8',
  '1/4',
  '1/2',
  ...Array.from({ length: 30 }, (_, i) => String(i + 1)),
];
