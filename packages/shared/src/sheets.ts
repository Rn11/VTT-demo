/**
 * Vorlagen für Charakterbögen. Bewusst ohne Regelautomatik: nur Felder zum Ausfüllen.
 * `roll` ist ein optionaler Würfelausdruck für einen Würfel-Knopf neben dem Feld;
 * `@` wird durch den Feldwert ersetzt (z. B. "d20+@" bei Mörk Borg).
 * Bei `under: true` wird gegen den Feldwert gewürfelt (Prozentwurf ≤ Wert = Erfolg),
 * mit `underMul` gegen ein Vielfaches (Delta Green: Wert × 5).
 * `mod: true`: `@` ist der Attributsmodifikator (⌊(Wert − 10) / 2⌋, D&D/Shadowdark).
 * `base`: leeres Feld würfelt mit dem Modifikator dieses Attributs (z. B. Fertigkeit → GE).
 * `@{schlüssel}` im Wurf nimmt den Wert eines anderen Felds, `formula` rechnet das Feld aus (computed.ts),
 * `options` sind die Einträge einer Auswahl, z. B. „Geübt = 2“ (alles nur eigene Vorlagen).
 * `bar`: aktueller Wert unter `key`, Höchstwert unter `barMaxKey(key)` (nur eigene Vorlagen).
 */

import { replaceRefs, valueNumber } from './formula';

export type FieldType = 'text' | 'number' | 'textarea' | 'check' | 'bar' | 'select';

export interface SheetField {
  key: string;
  label: string;
  type: FieldType;
  roll?: string;
  under?: boolean;
  underMul?: number;
  mod?: boolean;
  base?: string;
  /** Zahl: der Wert, Balken: der Höchstwert. */
  formula?: string;
  options?: string[];
}

export interface SheetSection {
  title: string;
  fields: SheetField[];
}

export interface SheetTemplate {
  id: string;
  name: string;
  sections: SheetSection[];
}

const text = (key: string, label: string): SheetField => ({ key, label, type: 'text' });
const num = (key: string, label: string, roll?: string): SheetField => ({
  key,
  label,
  type: 'number',
  ...(roll ? { roll } : {}),
});
/** Attribut mit Modifikatorwurf (W20 + Mod). */
const ability = (key: string, label: string): SheetField => ({
  key,
  label,
  type: 'number',
  roll: 'd20+@',
  mod: true,
});
/** Bonusfeld (W20 + Wert); leer = Modifikator des Grundattributs. */
const bonus = (key: string, label: string, base?: string): SheetField => ({
  key,
  label,
  type: 'number',
  roll: 'd20+@',
  ...(base ? { base } : {}),
});
/** Delta-Green-Wert: Prozentwurf gegen Wert × 5. */
const stat5 = (key: string, label: string): SheetField => ({
  key,
  label,
  type: 'number',
  roll: 'd100',
  under: true,
  underMul: 5,
});
const check = (key: string, label: string): SheetField => ({ key, label, type: 'check' });
const area = (key: string, label: string): SheetField => ({ key, label, type: 'textarea' });
const pct = (key: string, label: string): SheetField => ({
  key,
  label,
  type: 'number',
  roll: 'd100',
  under: true,
});

