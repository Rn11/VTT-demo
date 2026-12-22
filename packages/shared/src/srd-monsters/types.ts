import type { Portrait } from '../compendium';
import type { CreatureKind } from '../creature-kind';
import type { DamageType } from '../damage';
import type { AttackName } from './attack-names';
import type { TraitKey } from './traits';

/** Text in beiden Sprachen: [Deutsch, Englisch]. */
export type Text2 = readonly [de: string, en: string];

export interface TraitRow {
  name: Text2;
  text: Text2;
}
/** Verweis auf ein wiederkehrendes Merkmal samt Werten. */
export interface TraitRef {
  ref: TraitKey;
  args: readonly string[];
}

export interface AttackOptions {
  /** Reichweite im Nahkampf in Fuß; fehlt = 5. */
  reach?: number;
  /** Fernkampf in Fuß: [normal, lang] bzw. [Reichweite]. */
  range?: readonly number[];
  /** Nur Fernkampf. */
  ranged?: boolean;
  /** Zauberangriff. */
  spell?: boolean;
  /** Schaden, der bei jedem Treffer dazukommt. */
  plus?: readonly [dice: string, type: DamageType];
  /** Anderer Schadenswurf: beidhändig, vergrößert, mit Shillelagh, in kleinerer Gestalt. */
  twoHanded?: string;
  enlarged?: string;
  shillelagh?: string;
  smallForm?: string;
  /** Zusatzwirkung; das Format lesen `parseRider` und `parseSave`. */
  extra?: Text2;
}
export interface AttackRow extends AttackOptions {
  attack: AttackName;
  hit: number;
  damage: readonly [dice: string, type: DamageType] | null;
}
/** Aktion mit fertigem Text; ohne `hit` kein Angriffswurf. */
export interface ActionTextRow {
  name: Text2;
  text: Text2;
  hit?: number;
  damage?: string;
}

export type MonsterSizeKey = 'tiny' | 'small' | 'medium' | 'large' | 'huge' | 'gargantuan';
export type AlignmentKey =
  | 'unaligned'
  | 'any alignment'
  | 'any chaotic alignment'
  | 'any evil alignment'
  | 'any non-good alignment'
  | 'neutral good (50%) or neutral evil (50%)'
  | 'lawful good'
  | 'neutral good'
  | 'chaotic good'
  | 'lawful neutral'
  | 'neutral'
  | 'chaotic neutral'
  | 'lawful evil'
  | 'neutral evil'
  | 'chaotic evil';
export type ConditionKey =
  | 'blinded'
  | 'charmed'
  | 'deafened'
  | 'exhaustion'
  | 'frightened'
  | 'grappled'
  | 'paralyzed'
  | 'petrified'
  | 'poisoned'
  | 'prone'
  | 'restrained'
  | 'stunned'
  | 'unconscious';

/** Ein SRD-Monster; Entfernungen in Fuß wie im Original, deutsche Texte rechnen in Meter um. */
export interface SrdMonsterRow {
  key: string;
  name: Text2;
  text: Text2;
  size: MonsterSizeKey;
  kind: CreatureKind;
  subkind?: 'demon' | 'devil';
  alignment: AlignmentKey;
  ac: number;
  hp: number;
  hitDice: string;
  speed: number;
  move?: {
    burrow?: number;
    climb?: number;
    fly?: number;
    swim?: number;
    /** Kann schweben. */
    hover?: boolean;
  };
  abilities: [number, number, number, number, number, number];
  cr: string;
  bonuses?: Record<string, number>;
  senses?: {
    blindsight?: number;
    darkvision?: number;
    tremorsense?: number;
    truesight?: number;
    /** Jenseits der Blindsicht blind. */
    only?: boolean;
  };
  languages?: Text2;
  portrait: Portrait;
  resist?: DamageType[];
  immune?: DamageType[];
  vulnerable?: DamageType[];
  /** Immun gegen diese Zustände. */
  conditions?: readonly ConditionKey[];
  traits?: readonly (TraitKey | TraitRef | TraitRow)[];
  actions?: readonly (AttackRow | ActionTextRow)[];
}

/** Wiederkehrendes Merkmal mit Werten. */
export const tr = (ref: TraitKey, ...args: string[]): TraitRef => ({ ref, args });

/** Mehrfachangriff: „1× Biss, 2× Klaue.“ (liest `multiattackPlan`). */
export const multi = (de: string, en: string): TraitRow => ({
  name: ['Mehrfachangriff', 'Multiattack'],
  text: [de, en],
});

export const atk = (
  attack: AttackName,
  hit: number,
  damage: AttackRow['damage'],
  options: AttackOptions = {},
): AttackRow => ({ attack, hit, damage, ...options });
