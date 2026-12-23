import type {
  CompendiumData,
  CompendiumSystem,
  CreatureAttack,
  CreatureStats,
  MonsterAction,
  MonsterStats,
  Portrait,
} from './compendium';
import { getTemplate, type SheetField } from './sheets';

/**
 * Editor für eigene Kreaturen: welche Bogenfelder je System zählen, leere Kreaturen und
 * Wechsel des Systems (D&D-Monster ↔ Kreatur anderer Systeme).
 */

export type CreatureSystem = Exclude<CompendiumSystem, 'dnd5e'>;

/** Angriffswurf je System: Prozentwert (CoC/DG), Bonus auf W20 (Shadowdark) oder keiner (Mörk Borg). */
export type CreatureAttackKind = 'percent' | 'bonus' | 'none';

interface CreatureLayout {
  /** Bogenfeld für die Art der Kreatur. */
  type: string;
  /** Bogenfeld für Besonderheiten (Panzerung, Moral, Verhalten). */
  notes: string;
  /** Wichtigste Zahlenwerte, im Editor oben. */
  core: readonly string[];
  attack: CreatureAttackKind;
}

export const CREATURE_LAYOUT: Record<CreatureSystem, CreatureLayout> = {
  coc7: {
    type: 'occupation',
    notes: 'backstory',
    core: ['str', 'con', 'siz', 'dex', 'int', 'pow', 'hp', 'mp', 'mov', 'dodge'],
    attack: 'percent',
  },
  deltagreen: {
    type: 'profession',
    notes: 'otherSkills',
    core: ['str', 'con', 'dex', 'int', 'pow', 'cha', 'hp', 'wp', 'alertness', 'dodge'],
    attack: 'percent',
  },
  shadowdark: {
    type: 'ancestry',
    notes: 'talents',
    core: ['level', 'ac', 'hpMax', 'hp', 'str', 'dex', 'con', 'int', 'wis', 'cha'],
    attack: 'bonus',
  },
  morkborg: {
    type: 'class',
    notes: 'traits',
    core: ['hpMax', 'hp', 'morale', 'armorTier', 'strength', 'agility', 'presence', 'toughness'],
    attack: 'none',
  },
};

/** Bogenfeld, in dem beim Setzen die Angriffe als Text landen. */
export const CREATURE_ATTACK_FIELD = 'gear';

export const isCreatureSystem = (s: CompendiumSystem): s is CreatureSystem => s !== 'dnd5e';

/** Weitere Felder der Vorlage, die eine Kreatur haben kann (ohne Kern-, Art-, Notiz-, Angriffsfeld). */
export function creatureExtraFields(system: CreatureSystem): SheetField[] {
  const l = CREATURE_LAYOUT[system];
  const taken = new Set([...l.core, l.type, l.notes, CREATURE_ATTACK_FIELD]);
  return getTemplate(system)
    .sections.flatMap((s) => s.fields)
    .filter((f) => !taken.has(f.key) && f.type !== 'check');
}

/** Kernfelder der Vorlage in Reihenfolge des Layouts. */
export function creatureCoreFields(system: CreatureSystem): SheetField[] {
  const fields = getTemplate(system).sections.flatMap((s) => s.fields);
  return CREATURE_LAYOUT[system].core.flatMap((k) => fields.filter((f) => f.key === k));
}

/** Leere Werte einer neuen Kreatur: brauchbare Standardwerte je System. */
const BLANK_VALUES: Record<CreatureSystem, Record<string, number>> = {
  coc7: { str: 50, con: 50, siz: 50, dex: 50, int: 50, pow: 50, hp: 10, mp: 10, mov: 8, dodge: 25 },
  deltagreen: { str: 10, con: 10, dex: 10, int: 10, pow: 10, cha: 10, hp: 10, wp: 10 },
  shadowdark: {
    level: 1,
    ac: 11,
    hpMax: 5,
    hp: 5,
    str: 10,
    dex: 10,
    con: 10,
    int: 10,
    wis: 10,
    cha: 10,
  },
  morkborg: { hpMax: 6, hp: 6, strength: 0, agility: 0, presence: 0, toughness: 0 },
};

export function blankCreature(
  system: CreatureSystem,
  portrait: Portrait = 'monster',
): CreatureStats {
  return { values: { ...BLANK_VALUES[system] }, attacks: [], portrait, size: 1 };
}

export function blankMonster(portrait: Portrait = 'monster'): MonsterStats {
  return {
    type: '',
    alignment: '',
    ac: 12,
    hp: 10,
    hitDice: '',
    speed: 9,
    speedNote: '',
    abilities: [10, 10, 10, 10, 10, 10],
    cr: '1',
    bonuses: {},
    senses: '',
    languages: '',
    traits: [],
    actions: [],
    portrait,
  };
}

/** Angriffswert beim Systemwechsel: nur zwischen gleichen Wurfarten übernehmen. */
function carrySkill(
  value: number | null,
  from: CreatureAttackKind | 'dnd',
  to: CreatureAttackKind | 'dnd',
): number | null {
  if (to === 'none' || value === null) return null;
  const bonusLike = (k: CreatureAttackKind | 'dnd') => k === 'bonus' || k === 'dnd';
  if (from === to || (bonusLike(from) && bonusLike(to))) return value;
  return null;
}

/** Angriffe eines Eintrags systemunabhängig (Name, Text, Wert, Schaden). */
function attacksOf(d: CompendiumData): {
  list: CreatureAttack[];
  kind: CreatureAttackKind | 'dnd';
} {
  if (d.monster)
    return {
      kind: 'dnd',
      list: d.monster.actions.map((a) => ({
        name: a.name,
        text: a.text,
        skill: a.hit,
        damage: a.damage,
      })),
    };
  if (d.creature && isCreatureSystem(d.system))
    return { kind: CREATURE_LAYOUT[d.system].attack, list: d.creature.attacks };
  return { kind: 'dnd', list: [] };
}

/**
 * Monster-Eintrag auf ein anderes System umstellen. Name, Texte, Porträt und Angriffe
 * (Name, Text, Schaden) bleiben; Werte beginnen neu, weil die Systeme andere Skalen haben.
 */
export function switchCreatureSystem(d: CompendiumData, system: CompendiumSystem): CompendiumData {
  if (d.kind !== 'monster' || d.system === system) return { ...d, system };
  const portrait = d.monster?.portrait ?? d.creature?.portrait ?? 'monster';
  const { list, kind } = attacksOf(d);
  if (!isCreatureSystem(system)) {
    const actions: MonsterAction[] = list.map((a) => ({
      name: a.name,
      text: a.text,
      hit: carrySkill(a.skill, kind, 'dnd'),
      damage: a.damage,
    }));
    return { ...d, system, creature: null, monster: { ...blankMonster(portrait), actions } };
  }
  const to = CREATURE_LAYOUT[system].attack;
  const attacks = list.map((a) => ({ ...a, skill: carrySkill(a.skill, kind, to) }));
  return {
    ...d,
    system,
    monster: null,
    creature: { ...blankCreature(system, portrait), attacks, size: d.creature?.size ?? 1 },
  };
}