export const SHEET_TEMPLATES: SheetTemplate[] = [
  {
    id: 'free',
    name: 'Frei (eigene Felder)',
    sections: [
      {
        title: 'Allgemein',
        fields: [
          text('concept', 'Konzept'),
          text('languages', 'Sprachen'),
          area('notes', 'Notizen'),
        ],
      },
    ],
  },
  {
    id: 'dnd5e',
    name: 'Dungeons & Dragons 5e',
    sections: [
      {
        title: 'Grunddaten',
        fields: [
          text('class', 'Klasse & Stufe'),
          text('species', 'Volk'),
          text('background', 'Hintergrund'),
          text('alignment', 'Gesinnung'),
          num('xp', 'Erfahrungspunkte'),
        ],
      },
      {
        title: 'Attribute',
        fields: [
          ability('str', 'Stärke'),
          ability('dex', 'Geschicklichkeit'),
          ability('con', 'Konstitution'),
          ability('int', 'Intelligenz'),
          ability('wis', 'Weisheit'),
          ability('cha', 'Charisma'),
        ],
      },
      {
        title: 'Rettungswürfe',
        fields: [
          bonus('saveStr', 'Rettungswurf Stärke', 'str'),
          bonus('saveDex', 'Rettungswurf Geschicklichkeit', 'dex'),
          bonus('saveCon', 'Rettungswurf Konstitution', 'con'),
          bonus('saveInt', 'Rettungswurf Intelligenz', 'int'),
          bonus('saveWis', 'Rettungswurf Weisheit', 'wis'),
          bonus('saveCha', 'Rettungswurf Charisma', 'cha'),
        ],
      },
      {
        title: 'Fertigkeiten',
        fields: [
          bonus('acrobatics', 'Akrobatik', 'dex'),
          bonus('arcana', 'Arkane Kunde', 'int'),
          bonus('athletics', 'Athletik', 'str'),
          bonus('performance', 'Auftreten', 'cha'),
          bonus('intimidation', 'Einschüchtern', 'cha'),
          bonus('sleightOfHand', 'Fingerfertigkeit', 'dex'),
          bonus('history', 'Geschichte', 'int'),
          bonus('medicine', 'Heilkunde', 'wis'),
          bonus('stealth', 'Heimlichkeit', 'dex'),
          bonus('animalHandling', 'Mit Tieren umgehen', 'wis'),
          bonus('insight', 'Motiv erkennen', 'wis'),
          bonus('investigation', 'Nachforschungen', 'int'),
          bonus('nature', 'Naturkunde', 'int'),
          bonus('religion', 'Religion', 'int'),
          bonus('deception', 'Täuschen', 'cha'),
          bonus('survival', 'Überlebenskunst', 'wis'),
          bonus('persuasion', 'Überzeugen', 'cha'),
          bonus('perception', 'Wahrnehmung', 'wis'),
        ],
      },
      {
        title: 'Kampf',
        fields: [
          num('ac', 'Rüstungsklasse'),
          { key: 'acAuto', label: 'RK aus Ausrüstung', type: 'check' },
          bonus('init', 'Initiative', 'dex'),
          num('speed', 'Bewegungsrate'),
          num('flySpeed', 'Fliegen (m)'),
          num('darkvision', 'Dunkelsicht (m)'),
          num('blindsight', 'Blindsicht (m)'),
          num('tremorsense', 'Erschütterungssinn (m)'),
          num('truesight', 'Wahre Sicht (m)'),
          num('hpMax', 'TP maximal'),
          num('hp', 'TP aktuell'),
          num('hpTemp', 'Temporäre TP'),
          text('hitDice', 'Trefferwürfel'),
          { key: 'inspiration', label: 'Inspiration', type: 'check' },
          num('exhaustion', 'Erschöpfung (0–6)'),
          num('prof', 'Übungsbonus'),
          num('spellDc', 'Zauber-SG'),
          num('deathSuccess', 'Todesrettung Erfolge'),
          num('deathFail', 'Todesrettung Misserfolge'),
          text('dmgResist', 'Resistenzen'),
          text('dmgImmune', 'Immunitäten'),
          text('dmgVuln', 'Verwundbarkeiten'),
        ],
      },
      {
        title: 'Fähigkeiten',
        fields: [
          area('skills', 'Übungen'),
          text('languages', 'Sprachen'),
          area('attacks', 'Angriffe & Zauber'),
          area('features', 'Merkmale'),
          area('equipment', 'Ausrüstung'),
          num('gold', 'Gold'),
        ],
      },
    ],
  },
  {
    id: 'coc7',
    name: 'Call of Cthulhu',
    sections: [
      {
        title: 'Ermittler',
        fields: [text('occupation', 'Beruf'), num('age', 'Alter'), text('residence', 'Wohnort')],
      },
      {
        title: 'Eigenschaften',
        fields: [
          pct('str', 'Stärke (ST)'),
          pct('con', 'Konstitution (KO)'),
          pct('siz', 'Größe (GR)'),
          pct('dex', 'Geschicklichkeit (GE)'),
          pct('app', 'Erscheinung (ER)'),
          pct('int', 'Intelligenz (IN)'),
          pct('pow', 'Mana (MA)'),
          pct('edu', 'Bildung (BI)'),
        ],
      },
      {
        title: 'Zustand',
        fields: [
          num('hpMax', 'TP maximal'),
          num('hp', 'Trefferpunkte'),
          num('armor', 'Panzerung'),
          check('majorWound', 'Schwere Wunde'),
          check('dying', 'Im Sterben'),
          num('mp', 'Magiepunkte'),
          pct('san', 'Stabilität'),
          pct('luck', 'Glück'),
          num('mov', 'Bewegungsweite'),
        ],
      },
      {
        title: 'Fertigkeiten',
        fields: [
          pct('spot', 'Verborgenes erkennen'),
          pct('listen', 'Horchen'),
          pct('library', 'Bibliotheksnutzung'),
          pct('psychology', 'Psychologie'),
          pct('persuade', 'Überreden'),
          pct('stealth', 'Verbergen'),
          pct('firstAid', 'Erste Hilfe'),
          pct('occult', 'Okkultismus'),
          pct('dodge', 'Ausweichen'),
          pct('brawl', 'Nahkampf (Handgemenge)'),
          pct('handgun', 'Schusswaffen (Faustfeuerwaffe)'),
          area('otherSkills', 'Weitere Fertigkeiten'),
          text('languages', 'Sprachen'),
        ],
      },
      {
        title: 'Hintergrund',
        fields: [area('backstory', 'Hintergrundgeschichte'), area('gear', 'Ausrüstung & Besitz')],
      },
    ],
  },
  {
    id: 'deltagreen',
    name: 'Delta Green',
    sections: [
      {
        title: 'Agent',
        fields: [text('profession', 'Beruf'), text('employer', 'Arbeitgeber'), num('age', 'Alter')],
      },
      {
        title: 'Werte',
        fields: [
          stat5('str', 'Stärke'),
          stat5('con', 'Konstitution'),
          stat5('dex', 'Geschicklichkeit'),
          stat5('int', 'Intelligenz'),
          stat5('pow', 'Willenskraft'),
          stat5('cha', 'Charisma'),
        ],
      },
      {
        title: 'Abgeleitete Werte',
        fields: [
          num('hpMax', 'TP maximal'),
          num('hp', 'Trefferpunkte'),
          num('armor', 'Panzerung'),
          num('wp', 'Willenskraftpunkte'),
          pct('san', 'Geistige Gesundheit'),
          num('bp', 'Bruchpunkt'),
        ],
      },
      {
        title: 'Fertigkeiten',
        fields: [
          pct('alertness', 'Wachsamkeit'),
          pct('search', 'Durchsuchen'),
          pct('stealth', 'Heimlichkeit'),
          pct('persuade', 'Überzeugen'),
          pct('firstAid', 'Erste Hilfe'),
          pct('firearms', 'Schusswaffen'),
          pct('melee', 'Nahkampfwaffen'),
          pct('dodge', 'Ausweichen'),
          pct('occult', 'Okkultismus'),
          pct('bureaucracy', 'Bürokratie'),
          area('otherSkills', 'Weitere Fertigkeiten'),
          text('languages', 'Sprachen'),
        ],
      },
      {
        title: 'Bindungen',
        fields: [
          area('bonds', 'Bindungen'),
          area('motivations', 'Motivationen & Störungen'),
          area('gear', 'Ausrüstung'),
        ],
      },
    ],
  },
  {
    id: 'shadowdark',
    name: 'Shadowdark',
    sections: [
      {
        title: 'Grunddaten',
        fields: [
          text('ancestry', 'Abstammung'),
          text('class', 'Klasse'),
          num('level', 'Stufe'),
          num('xp', 'Erfahrungspunkte'),
          text('title', 'Titel'),
          text('alignment', 'Gesinnung'),
          text('background', 'Hintergrund'),
          text('deity', 'Gottheit'),
          text('languages', 'Sprachen'),
        ],
      },
      {
        title: 'Attribute',
        fields: [
          ability('str', 'Stärke'),
          ability('dex', 'Geschicklichkeit'),
          ability('con', 'Konstitution'),
          ability('int', 'Intelligenz'),
          ability('wis', 'Weisheit'),
          ability('cha', 'Charisma'),
        ],
      },
      {
        title: 'Proben',
        fields: [bonus('stealth', 'Heimlichkeit', 'dex'), bonus('swim', 'Schwimmen', 'str')],
      },
      {
        title: 'Kampf',
        fields: [
          num('ac', 'Rüstungsklasse'),
          num('acBonus', 'RK-Bonus (Talente)'),
          { key: 'acAuto', label: 'RK aus Ausrüstung', type: 'check' },
          { key: 'mageArmor', label: 'Arkane Haut wirkt', type: 'check' },
          num('hpMax', 'TP maximal'),
          num('hp', 'TP aktuell'),
          num('castBonus', 'Bonus auf Zauberproben'),
          num('deathTimer', 'Sterbeuhr (Runden)'),
          { key: 'luck', label: 'Glücksmarke', type: 'check' },
        ],
      },
      {
        title: 'Ausrüstung',
        fields: [
          area('gear', 'Ausrüstung (Plätze)'),
          num('gold', 'Gold'),
          area('talents', 'Talente'),
          area('spells', 'Zauber'),
        ],
      },
    ],
  },
  {
    id: 'morkborg',
    name: 'Mörk Borg',
    sections: [
      {
        title: 'Grunddaten',
        fields: [
          text('class', 'Klasse'),
          area('traits', 'Eigenschaften & Gebrechen'),
          text('languages', 'Sprachen'),
        ],
      },
      {
        title: 'Fähigkeiten',
        fields: [
          num('strength', 'Stärke', 'd20+@'),
          num('agility', 'Gewandtheit', 'd20+@'),
          num('presence', 'Präsenz', 'd20+@'),
          num('toughness', 'Zähigkeit', 'd20+@'),
        ],
      },
      {
        title: 'Zustand',
        fields: [
          num('hpMax', 'TP maximal'),
          num('hp', 'TP aktuell'),
          num('omens', 'Omen'),
          num('omenDie', 'Omen-Würfel (W…)'),
          num('powersLeft', 'Kräfte übrig'),
          check('dizzy', 'Benommen (Kräfte)'),
          check('infected', 'Entzündete Wunde'),
          num('brokenRounds', 'Zerbrochen (Runden)'),
          num('silver', 'Silber'),
        ],
      },
      {
        title: 'Ausrüstung',
        fields: [
          text('weapon', 'Waffe'),
          text('armor', 'Rüstung'),
          num('armorTier', 'Rüstungsstufe (0–3)'),
          check('shield', 'Schild'),
          area('gear', 'Ausrüstung'),
          area('powers', 'Schriftrollen & Kräfte'),
        ],
      },
      {
        title: 'Als Gegner',
        fields: [
          num('morale', 'Moral'),
          num('attackDr', 'DR, um zu treffen'),
          num('defenseDr', 'DR der Abwehr'),
        ],
      },
    ],
  },
];

