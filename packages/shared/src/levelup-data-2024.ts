import type { Edition } from './edition';
import { DND_CLASSES, type DndClassKey, type FeatureRow, type Name } from './levelup-data';
import { SUBCLASSES, type Subclass } from './subclasses';

/**
 * Klassen- und Unterklassenmerkmale je Stufe nach SRD 5.2.1 (CC BY 4.0), Regelstand 2024.
 * Trefferwürfel, Zauberart und Erkennung der Klassen bleiben in `levelup-data.ts`.
 */

const ROW_ASI: readonly FeatureRow[] = [4, 8, 12, 16].map((l): FeatureRow => [l, 'asi']);
/** Attributswerterhöhung (mit Zusatzstufen), Epische Gabe und die Stufen der Unterklasse. */
const common = (subs: readonly number[], extraAsi: readonly number[] = []): FeatureRow[] => [
  ...subs.map((l): FeatureRow => [l, 'sub']),
  ...ROW_ASI,
  ...extraAsi.map((l): FeatureRow => [l, 'asi']),
  [19, 'boon'],
];

const SPELLCASTING: Name = ['Zauberwirken', 'Spellcasting'];
const MASTERY: Name = ['Waffenbeherrschung', 'Weapon Mastery'];
const EXTRA_ATTACK: Name = ['Zusätzlicher Angriff', 'Extra Attack'];
const STYLE: Name = ['Kampfstil', 'Fighting Style'];
const EXPERTISE: Name = ['Expertise', 'Expertise'];
const UNARMORED: Name = ['Ungerüstete Verteidigung', 'Unarmored Defense'];
const EVASION: Name = ['Entrinnen', 'Evasion'];

export interface ClassRows {
  sub: Name;
  features: readonly FeatureRow[];
}

