import { z } from 'zod';
import { SKILL_KEYS } from './chargen-data';
import { FIGHTING_STYLES } from './fighting-style-keys';
import type { Name } from './levelup-data';
import { ASI_ABILITIES, type AsiAbility } from './subclasses';

/**
 * Talente nach SRD 5.2.1 (CC BY 4.0), Regelstand 2024: Herkunftstalente, Ringer, Epische Gaben.
 * Kampfstil-Talente stecken in einem Eintrag mit Wahl des Stils. Einrechnen: feats-2024.ts.
 */

export const ORIGIN_FEAT_KEYS = ['alert', 'magicInitiate', 'savageAttacker', 'skilled'] as const;
export type OriginFeatKey = (typeof ORIGIN_FEAT_KEYS)[number];
export const EPIC_BOON_KEYS = [
  'dimensionalTravel',
  'combatProwess',
  'nightSpirit',
  'fate',
  'irresistibleOffense',
  'truesight',
  'spellRecall',
] as const;
export const FEAT_KEYS = [
  ...ORIGIN_FEAT_KEYS,
  'grappler',
  'fightingStyle',
  ...EPIC_BOON_KEYS,
] as const;
export type FeatKey = (typeof FEAT_KEYS)[number];

/** Zauberlisten für „Eingeweihter der Magie“. */
export const INITIATE_LISTS = ['cleric', 'druid', 'wizard'] as const;
export type InitiateList = (typeof INITIATE_LISTS)[number];
export const INITIATE_CANTRIPS = 2;
export const SKILLED_COUNT = 3;

export interface Feat {
  name: Name;
  /** Kurzer Regeltext für den Bogen. */
  text: Name;
  kind: 'origin' | 'general' | 'epic';
  /** Attribute, von denen eines um 1 steigt; fehlt = keines. */
  abilities?: readonly AsiAbility[];
  /** Voraussetzung: eines dieser Attribute mindestens 13. */
  needs?: readonly AsiAbility[];
  /** Nur für Klassen, die zaubern. */
  caster?: boolean;
  /** Kampfstil-Talent: nur mit dem Klassenmerkmal „Kampfstil“. */
  style?: boolean;
}

export const FEAT_NEEDS_SCORE = 13;