/**
 * Eigene Vorlagen je Abenteuer (sheet-templates.ts). Server und Client melden sie hier an, damit
 * `getTemplate` überall ohne Abenteuer auskommt; IDs vergibt der Server, sie sind überall eindeutig.
 */
const customTemplates = new Map<string, readonly SheetTemplate[]>();

/** Vorlagen eines Abenteuers anmelden (ersetzt seine bisherigen; leere Liste = abmelden). */
export function registerTemplates(adventureId: string, list: readonly SheetTemplate[]): void {
  if (list.length > 0) customTemplates.set(adventureId, list);
  else customTemplates.delete(adventureId);
}

/** Eigene Vorlagen eines Abenteuers. */
export const templatesOf = (adventureId: string): readonly SheetTemplate[] =>
  customTemplates.get(adventureId) ?? [];

function findCustom(id: string): SheetTemplate | undefined {
  for (const list of customTemplates.values()) {
    const found = list.find((t) => t.id === id);
    if (found) return found;
  }
  return undefined;
}

export function getTemplate(id: string): SheetTemplate {
  return SHEET_TEMPLATES.find((t) => t.id === id) ?? findCustom(id) ?? SHEET_TEMPLATES[0]!;
}

/** Schlüssel des Höchstwerts eines Balkens; bei `hp` also `hpMax`. */
export const barMaxKey = (key: string): string => `${key}Max`;

