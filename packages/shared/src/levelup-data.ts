/**
 * Klassendaten D&D 5e nach SRD 5.1 (CC-BY-4.0): Trefferwürfel, Zauberart und Grundmerkmale je
 * Stufe. Merkmale der Unterklasse stehen nur als Platzhalter („Merkmal: Heiliger Eid“), weil das
 * SRD je Klasse nur eine Unterklasse enthält.
 */

export const DND_CLASS_KEYS = [
  'barbarian',
  'bard',
  'cleric',
  'druid',
  'fighter',
  'monk',
  'paladin',
  'ranger',
  'rogue',
  'sorcerer',
  'warlock',
  'wizard',
] as const;
export type DndClassKey = (typeof DND_CLASS_KEYS)[number];

/** full = Vollzauberer, half = Halbzauberer (ab Stufe 2), pact = Paktmagie (Hexenmeister). */
export type CasterKind = 'none' | 'full' | 'half' | 'pact';

/** [de, en] */
export type Name = readonly [string, string];
/** Stufe, Merkmal; `sub` = Merkmal der Unterklasse. */
export type FeatureRow = readonly [number, Name | 'sub' | 'asi' | 'boon'];

export interface DndClass {
  name: Name;
  die: 4 | 6 | 8 | 10 | 12;
  caster: CasterKind;
  /** Name der Unterklassen-Wahl (Pfad, Kolleg, Domäne …). */
  sub: Name;
  /** Erkennung im Feld „Klasse & Stufe“ (Wortanfang, klein). */
  match: RegExp;
  features: readonly FeatureRow[];
}

const ASI_STD = [4, 8, 12, 16, 19].map((l): FeatureRow => [l, 'asi']);
const asi = (...extra: number[]): FeatureRow[] => [
  ...ASI_STD,
  ...extra.map((l): FeatureRow => [l, 'asi']),
];
const sub = (...levels: number[]): FeatureRow[] => levels.map((l): FeatureRow => [l, 'sub']);

const EXTRA_ATTACK: Name = ['Zusätzlicher Angriff', 'Extra Attack'];
const FIGHTING_STYLE: Name = ['Kampfstil', 'Fighting Style'];
const SPELLCASTING: Name = ['Zauberwirken', 'Spellcasting'];
const UNARMORED: Name = ['Ungerüstete Verteidigung', 'Unarmored Defense'];
const EVASION: Name = ['Entrinnen', 'Evasion'];
const EXPERTISE: Name = ['Expertise', 'Expertise'];
const TIMELESS: Name = ['Zeitloser Körper', 'Timeless Body'];