const CLASSES_2024: Readonly<Record<DndClassKey, ClassRows>> = {
  barbarian: {
    sub: ['Barbaren-Unterklasse', 'Barbarian Subclass'],
    features: [
      [1, ['Kampfrausch', 'Rage']],
      [1, UNARMORED],
      [1, MASTERY],
      [2, ['Gefahrengespür', 'Danger Sense']],
      [2, ['Rücksichtsloser Angriff', 'Reckless Attack']],
      [3, ['Urwissen (eine weitere Fertigkeit)', 'Primal Knowledge (one more skill)']],
      [5, EXTRA_ATTACK],
      [5, ['Schnelle Bewegung', 'Fast Movement']],
      [7, ['Instinktiver Sprung', 'Instinctive Pounce']],
      [7, ['Wilder Instinkt', 'Feral Instinct']],
      [9, ['Brutaler Hieb', 'Brutal Strike']],
      [11, ['Unerbittlicher Kampfrausch', 'Relentless Rage']],
      [13, ['Verbesserter Brutaler Hieb', 'Improved Brutal Strike']],
      [15, ['Anhaltender Kampfrausch', 'Persistent Rage']],
      [17, ['Verbesserter Brutaler Hieb (2W10)', 'Improved Brutal Strike (2d10)']],
      [18, ['Unbändige Stärke', 'Indomitable Might']],
      [
        20,
        [
          'Meister der Wildnis (ST und KO +4, bis 25)',
          'Primal Champion (STR and CON +4, up to 25)',
        ],
      ],
      ...common([3, 6, 10, 14]),
    ],
  },
  bard: {
    sub: ['Barden-Unterklasse', 'Bard Subclass'],
    features: [
      [1, ['Bardische Inspiration (W6)', 'Bardic Inspiration (d6)']],
      [1, SPELLCASTING],
      [2, ['Expertise (zwei Fertigkeiten)', 'Expertise (two skills)']],
      [2, ['Alleskönner', 'Jack of All Trades']],
      [5, ['Bardische Inspiration (W8)', 'Bardic Inspiration (d8)']],
      [5, ['Quelle der Inspiration', 'Font of Inspiration']],
      [7, ['Bannlied', 'Countercharm']],
      [9, ['Expertise (zwei weitere)', 'Expertise (two more)']],
      [10, ['Bardische Inspiration (W10)', 'Bardic Inspiration (d10)']],
      [10, ['Magische Geheimnisse', 'Magical Secrets']],
      [15, ['Bardische Inspiration (W12)', 'Bardic Inspiration (d12)']],
      [18, ['Überlegene Inspiration', 'Superior Inspiration']],
      [20, ['Worte der Schöpfung', 'Words of Creation']],
      ...common([3, 6, 14]),
    ],
  },
  cleric: {
    sub: ['Kleriker-Unterklasse', 'Cleric Subclass'],
    features: [
      [1, SPELLCASTING],
      [1, ['Göttliche Ordnung', 'Divine Order']],
      [2, ['Göttliche Macht fokussieren', 'Channel Divinity']],
      [5, ['Untote versengen', 'Sear Undead']],
      [7, ['Gesegnete Schläge (Wahl)', 'Blessed Strikes (choice)']],
      [10, ['Göttliche Intervention', 'Divine Intervention']],
      [14, ['Verbesserte Gesegnete Schläge', 'Improved Blessed Strikes']],
      [20, ['Mächtige Göttliche Intervention', 'Greater Divine Intervention']],
      ...common([3, 6, 17]),
    ],
  },
  druid: {
    sub: ['Druiden-Unterklasse', 'Druid Subclass'],
    features: [
      [1, SPELLCASTING],
      [1, ['Druidisch', 'Druidic']],
      [1, ['Urtümliche Ordnung', 'Primal Order']],
      [2, ['Tiergestalt', 'Wild Shape']],
      [2, ['Wilder Gefährte', 'Wild Companion']],
      [5, ['Wilde Wiederkehr', 'Wild Resurgence']],
      [7, ['Elementare Wut (Wahl)', 'Elemental Fury (choice)']],
      [15, ['Verbesserte Elementare Wut', 'Improved Elemental Fury']],
      [18, ['In Tiergestalt zaubern', 'Beast Spells']],
      [20, ['Erzdruide', 'Archdruid']],
      ...common([3, 6, 10, 14]),
    ],
  },
  fighter: {
    sub: ['Kämpfer-Unterklasse', 'Fighter Subclass'],
    features: [
      [1, STYLE],
      [1, ['Durchatmen', 'Second Wind']],
      [1, MASTERY],
      [2, ['Tatendrang (1×)', 'Action Surge (one use)']],
      [2, ['Taktisches Verständnis', 'Tactical Mind']],
      [5, EXTRA_ATTACK],
      [5, ['Taktikwechsel', 'Tactical Shift']],
      [9, ['Unbeugsamkeit (1×)', 'Indomitable (one use)']],
      [9, ['Taktischer Meister', 'Tactical Master']],
      [11, ['Zwei zusätzliche Angriffe', 'Two Extra Attacks']],
      [13, ['Unbeugsamkeit (2×)', 'Indomitable (two uses)']],
      [13, ['Angriffsstudien', 'Studied Attacks']],
      [17, ['Tatendrang (2×)', 'Action Surge (two uses)']],
      [17, ['Unbeugsamkeit (3×)', 'Indomitable (three uses)']],
      [20, ['Drei zusätzliche Angriffe', 'Three Extra Attacks']],
      ...common([3, 7, 10, 15, 18], [6, 14]),
    ],
  },
  monk: {
    sub: ['Mönch-Unterklasse', 'Monk Subclass'],
    features: [
      [1, ['Kampfkünste', 'Martial Arts']],
      [1, UNARMORED],
      [2, ['Mönchsfokus', 'Monk’s Focus']],
      [2, ['Ungerüstete Bewegung', 'Unarmored Movement']],
      [2, ['Unglaublicher Stoffwechsel', 'Uncanny Metabolism']],
      [3, ['Angriffe umleiten', 'Deflect Attacks']],
      [4, ['Sturz abfedern', 'Slow Fall']],
      [5, EXTRA_ATTACK],
      [5, ['Betäubender Schlag', 'Stunning Strike']],
      [6, ['Mächtige Schläge', 'Empowered Strikes']],
      [7, EVASION],
      [9, ['Akrobatische Bewegung', 'Acrobatic Movement']],
      [10, ['Erhöhter Fokus', 'Heightened Focus']],
      [10, ['Selbstwiederherstellung', 'Self-Restoration']],
      [13, ['Energie umleiten', 'Deflect Energy']],
      [
        14,
        [
          'Der disziplinierte Überlebende (alle Rettungswürfe geübt)',
          'Disciplined Survivor (proficient in all saves)',
        ],
      ],
      [15, ['Perfekter Fokus', 'Perfect Focus']],
      [18, ['Überlegene Verteidigung', 'Superior Defense']],
      [20, ['Körper und Geist (GE und WE +4, bis 25)', 'Body and Mind (DEX and WIS +4, up to 25)']],
      ...common([3, 6, 11, 17]),
    ],
  },
  paladin: {
    sub: ['Paladin-Unterklasse', 'Paladin Subclass'],
    features: [
      [1, ['Handauflegen', 'Lay On Hands']],
      [1, SPELLCASTING],
      [1, MASTERY],
      [2, STYLE],
      [2, ['Paladin-Niederstrecken', 'Paladin’s Smite']],
      [3, ['Göttliche Macht fokussieren', 'Channel Divinity']],
      [5, EXTRA_ATTACK],
      [5, ['Treues Reittier', 'Faithful Steed']],
      [6, ['Aura des Schutzes', 'Aura of Protection']],
      [9, ['Gegner verdammen', 'Abjure Foes']],
      [10, ['Aura der Tapferkeit', 'Aura of Courage']],
      [11, ['Gleißende Schläge', 'Radiant Strikes']],
      [14, ['Erquickende Berührung', 'Restoring Touch']],
      [18, ['Aura-Ausdehnung', 'Aura Expansion']],
      ...common([3, 7, 15, 20]),
    ],
  },
  ranger: {
    sub: ['Waldläufer-Unterklasse', 'Ranger Subclass'],
    features: [
      [1, SPELLCASTING],
      [1, ['Erzfeind', 'Favored Enemy']],
      [1, MASTERY],
      [
        2,
        [
          'Geschickte Erkundung (Expertise, zwei Sprachen)',
          'Deft Explorer (Expertise, two languages)',
        ],
      ],
      [2, STYLE],
      [5, EXTRA_ATTACK],
      [6, ['Vagabund (+3 m Bewegung)', 'Roving (+10 ft. Speed)']],
      [9, ['Expertise (zwei Fertigkeiten)', 'Expertise (two skills)']],
      [10, ['Unermüdlichkeit', 'Tireless']],
      [13, ['Unermüdlicher Jäger', 'Relentless Hunter']],
      [14, ['Naturschleier', 'Nature’s Veil']],
      [17, ['Präziser Jäger', 'Precise Hunter']],
      [18, ['Wildes Gespür', 'Feral Senses']],
      [20, ['Feindestöter', 'Foe Slayer']],
      ...common([3, 7, 11, 15]),
    ],
  },
  rogue: {
    sub: ['Schurken-Unterklasse', 'Rogue Subclass'],
    features: [
      [1, EXPERTISE],
      [1, ['Diebessprache', 'Thieves’ Cant']],
      [1, MASTERY],
      [2, ['Raffinierte Aktion', 'Cunning Action']],
      [3, ['Zielsicher', 'Steady Aim']],
      [5, ['Raffinierter Schlag', 'Cunning Strike']],
      [5, ['Unglaubliches Ausweichen', 'Uncanny Dodge']],
      [6, ['Expertise (zwei weitere)', 'Expertise (two more)']],
      [7, EVASION],
      [7, ['Verlässliches Talent', 'Reliable Talent']],
      [11, ['Verbesserter Raffinierter Schlag', 'Improved Cunning Strike']],
      [14, ['Hinterhältige Schläge', 'Devious Strikes']],
      [
        15,
        [
          'Entschlüpfender Geist (WE- und CH-Rettungswürfe geübt)',
          'Slippery Mind (WIS and CHA saves)',
        ],
      ],
      [18, ['Schwer zu fassen', 'Elusive']],
      [20, ['Glückstreffer', 'Stroke of Luck']],
      ...Array.from({ length: 10 }, (_, i): FeatureRow => {
        const n = i + 1;
        return [2 * i + 1, [`Hinterhältiger Angriff (${n}W6)`, `Sneak Attack (${n}d6)`]];
      }),
      ...common([3, 9, 13, 17], [10]),
    ],
  },
  sorcerer: {
    sub: ['Zauberer-Unterklasse', 'Sorcerer Subclass'],
    features: [
      [1, SPELLCASTING],
      [1, ['Intuitive Zauberei', 'Innate Sorcery']],
      [2, ['Quelle der Magie', 'Font of Magic']],
      [2, ['Metamagie', 'Metamagic']],
      [5, ['Zaubereiauffrischung', 'Sorcerous Restoration']],
      [7, ['Zauberei-Inkarnat', 'Sorcery Incarnate']],
      [10, ['Metamagie (zwei weitere)', 'Metamagic (two more)']],
      [17, ['Metamagie (zwei weitere)', 'Metamagic (two more)']],
      [20, ['Arkane Vergöttlichung', 'Arcane Apotheosis']],
      ...common([3, 6, 14, 18]),
    ],
  },
  warlock: {
    sub: ['Hexenmeister-Unterklasse', 'Warlock Subclass'],
    features: [
      [1, ['Schauerliche Anrufungen', 'Eldritch Invocations']],
      [1, ['Paktmagie', 'Pact Magic']],
      [2, ['Magische Raffinesse', 'Magical Cunning']],
      ...(
        [
          [2, 3],
          [5, 5],
          [7, 6],
          [9, 7],
          [12, 8],
          [15, 9],
          [18, 10],
        ] as const
      ).map(([l, n]): FeatureRow => [
        l,
        [`Schauerliche Anrufungen (insgesamt ${n})`, `Eldritch Invocations (${n} in total)`],
      ]),
      [9, ['Schutzherrn kontaktieren', 'Contact Patron']],
      [11, ['Mystisches Arkanum (6. Grad)', 'Mystic Arcanum (level 6)']],
      [13, ['Mystisches Arkanum (7. Grad)', 'Mystic Arcanum (level 7)']],
      [15, ['Mystisches Arkanum (8. Grad)', 'Mystic Arcanum (level 8)']],
      [17, ['Mystisches Arkanum (9. Grad)', 'Mystic Arcanum (level 9)']],
      [20, ['Mystischer Meister', 'Eldritch Master']],
      ...common([3, 6, 10, 14]),
    ],
  },
  wizard: {
    sub: ['Magier-Unterklasse', 'Wizard Subclass'],
    features: [
      [1, SPELLCASTING],
      [1, ['Ritual-Adept', 'Ritual Adept']],
      [1, ['Arkane Erholung', 'Arcane Recovery']],
      [2, ['Gelehrter (Expertise in einer Fertigkeit)', 'Scholar (Expertise in one skill)']],
      [5, ['Zauber auswendig lernen', 'Memorize Spell']],
      [18, ['Zaubermeisterschaft', 'Spell Mastery']],
      [20, ['Lieblingszauber', 'Signature Spells']],
      ...common([3, 6, 10, 14]),
    ],
  },
};

