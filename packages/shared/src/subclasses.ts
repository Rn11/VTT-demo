import type { DndClassKey, Name } from './levelup-data';

/**
 * Unterklassen nach SRD 5.1 (CC-BY-4.0), je Klasse eine. Merkmale je Klassenstufe; die Stufen
 * entsprechen den `sub`-Zeilen in `levelup-data.ts`. Andere Unterklassen = Freitext (Platzhalter).
 */

export interface Subclass {
  name: Name;
  /** Erkennung (genauer Name, auch kurz) in der Klammer von „Klasse & Stufe“, z. B. „Magier (Hervorrufung) 5“. */
  match: RegExp;
  features: readonly (readonly [number, Name])[];
}

export const SUBCLASSES: Readonly<Record<DndClassKey, Subclass>> = {
  barbarian: {
    name: ['Pfad des Berserkers', 'Path of the Berserker'],
    match: /^(pfad des )?berserkers?$|^(path of the )?berserker$/i,
    features: [
      [3, ['Raserei', 'Frenzy']],
      [6, ['Gedankenloser Kampfrausch', 'Mindless Rage']],
      [10, ['Einschüchternde Präsenz', 'Intimidating Presence']],
      [14, ['Vergeltung', 'Retaliation']],
    ],
  },
  bard: {
    name: ['Kolleg des Wissens', 'College of Lore'],
    match: /^(kolleg des )?wissens$|^(college of )?lore$/i,
    features: [
      [3, ['Zusätzliche Übungen', 'Bonus Proficiencies']],
      [3, ['Schneidende Worte', 'Cutting Words']],
      [6, ['Zusätzliche magische Geheimnisse', 'Additional Magical Secrets']],
      [14, ['Unvergleichliches Können', 'Peerless Skill']],
    ],
  },
  cleric: {
    name: ['Domäne des Lebens', 'Life Domain'],
    match: /^(domäne des )?lebens$|^leben$|^life( domain)?$/i,
    features: [
      [1, ['Zusätzliche Übung (schwere Rüstung)', 'Bonus Proficiency (heavy armor)']],
      [1, ['Jünger des Lebens', 'Disciple of Life']],
      [1, ['Domänenzauber', 'Domain Spells']],
      [2, ['Göttliche Macht: Leben bewahren', 'Channel Divinity: Preserve Life']],
      [6, ['Gesegneter Heiler', 'Blessed Healer']],
      [8, ['Göttlicher Schlag', 'Divine Strike']],
      [17, ['Überragende Heilung', 'Supreme Healing']],
    ],
  },
  druid: {
    name: ['Zirkel des Landes', 'Circle of the Land'],
    match: /^(zirkel des )?landes$|^(circle of the )?land$/i,
    features: [
      [2, ['Zusätzlicher Zaubertrick', 'Bonus Cantrip']],
      [2, ['Natürliche Erholung', 'Natural Recovery']],
      [2, ['Zirkelzauber', 'Circle Spells']],
      [6, ['Geländeläufer', "Land's Stride"]],
      [10, ['Schutz der Natur', "Nature's Ward"]],
      [14, ['Zuflucht der Natur', "Nature's Sanctuary"]],
    ],
  },
  fighter: {
    name: ['Champion', 'Champion'],
    match: /^champion$/i,
    features: [
      [3, ['Verbesserter kritischer Treffer (19–20)', 'Improved Critical (19–20)']],
      [7, ['Bemerkenswerter Athlet', 'Remarkable Athlete']],
      [10, ['Zusätzlicher Kampfstil', 'Additional Fighting Style']],
      [15, ['Überlegener kritischer Treffer (18–20)', 'Superior Critical (18–20)']],
      [18, ['Überlebender', 'Survivor']],
    ],
  },
  monk: {
    name: ['Weg der offenen Hand', 'Way of the Open Hand'],
    match: /^(weg der )?offenen hand$|^(way of the )?open hand$/i,
    features: [
      [3, ['Technik der offenen Hand', 'Open Hand Technique']],
      [6, ['Ganzheit des Körpers', 'Wholeness of Body']],
      [11, ['Gelassenheit', 'Tranquility']],
      [17, ['Bebende Handfläche', 'Quivering Palm']],
    ],
  },
  paladin: {
    name: ['Eid der Hingabe', 'Oath of Devotion'],
    match: /^(eid der )?hingabe$|^(oath of )?devotion$/i,
    features: [
      [3, ['Eidzauber', 'Oath Spells']],
      [3, ['Göttliche Macht: Geheiligte Waffe', 'Channel Divinity: Sacred Weapon']],
      [3, ['Göttliche Macht: Unheiliges vertreiben', 'Channel Divinity: Turn the Unholy']],
      [7, ['Aura der Hingabe', 'Aura of Devotion']],
      [15, ['Reinheit des Geistes', 'Purity of Spirit']],
      [20, ['Heiliger Nimbus', 'Holy Nimbus']],
    ],
  },
  ranger: {
    name: ['Jäger', 'Hunter'],
    match: /^(jäger|jaeger|hunter)$/i,
    features: [
      [3, ['Beute des Jägers (Wahl)', "Hunter's Prey (choice)"]],
      [7, ['Defensive Taktik (Wahl)', 'Defensive Tactics (choice)']],
      [11, ['Mehrfachangriff (Wahl)', 'Multiattack (choice)']],
      [15, ['Überlegene Verteidigung des Jägers (Wahl)', "Superior Hunter's Defense (choice)"]],
    ],
  },
  rogue: {
    name: ['Dieb', 'Thief'],
    match: /^(dieb|thief)$/i,
    features: [
      [3, ['Schnelle Hände', 'Fast Hands']],
      [3, ['Fassadenkletterer', 'Second-Story Work']],
      [9, ['Meisterhafte Heimlichkeit', 'Supreme Sneak']],
      [13, ['Magische Gegenstände verwenden', 'Use Magic Device']],
      [17, ['Diebesreflexe', "Thief's Reflexes"]],
    ],
  },
  sorcerer: {
    name: ['Drakonische Blutlinie', 'Draconic Bloodline'],
    match: /^(drakonische blutlinie|drachenblut(linie)?|draconic( bloodline)?)$/i,
    features: [
      [1, ['Drachenvorfahr', 'Dragon Ancestor']],
      [1, ['Drakonische Widerstandskraft', 'Draconic Resilience']],
      [6, ['Elementare Affinität', 'Elemental Affinity']],
      [14, ['Drachenschwingen', 'Dragon Wings']],
      [18, ['Drakonische Präsenz', 'Draconic Presence']],
    ],
  },
  warlock: {
    name: ['Der Unhold', 'The Fiend'],
    match: /^(der )?unhold$|^(the )?fiend$/i,
    features: [
      [1, ['Erweiterte Zauberliste', 'Expanded Spell List']],
      [1, ['Segen des Dunklen', "Dark One's Blessing"]],
      [6, ['Glück des Dunklen', "Dark One's Own Luck"]],
      [10, ['Unholde Widerstandskraft', 'Fiendish Resilience']],
      [14, ['Durch die Hölle schleudern', 'Hurl Through Hell']],
    ],
  },
  wizard: {
    name: ['Schule der Hervorrufung', 'School of Evocation'],
    match: /^(schule der )?hervorrufung$|^(school of )?evocation$/i,
    features: [
      [2, ['Hervorrufungsgelehrter', 'Evocation Savant']],
      [2, ['Zauber formen', 'Sculpt Spells']],
      [6, ['Mächtiger Zaubertrick', 'Potent Cantrip']],
      [10, ['Verstärkte Hervorrufung', 'Empowered Evocation']],
      [14, ['Überladen', 'Overchannel']],
    ],
  },
};

/** Drakonische Widerstandskraft: +1 TP je Zaubererstufe. */
export const DRACONIC_HP_PER_LEVEL = 1;

/** Attribute D&D 5e mit Kurzname [de, en]. */
export const ASI_ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;
export type AsiAbility = (typeof ASI_ABILITIES)[number];
export const ABILITY_SHORT: Readonly<Record<AsiAbility, Name>> = {
  str: ['ST', 'STR'],
  dex: ['GE', 'DEX'],
  con: ['KO', 'CON'],
  int: ['IN', 'INT'],
  wis: ['WE', 'WIS'],
  cha: ['CH', 'CHA'],
};
/** Obergrenze eines Attributs durch Attributswerterhöhung. */
export const ASI_SCORE_MAX = 20;
/** Höchstwert mit einer Epischen Gabe (2024). */
export const EPIC_SCORE_MAX = 30;
export const FEAT_MAX_CHARS = 80;
export const SUBCLASS_MAX_CHARS = 40;