export const DND_CLASSES: Readonly<Record<DndClassKey, DndClass>> = {
  barbarian: {
    name: ['Barbar', 'Barbarian'],
    die: 12,
    caster: 'none',
    sub: ['Pfad des Urzorns', 'Primal Path'],
    match: /^barbar/,
    features: [
      [1, ['Kampfrausch', 'Rage']],
      [1, UNARMORED],
      [2, ['Tollkühner Angriff', 'Reckless Attack']],
      [2, ['Gefahrensinn', 'Danger Sense']],
      [5, EXTRA_ATTACK],
      [5, ['Schnelle Bewegung', 'Fast Movement']],
      [7, ['Wilder Instinkt', 'Feral Instinct']],
      [9, ['Brutaler kritischer Treffer (1 Würfel)', 'Brutal Critical (1 die)']],
      [11, ['Unerbittlicher Kampfrausch', 'Relentless Rage']],
      [13, ['Brutaler kritischer Treffer (2 Würfel)', 'Brutal Critical (2 dice)']],
      [15, ['Anhaltender Kampfrausch', 'Persistent Rage']],
      [17, ['Brutaler kritischer Treffer (3 Würfel)', 'Brutal Critical (3 dice)']],
      [18, ['Unbezwingbare Stärke', 'Indomitable Might']],
      [20, ['Urtümlicher Champion', 'Primal Champion']],
      ...sub(3, 6, 10, 14),
      ...asi(),
    ],
  },
  bard: {
    name: ['Barde', 'Bard'],
    die: 8,
    caster: 'full',
    sub: ['Bardenkolleg', 'Bard College'],
    match: /^(bard(?!ar)|bardin)/,
    features: [
      [1, SPELLCASTING],
      [1, ['Bardische Inspiration (W6)', 'Bardic Inspiration (d6)']],
      [2, ['Alleskönner', 'Jack of All Trades']],
      [2, ['Lied der Erholung (W6)', 'Song of Rest (d6)']],
      [3, EXPERTISE],
      [5, ['Bardische Inspiration (W8)', 'Bardic Inspiration (d8)']],
      [5, ['Quelle der Inspiration', 'Font of Inspiration']],
      [6, ['Gegenzauber-Lied', 'Countercharm']],
      [9, ['Lied der Erholung (W8)', 'Song of Rest (d8)']],
      [10, ['Bardische Inspiration (W10)', 'Bardic Inspiration (d10)']],
      [10, EXPERTISE],
      [10, ['Magische Geheimnisse', 'Magical Secrets']],
      [13, ['Lied der Erholung (W10)', 'Song of Rest (d10)']],
      [14, ['Magische Geheimnisse', 'Magical Secrets']],
      [15, ['Bardische Inspiration (W12)', 'Bardic Inspiration (d12)']],
      [17, ['Lied der Erholung (W12)', 'Song of Rest (d12)']],
      [18, ['Magische Geheimnisse', 'Magical Secrets']],
      [20, ['Überlegene Inspiration', 'Superior Inspiration']],
      ...sub(3, 6, 14),
      ...asi(),
    ],
  },
  cleric: {
    name: ['Kleriker', 'Cleric'],
    die: 8,
    caster: 'full',
    sub: ['Göttliche Domäne', 'Divine Domain'],
    match: /^(kleriker|cleric)/,
    features: [
      [1, SPELLCASTING],
      [2, ['Göttliche Macht fokussieren (1/Rast)', 'Channel Divinity (1/rest)']],
      [5, ['Untote zerstören (HG 1/2)', 'Destroy Undead (CR 1/2)']],
      [6, ['Göttliche Macht fokussieren (2/Rast)', 'Channel Divinity (2/rest)']],
      [8, ['Untote zerstören (HG 1)', 'Destroy Undead (CR 1)']],
      [10, ['Göttliches Eingreifen', 'Divine Intervention']],
      [11, ['Untote zerstören (HG 2)', 'Destroy Undead (CR 2)']],
      [14, ['Untote zerstören (HG 3)', 'Destroy Undead (CR 3)']],
      [17, ['Untote zerstören (HG 4)', 'Destroy Undead (CR 4)']],
      [18, ['Göttliche Macht fokussieren (3/Rast)', 'Channel Divinity (3/rest)']],
      [20, ['Verbessertes göttliches Eingreifen', 'Divine Intervention Improvement']],
      ...sub(1, 2, 6, 8, 17),
      ...asi(),
    ],
  },
  druid: {
    name: ['Druide', 'Druid'],
    die: 8,
    caster: 'full',
    sub: ['Druidenzirkel', 'Druid Circle'],
    match: /^druid/,
    features: [
      [1, ['Druidisch', 'Druidic']],
      [1, SPELLCASTING],
      [2, ['Tiergestalt', 'Wild Shape']],
      [4, ['Verbesserte Tiergestalt', 'Wild Shape Improvement']],
      [8, ['Verbesserte Tiergestalt', 'Wild Shape Improvement']],
      [18, TIMELESS],
      [18, ['Tierzauber', 'Beast Spells']],
      [20, ['Erzdruide', 'Archdruid']],
      ...sub(2, 6, 10, 14),
      ...asi(),
    ],
  },
  fighter: {
    name: ['Kämpfer', 'Fighter'],
    die: 10,
    caster: 'none',
    sub: ['Kriegerarchetyp', 'Martial Archetype'],
    match: /^(kämpfer|kaempfer|fighter)/,
    features: [
      [1, FIGHTING_STYLE],
      [1, ['Durchatmen', 'Second Wind']],
      [2, ['Tatendrang (1×)', 'Action Surge (one use)']],
      [5, EXTRA_ATTACK],
      [9, ['Unbeugsam (1×)', 'Indomitable (one use)']],
      [11, ['Zusätzlicher Angriff (2)', 'Extra Attack (2)']],
      [13, ['Unbeugsam (2×)', 'Indomitable (two uses)']],
      [17, ['Tatendrang (2×)', 'Action Surge (two uses)']],
      [17, ['Unbeugsam (3×)', 'Indomitable (three uses)']],
      [20, ['Zusätzlicher Angriff (3)', 'Extra Attack (3)']],
      ...sub(3, 7, 10, 15, 18),
      ...asi(6, 14),
    ],
  },
  monk: {
    name: ['Mönch', 'Monk'],
    die: 8,
    caster: 'none',
    sub: ['Klösterliche Tradition', 'Monastic Tradition'],
    match: /^(mönch|moench|monk|nonne)/,
    features: [
      [1, UNARMORED],
      [1, ['Kampfkunst', 'Martial Arts']],
      [2, ['Ki', 'Ki']],
      [2, ['Ungerüstete Bewegung', 'Unarmored Movement']],
      [3, ['Geschosse abwehren', 'Deflect Missiles']],
      [4, ['Langsamer Fall', 'Slow Fall']],
      [5, EXTRA_ATTACK],
      [5, ['Betäubender Schlag', 'Stunning Strike']],
      [6, ['Ki-verstärkte Schläge', 'Ki-Empowered Strikes']],
      [7, EVASION],
      [7, ['Innere Ruhe', 'Stillness of Mind']],
      [9, ['Verbesserte ungerüstete Bewegung', 'Unarmored Movement Improvement']],
      [10, ['Reinheit des Körpers', 'Purity of Body']],
      [13, ['Sprache von Sonne und Mond', 'Tongue of the Sun and Moon']],
      [14, ['Diamantseele', 'Diamond Soul']],
      [15, TIMELESS],
      [18, ['Leerer Körper', 'Empty Body']],
      [20, ['Vollkommenes Selbst', 'Perfect Self']],
      ...sub(3, 6, 11, 17),
      ...asi(),
    ],
  },
  paladin: {
    name: ['Paladin', 'Paladin'],
    die: 10,
    caster: 'half',
    sub: ['Heiliger Eid', 'Sacred Oath'],
    match: /^paladin/,
    features: [
      [1, ['Göttliches Gespür', 'Divine Sense']],
      [1, ['Handauflegen', 'Lay on Hands']],
      [2, FIGHTING_STYLE],
      [2, SPELLCASTING],
      [2, ['Göttliches Niederstrecken', 'Divine Smite']],
      [3, ['Göttliche Gesundheit', 'Divine Health']],
      [5, EXTRA_ATTACK],
      [6, ['Aura des Schutzes', 'Aura of Protection']],
      [10, ['Aura des Mutes', 'Aura of Courage']],
      [11, ['Verbessertes göttliches Niederstrecken', 'Improved Divine Smite']],
      [14, ['Reinigende Berührung', 'Cleansing Touch']],
      [18, ['Verbesserte Auren', 'Aura Improvements']],
      ...sub(3, 7, 15, 20),
      ...asi(),
    ],
  },
  ranger: {
    name: ['Waldläufer', 'Ranger'],
    die: 10,
    caster: 'half',
    sub: ['Waldläuferarchetyp', 'Ranger Archetype'],
    match: /^(waldläufer|waldlaeufer|ranger)/,
    features: [
      [1, ['Bevorzugter Feind', 'Favored Enemy']],
      [1, ['Natürlicher Entdecker', 'Natural Explorer']],
      [2, FIGHTING_STYLE],
      [2, SPELLCASTING],
      [3, ['Urtümliches Bewusstsein', 'Primeval Awareness']],
      [5, EXTRA_ATTACK],
      [6, ['Bevorzugter Feind (verbessert)', 'Favored Enemy Improvement']],
      [6, ['Natürlicher Entdecker (verbessert)', 'Natural Explorer Improvement']],
      [8, ['Geländeläufer', "Land's Stride"]],
      [10, ['Natürlicher Entdecker (verbessert)', 'Natural Explorer Improvement']],
      [10, ['Versteckt vor aller Augen', 'Hide in Plain Sight']],
      [14, ['Bevorzugter Feind (verbessert)', 'Favored Enemy Improvement']],
      [14, ['Verschwinden', 'Vanish']],
      [18, ['Wilde Sinne', 'Feral Senses']],
      [20, ['Feindvernichter', 'Foe Slayer']],
      ...sub(3, 7, 11, 15),
      ...asi(),
    ],
  },
  rogue: {
    name: ['Schurke', 'Rogue'],
    die: 8,
    caster: 'none',
    sub: ['Schurkenarchetyp', 'Roguish Archetype'],
    match: /^(schurk|rogue)/,
    features: [
      [1, EXPERTISE],
      [1, ['Diebessprache', "Thieves' Cant"]],
      [2, ['Raffinierte Aktion', 'Cunning Action']],
      [5, ['Unglaubliches Ausweichen', 'Uncanny Dodge']],
      [6, EXPERTISE],
      [7, EVASION],
      [11, ['Verlässliches Talent', 'Reliable Talent']],
      [14, ['Blindgespür', 'Blindsense']],
      [15, ['Schlüpfriger Verstand', 'Slippery Mind']],
      [18, ['Schwer zu fassen', 'Elusive']],
      [20, ['Glückstreffer', 'Stroke of Luck']],
      // Hinterhältiger Angriff wächst jede ungerade Stufe um 1W6.
      ...Array.from({ length: 10 }, (_, i): FeatureRow => {
        const n = i + 1;
        return [2 * i + 1, [`Hinterhältiger Angriff (${n}W6)`, `Sneak Attack (${n}d6)`]];
      }),
      ...sub(3, 9, 13, 17),
      ...asi(10),
    ],
  },
  sorcerer: {
    name: ['Zauberer', 'Sorcerer'],
    die: 6,
    caster: 'full',
    sub: ['Zauberursprung', 'Sorcerous Origin'],
    match: /^(zauberer|zauberin|sorcer)/,
    features: [
      [1, SPELLCASTING],
      [2, ['Quelle der Magie', 'Font of Magic']],
      [3, ['Metamagie', 'Metamagic']],
      [10, ['Metamagie', 'Metamagic']],
      [17, ['Metamagie', 'Metamagic']],
      [20, ['Zauberische Wiederherstellung', 'Sorcerous Restoration']],
      ...sub(1, 6, 14, 18),
      ...asi(),
    ],
  },
  warlock: {
    name: ['Hexenmeister', 'Warlock'],
    die: 8,
    caster: 'pact',
    sub: ['Außerweltlicher Schutzpatron', 'Otherworldly Patron'],
    match: /^(hexenmeister|warlock)/,
    features: [
      [1, ['Paktmagie', 'Pact Magic']],
      [2, ['Schauerliche Anrufungen', 'Eldritch Invocations']],
      [3, ['Paktgabe', 'Pact Boon']],
      [11, ['Mystisches Arkanum (6. Grad)', 'Mystic Arcanum (6th level)']],
      [13, ['Mystisches Arkanum (7. Grad)', 'Mystic Arcanum (7th level)']],
      [15, ['Mystisches Arkanum (8. Grad)', 'Mystic Arcanum (8th level)']],
      [17, ['Mystisches Arkanum (9. Grad)', 'Mystic Arcanum (9th level)']],
      [20, ['Schauerlicher Meister', 'Eldritch Master']],
      ...sub(1, 6, 10, 14),
      ...asi(),
    ],
  },
  wizard: {
    name: ['Magier', 'Wizard'],
    die: 6,
    caster: 'full',
    sub: ['Arkane Tradition', 'Arcane Tradition'],
    match: /^(magier|wizard)/,
    features: [
      [1, SPELLCASTING],
      [1, ['Arkane Erholung', 'Arcane Recovery']],
      [18, ['Zaubermeisterschaft', 'Spell Mastery']],
      [20, ['Charakteristische Zauber', 'Signature Spells']],
      ...sub(2, 6, 10, 14),
      ...asi(),
    ],
  },
};

