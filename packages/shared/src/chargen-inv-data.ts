import type { Name } from './levelup-data';

/**
 * Daten für die geführte Erstellung in Call of Cthulhu und Delta Green. Berufe, Fertigkeitslisten,
 * Pakete und Ausrüstung sind selbst zusammengestellt (inoffiziell, kompatibel); übernommen ist nur
 * allgemeine Spielmechanik (Würfel, Grundwerte, Rechenregeln).
 */

export interface InvSkill {
  name: Name;
  /** Grundwert in Prozent; `dex2` = halbe GE, `edu` = Bildung. */
  base: number | 'dex2' | 'edu';
  /** Eigenes Bogenfeld (Schlüssel gleich); sonst Zeile in „Weitere Fertigkeiten“. */
  field?: true;
}

const field = <B extends InvSkill['base']>(
  de: string,
  en: string,
  base: B,
): InvSkill & { base: B } => ({
  name: [de, en],
  base,
  field: true,
});
const other = <B extends InvSkill['base']>(
  de: string,
  en: string,
  base: B,
): InvSkill & { base: B } => ({
  name: [de, en],
  base,
});

/** Ausrüstung: `melee` = Schadensbonus kommt zum Wurf dazu. */
export interface InvGear {
  name: Name;
  note?: Name;
  roll?: string;
  melee?: true;
}

const thing = (de: string, en: string): InvGear => ({ name: [de, en] });

const REVOLVER: InvGear = {
  name: ['Revolver (.38)', 'Revolver (.38)'],
  note: ['Faustfeuerwaffe · 15 m · 6 Schuss', 'Handgun · 15 yd · 6 shots'],
  roll: '1d10',
};
const POCKET_KNIFE: InvGear = {
  name: ['Klappmesser', 'Pocket knife'],
  note: ['Nahkampf', 'Melee'],
  roll: '1d4',
  melee: true,
};
const CLUB: InvGear = {
  name: ['Schlagstock', 'Truncheon'],
  note: ['Nahkampf', 'Melee'],
  roll: '1d6',
  melee: true,
};
const PISTOL: InvGear = {
  name: ['Pistole (9 mm)', 'Pistol (9 mm)'],
  note: ['Schusswaffe · 15 m · 15 Schuss', 'Firearm · 15 m · 15 rounds'],
  roll: '1d10',
};
const COMBAT_KNIFE: InvGear = {
  name: ['Kampfmesser', 'Combat knife'],
  note: ['Nahkampfwaffe', 'Melee weapon'],
  roll: '1d6',
  melee: true,
};
const VEST: InvGear = {
  name: ['Schutzweste', 'Body armor'],
  note: ['Panzerung 3', 'Armor 3'],
};

// ---------------------------------------------------------------------------------------------
// Call of Cthulhu

/** Reihenfolge des Wurfs: fünfmal 3W6, dann dreimal 2W6+6 (GR, IN, BI), alles × 5. */
export const COC_STAT_KEYS = ['str', 'con', 'dex', 'app', 'pow', 'siz', 'int', 'edu'] as const;
export type CocStat = (typeof COC_STAT_KEYS)[number];