export const FEATS: Readonly<Record<FeatKey, Feat>> = {
  alert: {
    name: ['Wachsam', 'Alert'],
    text: [
      'Übungsbonus auf Initiative; Initiative danach mit einem Verbündeten tauschbar',
      'Proficiency Bonus to Initiative; may swap Initiative with a willing ally',
    ],
    kind: 'origin',
  },
  magicInitiate: {
    name: ['Eingeweihter der Magie', 'Magic Initiate'],
    text: [
      'zwei Zaubertricks, ein Zauber des 1. Grades (1× je langer Rast ohne Zauberplatz)',
      'two cantrips, one level 1 spell (once per Long Rest without a slot)',
    ],
    kind: 'origin',
  },
  savageAttacker: {
    name: ['Wilder Angreifer', 'Savage Attacker'],
    text: [
      'einmal je Zug die Schadenswürfel der Waffe zweimal würfeln und ein Ergebnis wählen',
      'once per turn, roll the weapon’s damage dice twice and use either roll',
    ],
    kind: 'origin',
  },
  skilled: {
    name: ['Begabt', 'Skilled'],
    text: ['drei weitere Fertigkeiten', 'three more skills'],
    kind: 'origin',
  },
  grappler: {
    name: ['Ringer', 'Grappler'],
    text: [
      'mit einem waffenlosen Treffer Schaden machen und packen; Vorteil gegen Gepackte; Gepackte ohne Aufpreis bewegen',
      'damage and grapple with one Unarmed Strike; Advantage against creatures you grapple; no extra movement cost',
    ],
    kind: 'general',
    abilities: ['str', 'dex'],
    needs: ['str', 'dex'],
  },
  fightingStyle: {
    name: ['Kampfstil', 'Fighting Style'],
    text: ['ein weiterer Kampfstil, dauerhaft', 'one more fighting style, permanently'],
    kind: 'general',
    style: true,
  },
  dimensionalTravel: {
    name: ['Gabe des Dimensionsreisens', 'Boon of Dimensional Travel'],
    text: [
      'nach Angriffs- oder Magieaktion bis zu 9 m teleportieren',
      'after the Attack or Magic action, teleport up to 30 feet',
    ],
    kind: 'epic',
    abilities: ASI_ABILITIES,
  },
  combatProwess: {
    name: ['Gabe der Kampffertigkeit', 'Boon of Combat Prowess'],
    text: [
      'einmal bis zum nächsten eigenen Zug einen Fehlschlag in einen Treffer verwandeln',
      'once until your next turn, turn a miss into a hit',
    ],
    kind: 'epic',
    abilities: ASI_ABILITIES,
  },
  nightSpirit: {
    name: ['Gabe des Nachtgeists', 'Boon of the Night Spirit'],
    text: [
      'in dämmrigem Licht oder Dunkelheit: als Bonusaktion unsichtbar; Resistenz gegen alles außer Gleißend und Psychisch',
      'in Dim Light or Darkness: Invisible as a Bonus Action; Resistance to all but Psychic and Radiant',
    ],
    kind: 'epic',
    abilities: ASI_ABILITIES,
  },
  fate: {
    name: ['Gabe des Schicksals', 'Boon of Fate'],
    text: [
      '2W4 auf eine W20-Prüfung innerhalb von 18 m addieren oder davon abziehen; 1× je Initiative oder Rast',
      'add or subtract 2d4 on a D20 Test within 60 feet; once per Initiative or rest',
    ],
    kind: 'epic',
    abilities: ASI_ABILITIES,
  },
  irresistibleOffense: {
    name: ['Gabe des Unwiderstehlichen Angriffs', 'Boon of Irresistible Offense'],
    text: [
      'Hieb-, Stich- und Wuchtschaden ignoriert Resistenz; bei einer 20 Zusatzschaden in Höhe des erhöhten Attributswerts',
      'Bludgeoning, Piercing, Slashing ignore Resistance; on a 20, extra damage equal to the increased score',
    ],
    kind: 'epic',
    abilities: ['str', 'dex'],
  },
  truesight: {
    name: ['Gabe des Wahren Blicks', 'Boon of Truesight'],
    text: ['Wahrer Blick 18 m', 'Truesight 60 feet'],
    kind: 'epic',
    abilities: ASI_ABILITIES,
  },
  spellRecall: {
    name: ['Gabe der Zaubererinnerung', 'Boon of Spell Recall'],
    text: [
      'beim Wirken mit einem Platz des 1. bis 4. Grades 1W4 würfeln: gleich dem Grad bleibt der Platz erhalten',
      'casting with a level 1–4 slot, roll 1d4: if it equals the level, the slot isn’t expended',
    ],
    kind: 'epic',
    abilities: ['int', 'wis', 'cha'],
    caster: true,
  },
};

const KEY_MAX = 64;
const spellKey = z.string().min(1).max(KEY_MAX);

/** Wahl eines Talents samt seiner Einzelheiten. */
export const featPickSchema = z.object({
  pick: z.enum(FEAT_KEYS),
  /** Attribut, das um 1 steigt (Ringer, Epische Gaben). */
  ability: z.enum(ASI_ABILITIES).optional(),
  /** Eingeweihter der Magie. */
  list: z.enum(INITIATE_LISTS).optional(),
  cantrips: z.array(spellKey).max(INITIATE_CANTRIPS).optional(),
  spell: spellKey.optional(),
  /** Begabt. */
  skills: z.array(z.enum(SKILL_KEYS)).max(SKILLED_COUNT).optional(),
  /** Kampfstil. */
  style: z.enum(FIGHTING_STYLES).optional(),
});
export type FeatPick = z.infer<typeof featPickSchema>;