export const ASI_NAME: Name = ['Attributswerterhöhung', 'Ability Score Improvement'];
/** Stufe 19 im Regelstand 2024. */
export const BOON_NAME: Name = ['Epische Gabe', 'Epic Boon'];

/** Zauberplätze je Zauberstufe (SRD-Tabelle Vollzauberer bzw. Mehrfachklassen), Grad 1–9. */
export const SLOT_TABLE: readonly (readonly number[])[] = [
  [],
  [2],
  [3],
  [4, 2],
  [4, 3],
  [4, 3, 2],
  [4, 3, 3],
  [4, 3, 3, 1],
  [4, 3, 3, 2],
  [4, 3, 3, 3, 1],
  [4, 3, 3, 3, 2],
  [4, 3, 3, 3, 2, 1],
  [4, 3, 3, 3, 2, 1],
  [4, 3, 3, 3, 2, 1, 1],
  [4, 3, 3, 3, 2, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1, 1],
  [4, 3, 3, 3, 3, 1, 1, 1, 1],
  [4, 3, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 3, 2, 2, 1, 1],
];

/** Paktmagie je Hexenmeisterstufe: [Anzahl, Grad]. */
export function pactSlots(level: number): readonly [number, number] | null {
  if (level < 1) return null;
  const count = level === 1 ? 1 : level < 11 ? 2 : level < 17 ? 3 : 4;
  return [count, Math.min(5, Math.ceil(level / 2))];
}