export const COC_SKILLS = {
  spot: field('Verborgenes erkennen', 'Spot hidden', 25),
  listen: field('Horchen', 'Listen', 20),
  library: field('Bibliotheksnutzung', 'Library use', 20),
  psychology: field('Psychologie', 'Psychology', 10),
  persuade: field('Überreden', 'Persuade', 10),
  stealth: field('Verbergen', 'Stealth', 20),
  firstAid: field('Erste Hilfe', 'First aid', 30),
  occult: field('Okkultismus', 'Occult', 5),
  dodge: field('Ausweichen', 'Dodge', 'dex2'),
  brawl: field('Nahkampf (Handgemenge)', 'Fighting (brawl)', 25),
  handgun: field('Schusswaffen (Faustfeuerwaffe)', 'Firearms (handgun)', 20),
  credit: other('Finanzkraft', 'Credit rating', 0),
  ownLanguage: other('Muttersprache', 'Own language', 'edu'),
  accounting: other('Buchführung', 'Accounting', 5),
  anthropology: other('Völkerkunde', 'Anthropology', 1),
  appraise: other('Werte schätzen', 'Appraise', 5),
  archaeology: other('Archäologie', 'Archaeology', 1),
  art: other('Kunst und Handwerk', 'Art and craft', 5),
  charm: other('Charme', 'Charm', 15),
  climb: other('Klettern', 'Climb', 20),
  disguise: other('Verkleiden', 'Disguise', 5),
  drive: other('Autofahren', 'Drive auto', 20),
  electrics: other('Elektrik', 'Electrical repair', 10),
  fastTalk: other('Beschwatzen', 'Fast talk', 5),
  history: other('Geschichte', 'History', 5),
  intimidate: other('Einschüchtern', 'Intimidate', 15),
  jump: other('Springen', 'Jump', 20),
  language: other('Fremdsprache', 'Other language', 1),
  law: other('Rechtskunde', 'Law', 5),
  locksmith: other('Schlösser öffnen', 'Locksmith', 1),
  mechanics: other('Mechanik', 'Mechanical repair', 10),
  medicine: other('Medizin', 'Medicine', 1),
  nature: other('Naturkunde', 'Natural world', 10),
  navigate: other('Orientierung', 'Navigate', 10),
  rifle: other('Schusswaffen (Gewehr)', 'Firearms (rifle)', 25),
  science: other('Naturwissenschaft', 'Science', 1),
  sleight: other('Fingerfertigkeit', 'Sleight of hand', 10),
  swim: other('Schwimmen', 'Swim', 20),
  throw: other('Werfen', 'Throw', 20),
  track: other('Spurensuche', 'Track', 10),
} as const satisfies Record<string, InvSkill>;
export type CocSkill = keyof typeof COC_SKILLS;
export const COC_SKILL_KEYS = Object.keys(COC_SKILLS) as [CocSkill, ...CocSkill[]];

export interface CocOccupation {
  name: Name;
  info: Name;
  skills: readonly CocSkill[];
  /** Weitere Berufsfertigkeiten nach Wahl. */
  free: number;
  /** Berufspunkte: BI × 4, oder BI × 2 + bester dieser Werte × 2. */
  best?: readonly CocStat[];
  /** Spanne der Finanzkraft (aus Berufspunkten bezahlt). */
  credit: readonly [number, number];
  gear: readonly InvGear[];
}

export const COC_OCCUPATION_KEYS = [
  'antiquarian',
  'doctor',
  'detective',
  'journalist',
  'police',
  'scholar',
  'artist',
  'mechanic',
  'sailor',
  'veteran',
  'crook',
  'custom',
] as const;
export type CocOccupationKey = (typeof COC_OCCUPATION_KEYS)[number];