const SUBCLASSES_2024: Readonly<Record<DndClassKey, Subclass>> = {
  barbarian: {
    name: SUBCLASSES.barbarian.name,
    match: SUBCLASSES.barbarian.match,
    features: [
      [3, ['Raserei', 'Frenzy']],
      [6, ['Geistloser Kampfrausch', 'Mindless Rage']],
      [10, ['Vergeltung', 'Retaliation']],
      [14, ['Einschüchternde Präsenz', 'Intimidating Presence']],
    ],
  },
  bard: {
    name: ['Schule des Wissens', 'College of Lore'],
    match: /^(schule des )?wissens$|^(college of )?lore$/i,
    features: [
      [3, ['Zusätzliches Wissen (drei Fertigkeiten)', 'Bonus Proficiencies (three skills)']],
      [3, ['Schneidende Worte', 'Cutting Words']],
      [6, ['Magische Entdeckungen (zwei Zauber)', 'Magical Discoveries (two spells)']],
      [14, ['Grenzenlose Begabung', 'Peerless Skill']],
    ],
  },
  cleric: {
    name: SUBCLASSES.cleric.name,
    match: SUBCLASSES.cleric.match,
    features: [
      [3, ['Jünger des Lebens', 'Disciple of Life']],
      [3, ['Domänenzauber des Lebens', 'Life Domain Spells']],
      [3, ['Leben erhalten', 'Preserve Life']],
      [6, ['Gesegneter Heiler', 'Blessed Healer']],
      [17, ['Höchste Heilung', 'Supreme Healing']],
    ],
  },
  druid: {
    name: SUBCLASSES.druid.name,
    match: SUBCLASSES.druid.match,
    features: [
      [3, ['Zirkelzauber des Landes', 'Circle of the Land Spells']],
      [3, ['Beistand des Landes', 'Land’s Aid']],
      [6, ['Natürliche Erholung', 'Natural Recovery']],
      [10, ['Schutz der Natur', 'Nature’s Ward']],
      [14, ['Heiligtum der Natur', 'Nature’s Sanctuary']],
    ],
  },
  fighter: {
    name: SUBCLASSES.fighter.name,
    match: SUBCLASSES.fighter.match,
    features: [
      [3, ['Verbesserter kritischer Treffer (19–20)', 'Improved Critical (19–20)']],
      [3, ['Bemerkenswerter Athlet', 'Remarkable Athlete']],
      [7, ['Weiterer Kampfstil', 'Additional Fighting Style']],
      [10, ['Heldenhafter Krieger', 'Heroic Warrior']],
      [15, ['Überlegener kritischer Treffer (18–20)', 'Superior Critical (18–20)']],
      [18, ['Der Überlebende', 'Survivor']],
    ],
  },
  monk: {
    name: ['Krieger der Offenen Hand', 'Warrior of the Open Hand'],
    match: /^(krieger der )?offenen hand$|^(warrior of the )?open hand$/i,
    features: [
      [3, ['Technik der Offenen Hand', 'Open Hand Technique']],
      [6, ['Unversehrtheit des Körpers', 'Wholeness of Body']],
      [11, ['Flinker Schritt', 'Fleet Step']],
      [17, ['Vibrierende Handfläche', 'Quivering Palm']],
    ],
  },
  paladin: {
    name: ['Schwur der Hingabe', 'Oath of Devotion'],
    match: /^(schwur der )?hingabe$|^(oath of )?devotion$/i,
    features: [
      [3, ['Schwurzauber der Hingabe', 'Oath of Devotion Spells']],
      [3, ['Heilige Waffe', 'Sacred Weapon']],
      [7, ['Aura der Hingabe', 'Aura of Devotion']],
      [15, ['Schützendes Niederstrecken', 'Smite of Protection']],
      [20, ['Heiliger Nimbus', 'Holy Nimbus']],
    ],
  },
  ranger: {
    name: SUBCLASSES.ranger.name,
    match: SUBCLASSES.ranger.match,
    features: [
      [3, ['Jägerkunde', 'Hunter’s Lore']],
      [3, ['Beute des Jägers (Wahl)', 'Hunter’s Prey (choice)']],
      [7, ['Defensive Taktiken (Wahl)', 'Defensive Tactics (choice)']],
      [11, ['Beute des überlegenen Jägers', 'Superior Hunter’s Prey']],
      [15, ['Verteidigung des überlegenen Jägers', 'Superior Hunter’s Defense']],
    ],
  },
  rogue: {
    name: SUBCLASSES.rogue.name,
    match: SUBCLASSES.rogue.match,
    features: [
      [3, ['Flinke Finger', 'Fast Hands']],
      [3, ['Kletteraffe', 'Second-Story Work']],
      [9, ['Außerordentliches Schleichen', 'Supreme Sneak']],
      [13, ['Magischen Gegenstand verwenden', 'Use Magic Device']],
      [17, ['Reflexe eines Diebes', 'Thief’s Reflexes']],
    ],
  },
  sorcerer: {
    name: ['Drakonische Zauberei', 'Draconic Sorcery'],
    match: /^drakonische zauberei$|^draconic sorcery$/i,
    features: [
      [3, ['Drakonische Widerstandskraft', 'Draconic Resilience']],
      [3, ['Drakonische Zauber', 'Draconic Spells']],
      [6, ['Elementare Affinität (Wahl)', 'Elemental Affinity (choice)']],
      [14, ['Drachenflügel', 'Dragon Wings']],
      [18, ['Drachengefährte', 'Dragon Companion']],
    ],
  },
  warlock: {
    name: ['Unhold-Schutzherr', 'Fiend Patron'],
    match: /^unhold(-schutzherr)?$|^fiend( patron)?$/i,
    features: [
      [3, ['Segen des Dunklen Meisters', 'Dark One’s Blessing']],
      [3, ['Unhold-Zauber', 'Fiend Spells']],
      [6, ['Schicksal des Dunklen Meisters', 'Dark One’s Own Luck']],
      [10, ['Widerstandskraft des Unholds (Wahl)', 'Fiendish Resilience (choice)']],
      [14, ['Schlund des Wahnsinns', 'Hurl Through Hell']],
    ],
  },
  wizard: {
    name: ['Hervorrufer', 'Evoker'],
    match: /^hervorrufer(in)?$|^evoker$/i,
    features: [
      [3, ['Gelehrter der Hervorrufungsmagie (zwei Zauber)', 'Evocation Savant (two spells)']],
      [3, ['Kraftvoller Zaubertrick', 'Potent Cantrip']],
      [6, ['Zauber formen', 'Sculpt Spells']],
      [10, ['Mächtige Hervorrufung', 'Empowered Evocation']],
      [14, ['Überladen', 'Overchannel']],
    ],
  },
};

const CLASS_ROWS: Readonly<Record<Edition, Readonly<Record<DndClassKey, ClassRows>>>> = {
  '2014': DND_CLASSES,
  '2024': CLASSES_2024,
};
const SUBCLASS_ROWS: Readonly<Record<Edition, Readonly<Record<DndClassKey, Subclass>>>> = {
  '2014': SUBCLASSES,
  '2024': SUBCLASSES_2024,
};

/** Merkmalstabelle und Name der Unterklassen-Wahl im Regelstand. */
export const classRows = (edition: Edition, key: DndClassKey): ClassRows =>
  CLASS_ROWS[edition][key];
/** Unterklasse des SRD im Regelstand. */
export const subclassData = (edition: Edition, key: DndClassKey): Subclass =>
  SUBCLASS_ROWS[edition][key];
/** Ist das die SRD-Unterklasse, gleich in welcher Fassung? */
export const isSrdSubclass = (key: DndClassKey, name: string): boolean =>
  Object.values(SUBCLASS_ROWS).some((rows) => rows[key].match.test(name));