/** Bogenwerte, die ein Feld belegt. */
export const fieldKeys = (f: Pick<SheetField, 'key' | 'type'>): string[] =>
  f.type === 'bar' ? [f.key, barMaxKey(f.key)] : [f.key];

/** Mitgelieferte Vorlage? Eigene Vorlagen gelten nur in ihrem Abenteuer (`templatesOf`). */
export function isTemplateId(id: string): boolean {
  return SHEET_TEMPLATES.some((t) => t.id === id);
}

/** Feldwert als ganze Zahl, sonst null (leer, Text). */
export function fieldNumber(value: unknown): number | null {
  if (typeof value === 'string' && value.trim() === '') return null;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

/** Attributsmodifikator nach D&D/Shadowdark: ⌊(Wert − 10) / 2⌋. */
export function abilityModifier(score: number): number {
  return Math.floor((score - 10) / 2);
}

/** Vorzeichen-Anzeige, z. B. 2 → "+2", -1 → "-1". */
export function signed(n: number): string {
  return n < 0 ? String(n) : `+${n}`;
}

/** `@` für den eigenen Feldwert, nicht der Anfang eines Verweises `@{…}`. */
const OWN_VALUE = /@(?!\{)/;

/** Steht der eigene Feldwert im Wurf? */
export const usesOwnValue = (roll: string | undefined): boolean => !!roll && OWN_VALUE.test(roll);

/** Größere Zahlen nimmt der Würfelparser nicht. */
const ROLL_NUMBER_MAX = 1_000_000;
const rollNumber = (value: unknown): number =>
  Math.max(-ROLL_NUMBER_MAX, Math.min(ROLL_NUMBER_MAX, Math.trunc(valueNumber(value))));

/** Wurf mit eingesetztem Bonus und Werten anderer Felder. */
export const fillRoll = (
  roll: string,
  bonus: number | null,
  values: Record<string, unknown> = {},
): string =>
  replaceRefs(bonus === null ? roll : roll.replace(OWN_VALUE, String(bonus)), (key) =>
    String(rollNumber(values[key])),
  )
    .replaceAll('+-', '-')
    .replaceAll('--', '+');

/** Wirksamer Bonus eines Feldes (Modifikator, Wert oder Grundattribut), null wenn ohne `@`. */
export function fieldBonus(
  field: SheetField,
  value: unknown,
  values: Record<string, unknown> = {},
): number | null {
  if (!usesOwnValue(field.roll)) return null;
  const n = fieldNumber(value);
  if (field.mod) return n === null ? 0 : abilityModifier(n);
  if (n !== null) return n;
  if (field.base) {
    const b = fieldNumber(values[field.base]);
    return b === null ? 0 : abilityModifier(b);
  }
  return 0;
}

/** Baut den Würfelausdruck für ein Feld, z. B. "d20+@" mit Wert -2 → "d20-2". */
export function fieldRollExpression(
  field: SheetField,
  value: unknown,
  values: Record<string, unknown> = {},
): string | null {
  if (!field.roll) return null;
  return fillRoll(field.roll, fieldBonus(field, value, values), values);
}

/** Zielwert für Unterwürfe (Prozent), sonst null. */
export function fieldRollTarget(field: SheetField, value: unknown): number | null {
  if (!field.under) return null;
  return (fieldNumber(value) ?? 0) * (field.underMul ?? 1);
}