export const COC_OCCUPATIONS: Readonly<Record<CocOccupationKey, CocOccupation>> = {
  antiquarian: {
    name: ['Antiquar', 'Antiquarian'],
    info: [
      'Kennt alte Dinge und ihre dunklen Vorbesitzer.',
      'Knows old things and their darker owners.',
    ],
    skills: ['appraise', 'history', 'library', 'language', 'spot', 'art'],
    free: 2,
    credit: [25, 60],
    gear: [thing('Lupe', 'Magnifying glass'), thing('Notizbuch', 'Notebook')],
  },
  doctor: {
    name: ['Arzt', 'Doctor'],
    info: [
      'Flickt andere zusammen und stellt die richtigen Fragen.',
      'Patches people up and asks the right questions.',
    ],
    skills: ['firstAid', 'medicine', 'science', 'psychology', 'language', 'persuade'],
    free: 2,
    credit: [30, 75],
    gear: [thing('Arzttasche', 'Medical bag'), thing('Taschenuhr', 'Pocket watch')],
  },
  detective: {
    name: ['Privatdetektiv', 'Private investigator'],
    info: [
      'Beschattet, fragt herum und nimmt Fälle an, die sonst keiner will.',
      'Shadows people, asks around and takes the cases nobody wants.',
    ],
    skills: ['spot', 'psychology', 'law', 'library', 'stealth', 'handgun'],
    free: 2,
    best: ['dex', 'str'],
    credit: [10, 35],
    gear: [REVOLVER, thing('Kamera', 'Camera')],
  },
  journalist: {
    name: ['Journalist', 'Journalist'],
    info: ['Folgt der Geschichte, egal wohin.', 'Follows the story wherever it leads.'],
    skills: ['library', 'fastTalk', 'psychology', 'ownLanguage', 'history', 'listen'],
    free: 2,
    credit: [10, 35],
    gear: [thing('Notizblock', 'Notepad'), thing('Presseausweis', 'Press card')],
  },
  police: {
    name: ['Polizist', 'Police officer'],
    info: ['Kennt die Straße und das Gesetz.', 'Knows the street and the law.'],
    skills: ['law', 'intimidate', 'spot', 'brawl', 'handgun', 'drive'],
    free: 2,
    best: ['str', 'dex'],
    credit: [10, 35],
    gear: [REVOLVER, CLUB, thing('Handschellen', 'Handcuffs')],
  },
  scholar: {
    name: ['Gelehrter', 'Scholar'],
    info: [
      'Universität, Archiv und zu viele Bücher.',
      'University, archives and far too many books.',
    ],
    skills: ['library', 'ownLanguage', 'language', 'history', 'science', 'psychology'],
    free: 2,
    credit: [20, 65],
    gear: [thing('Füllfederhalter', 'Fountain pen'), thing('Fachbücher', 'Reference books')],
  },
  artist: {
    name: ['Künstler', 'Artist'],
    info: ['Sieht, was andere übersehen.', 'Sees what others miss.'],
    skills: ['art', 'charm', 'psychology', 'spot', 'history', 'listen'],
    free: 2,
    best: ['app', 'pow', 'dex'],
    credit: [5, 50],
    gear: [thing('Skizzenbuch', 'Sketchbook'), thing('Kohlestifte', 'Charcoal sticks')],
  },
  mechanic: {
    name: ['Mechaniker', 'Mechanic'],
    info: ['Bringt alles zum Laufen, meistens.', 'Gets anything running, mostly.'],
    skills: ['mechanics', 'electrics', 'drive', 'locksmith', 'climb', 'art'],
    free: 2,
    best: ['dex', 'str'],
    credit: [8, 35],
    gear: [
      {
        name: ['Schraubenschlüssel', 'Wrench'],
        note: ['Nahkampf', 'Melee'],
        roll: '1d6',
        melee: true,
      },
      thing('Werkzeugtasche', 'Tool bag'),
    ],
  },
  sailor: {
    name: ['Seemann', 'Sailor'],
    info: [
      'Hat auf See Dinge gesehen, über die niemand spricht.',
      'Has seen things at sea nobody talks about.',
    ],
    skills: ['navigate', 'swim', 'climb', 'brawl', 'nature', 'mechanics'],
    free: 2,
    best: ['str', 'dex'],
    credit: [5, 30],
    gear: [POCKET_KNIFE, thing('Seil (15 m)', 'Rope (15 yd)')],
  },
  veteran: {
    name: ['Kriegsveteran', 'War veteran'],
    info: [
      'Der Krieg ist vorbei, die Nächte sind es nicht.',
      'The war is over, the nights are not.',
    ],
    skills: ['rifle', 'brawl', 'dodge', 'firstAid', 'stealth', 'throw'],
    free: 2,
    best: ['str', 'dex'],
    credit: [5, 30],
    gear: [
      {
        name: ['Jagdgewehr', 'Hunting rifle'],
        note: ['Gewehr · 100 m · 5 Schuss', 'Rifle · 100 yd · 5 shots'],
        roll: '2d6+4',
      },
      thing('Feldflasche', 'Canteen'),
    ],
  },
  crook: {
    name: ['Gauner', 'Crook'],
    info: [
      'Türen, Taschen und Leute gehen leicht auf.',
      'Doors, pockets and people open up easily.',
    ],
    skills: ['locksmith', 'sleight', 'stealth', 'fastTalk', 'listen', 'spot'],
    free: 2,
    best: ['dex', 'app'],
    credit: [5, 40],
    gear: [POCKET_KNIFE, thing('Dietriche', 'Lockpicks')],
  },
  custom: {
    name: ['Eigener Beruf', 'Custom occupation'],
    info: ['Acht Berufsfertigkeiten frei wählen.', 'Pick any eight occupation skills.'],
    skills: [],
    free: 8,
    credit: [0, 75],
    gear: [thing('Notizbuch', 'Notebook')],
  },
};

export const COC_KIT: readonly InvGear[] = [
  {
    name: ['Faustschlag', 'Punch'],
    note: ['Nahkampf (Handgemenge)', 'Fighting (brawl)'],
    roll: '1d3',
    melee: true,
  },
  thing('Taschenlampe', 'Flashlight'),
  thing('Streichhölzer', 'Matches'),
];

// ---------------------------------------------------------------------------------------------
// Delta Green

export const DG_STAT_KEYS = ['str', 'con', 'dex', 'int', 'pow', 'cha'] as const;
export type DgStat = (typeof DG_STAT_KEYS)[number];

export const DG_SKILLS = {
  alertness: field('Wachsamkeit', 'Alertness', 20),
  search: field('Durchsuchen', 'Search', 20),
  stealth: field('Heimlichkeit', 'Stealth', 10),
  persuade: field('Überzeugen', 'Persuade', 20),
  firstAid: field('Erste Hilfe', 'First aid', 10),
  firearms: field('Schusswaffen', 'Firearms', 20),
  melee: field('Nahkampfwaffen', 'Melee weapons', 30),
  dodge: field('Ausweichen', 'Dodge', 30),
  occult: field('Okkultismus', 'Occult', 10),
  bureaucracy: field('Bürokratie', 'Bureaucracy', 10),
  accounting: other('Buchführung', 'Accounting', 10),
  anthropology: other('Völkerkunde', 'Anthropology', 0),
  archaeology: other('Archäologie', 'Archaeology', 0),
  art: other('Kunst', 'Art', 0),
  athletics: other('Athletik', 'Athletics', 30),
  computers: other('Informatik', 'Computer science', 0),
  craft: other('Handwerk', 'Craft', 0),
  criminology: other('Kriminologie', 'Criminology', 10),
  demolitions: other('Sprengstoffe', 'Demolitions', 0),
  disguise: other('Verkleiden', 'Disguise', 10),
  drive: other('Fahren', 'Drive', 20),
  forensics: other('Spurensicherung', 'Forensics', 0),
  history: other('Geschichte', 'History', 10),
  humint: other('Menschen lesen', 'Reading people', 10),
  language: other('Fremdsprache', 'Foreign language', 0),
  law: other('Recht', 'Law', 0),
  machinery: other('Schweres Gerät', 'Heavy machinery', 10),
  medicine: other('Medizin', 'Medicine', 0),
  navigate: other('Orientierung', 'Navigate', 10),
  pharmacy: other('Pharmazie', 'Pharmacy', 0),
  pilot: other('Steuern (Boot, Flugzeug)', 'Pilot', 0),
  psychotherapy: other('Psychotherapie', 'Psychotherapy', 10),
  science: other('Naturwissenschaft', 'Science', 0),
  signals: other('Funk und Abhören', 'Signals', 0),
  surgery: other('Chirurgie', 'Surgery', 0),
  survival: other('Überleben', 'Survival', 10),
  swim: other('Schwimmen', 'Swim', 20),
  tactics: other('Taktik', 'Tactics', 0),
  unarmed: other('Waffenloser Kampf', 'Unarmed combat', 40),
} as const satisfies Record<string, InvSkill>;
export type DgSkill = keyof typeof DG_SKILLS;
export const DG_SKILL_KEYS = Object.keys(DG_SKILLS) as [DgSkill, ...DgSkill[]];

export interface DgProfession {
  name: Name;
  info: Name;
  /** Fertigkeiten des Berufs mit festem Startwert. */
  skills: Partial<Record<DgSkill, number>>;
  /** Anzahl der Bindungen. */
  bonds: number;
  gear: readonly InvGear[];
}

export const DG_PROFESSION_KEYS = [
  'agent',
  'police',
  'soldier',
  'intel',
  'physician',
  'scientist',
  'technician',
  'rescue',
  'custom',
] as const;
export type DgProfessionKey = (typeof DG_PROFESSION_KEYS)[number];

/** Eigener Beruf: so viele Fertigkeiten, je so viel über dem Grundwert. */
export const DG_CUSTOM_PICKS = 8;
export const DG_CUSTOM_PLUS = 40;

const BADGE = thing('Dienstausweis', 'Official ID');
const PHONE = thing('Prepaid-Handy', 'Burner phone');

export const DG_PROFESSIONS: Readonly<Record<DgProfessionKey, DgProfession>> = {
  agent: {
    name: ['Bundesermittler', 'Federal investigator'],
    info: ['Akten, Befragungen, Dienstmarke.', 'Files, interviews and a badge that opens doors.'],
    skills: {
      alertness: 50,
      bureaucracy: 45,
      criminology: 50,
      drive: 45,
      firearms: 50,
      forensics: 35,
      humint: 50,
      law: 35,
      persuade: 50,
      search: 50,
    },
    bonds: 3,
    gear: [PISTOL, BADGE, thing('Beweisbeutel', 'Evidence bags')],
  },
  police: {
    name: ['Streifenpolizist', 'Patrol officer'],
    info: ['Als Erster am Tatort.', 'First on the scene.'],
    skills: {
      alertness: 55,
      athletics: 50,
      criminology: 40,
      dodge: 45,
      drive: 55,
      firearms: 50,
      firstAid: 35,
      humint: 40,
      law: 30,
      melee: 50,
      search: 45,
      unarmed: 60,
    },
    bonds: 3,
    gear: [PISTOL, { ...CLUB, note: ['Nahkampfwaffe', 'Melee weapon'] }, VEST, BADGE],
  },
  soldier: {
    name: ['Soldat', 'Soldier'],
    info: ['Ausgebildet für alles außer das hier.', 'Trained for everything except this.'],
    skills: {
      alertness: 55,
      athletics: 60,
      dodge: 50,
      firearms: 60,
      firstAid: 35,
      melee: 50,
      navigate: 40,
      stealth: 45,
      survival: 40,
      tactics: 40,
      unarmed: 60,
    },
    bonds: 2,
    gear: [PISTOL, COMBAT_KNIFE, VEST],
  },
  intel: {
    name: ['Geheimdienstler', 'Intelligence officer'],
    info: ['Lebt von Lügen und erkennt sie auch.', 'Lives by lies and spots them just as well.'],
    skills: {
      alertness: 50,
      bureaucracy: 40,
      disguise: 45,
      humint: 55,
      language: 45,
      persuade: 50,
      search: 40,
      signals: 40,
      stealth: 50,
    },
    bonds: 2,
    gear: [PISTOL, PHONE, thing('Falsche Papiere', 'False papers')],
  },
  physician: {
    name: ['Arzt', 'Physician'],
    info: [
      'Hält Agenten am Leben und stellt Totenscheine aus.',
      'Keeps agents alive and signs the death certificates.',
    ],
    skills: {
      bureaucracy: 45,
      firstAid: 60,
      medicine: 60,
      persuade: 40,
      pharmacy: 50,
      science: 45,
      search: 35,
      surgery: 50,
    },
    bonds: 3,
    gear: [
      {
        name: ['Notfallset', 'Trauma kit'],
        note: ['Erste Hilfe', 'First aid'],
      },
      thing('Diagnoselampe', 'Penlight'),
    ],
  },
  scientist: {
    name: ['Wissenschaftler', 'Scientist'],
    info: ['Will wissen, was es ist. Leider.', 'Wants to know what it is. Unfortunately.'],
    skills: {
      accounting: 30,
      anthropology: 35,
      archaeology: 30,
      bureaucracy: 40,
      computers: 45,
      history: 40,
      language: 40,
      occult: 35,
      science: 60,
    },
    bonds: 4,
    gear: [thing('Laptop', 'Laptop'), thing('Probenbehälter', 'Sample containers')],
  },
  technician: {
    name: ['Techniker', 'Technician'],
    info: [
      'Server, Schlösser, Sprengladungen: alles nur Technik.',
      'Servers, locks, charges: it is all just engineering.',
    ],
    skills: {
      accounting: 25,
      alertness: 35,
      computers: 60,
      craft: 55,
      demolitions: 35,
      machinery: 45,
      science: 40,
      signals: 50,
    },
    bonds: 3,
    gear: [thing('Laptop', 'Laptop'), thing('Werkzeugkoffer', 'Toolbox')],
  },
  rescue: {
    name: ['Rettungskraft', 'Rescue worker'],
    info: ['Läuft hinein, wenn andere hinauslaufen.', 'Runs in while everyone else runs out.'],
    skills: {
      alertness: 50,
      athletics: 60,
      demolitions: 30,
      drive: 55,
      firstAid: 60,
      machinery: 45,
      medicine: 30,
      navigate: 40,
      search: 50,
      swim: 40,
    },
    bonds: 4,
    gear: [
      {
        name: ['Brechaxt', 'Fire axe'],
        note: ['Nahkampfwaffe', 'Melee weapon'],
        roll: '1d8',
        melee: true,
      },
      thing('Sanitätstasche', 'Medic bag'),
    ],
  },
  custom: {
    name: ['Eigener Beruf', 'Custom profession'],
    info: [
      'Acht Fertigkeiten wählen, je +40 auf den Grundwert.',
      'Pick eight skills, each +40 over its base value.',
    ],
    skills: {},
    bonds: 3,
    gear: [PHONE],
  },
};

export const DG_KIT: readonly InvGear[] = [
  {
    name: ['Faustschlag', 'Punch'],
    note: ['Waffenloser Kampf', 'Unarmed combat'],
    roll: '1d4-1',
    melee: true,
  },
  { name: ['Taschenlampe', 'Flashlight'] },
];
