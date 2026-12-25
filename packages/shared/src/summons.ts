import type { Combatant } from './combat';
import { crValue } from './compendium';
import { srdKeyOf } from './compendium-edition';
import type { DamageType } from './damage';
import type { Edition } from './edition';
import {
  DRAGON_FORMS,
  INSECT_FORMS,
  OBJECT_FORMS,
  STEED_FORMS,
  isSpiritForm,
  spiritCount,
} from './spirits';

/**
 * Beschwörungen und Begleiter (D&D 5e). Wirkt ein Charakter „Vertrauten finden“, „Tiere
 * beschwören“, „Spirituelle Waffe“ oder (2024) „Reittier finden“ und Verwandtes (spirits.ts), setzt der Server Figuren neben den Wirker, die dem
 * Spieler gehören. Sie verschwinden mit Dauer, Konzentration oder bei 0 TP. Begleiter
 * (Tiergefährte) sind dauerhafte Bögen, die an einem Charakterbogen hängen.
 */

export const SUMMON_KEYS = [
  'findFamiliar',
  'conjureAnimals',
  'spiritualWeapon',
  'findSteed',
  'giantInsect',
  'summonDragon',
  'animateObjects',
] as const;
export type SummonKey = (typeof SUMMON_KEYS)[number];

/** Initiative: eigene (Gruppenwurf) oder direkt nach dem Wirker mit dessen Wert. */
export type SummonInitiative = 'own' | 'caster';

export interface SummonDef {
  level: number;
  /** Dauer in Runden; null = bis entlassen oder 0 TP. */
  rounds: number | null;
  concentration: boolean;
  initiative: SummonInitiative;
  /** Wählbare Kompendium-Einträge oder Wesen aus spirits.ts; leer = Figur ohne Bogen (Waffe). */
  forms: readonly string[];
  /** Wirkzeit Bonusaktion (sonst Aktion). */
  bonus?: boolean;
  /** Verschwindet, wenn der Wirker stirbt. */
  bound?: boolean;
  icon: string;
  /** Erkennung am Zaubernamen (deutsch/englisch). */
  name: RegExp;
}

/** Höchstzahl beschworener Figuren je Abenteuer (Tiere beschwören Grad 9: 32). */
export const MAX_SUMMONS = 64;

/** Höchstzahl Begleiter je Bogen. */
export const MAX_COMPANIONS = 4;

/** Vertraute (SRD); die Listen nennen die IDs von 2014, `formIds` übersetzt sie. */
export const FAMILIAR_FORMS = ['srd-m-owl', 'srd-m-cat', 'srd-m-raven', 'srd-m-bat'] as const;

/** Tiere für „Tiere beschwören“ (HG ≤ 2). */
export const BEAST_FORMS = [
  'srd-m-wolf',
  'srd-m-panther',
  'srd-m-boar',
  'srd-m-giant-rat',
  'srd-m-black-bear',
  'srd-m-dire-wolf',
  'srd-m-brown-bear',
  'srd-m-giant-spider',
] as const;

const COMPANION_FORMS = [...new Set([...BEAST_FORMS, ...FAMILIAR_FORMS])];

/** Dieselben Tiere mit den Werten des Regelstands. */
const FORM_PREFIX: Record<Edition, string> = { '2014': 'srd-m-', '2024': 'srd24-m-' };
const formIds = (edition: Edition, ids: readonly string[]): string[] =>
  ids.map((id) => (isSpiritForm(id) ? id : FORM_PREFIX[edition] + srdKeyOf(id)));

/** Begleiter, die Spieler an ihren Bogen hängen dürfen (SL: jedes Monster). */
export const companionForms = (edition: Edition): string[] => formIds(edition, COMPANION_FORMS);

export const SUMMONS: Readonly<Record<SummonKey, SummonDef>> = {
  findFamiliar: {
    level: 1,
    rounds: null,
    concentration: false,
    initiative: 'own',
    forms: FAMILIAR_FORMS,
    icon: '🦉',
    name: /^(vertrauten finden|vertrauter finden|find familiar)$/,
  },
  conjureAnimals: {
    level: 3,
    rounds: 600,
    concentration: true,
    initiative: 'own',
    forms: BEAST_FORMS,
    icon: '🐺',
    name: /^(tiere beschwören|tiere herbeirufen|conjure animals)$/,
  },
  spiritualWeapon: {
    level: 2,
    rounds: 10,
    concentration: false,
    initiative: 'caster',
    forms: [],
    bonus: true,
    icon: '🗡️',
    name: /^(spirituelle waffe|geistige waffe|spiritual weapon)$/,
  },
  findSteed: {
    level: 2,
    rounds: null,
    concentration: false,
    initiative: 'caster',
    forms: STEED_FORMS,
    bound: true,
    icon: '🐎',
    name: /^(reittier finden|find steed)$/,
  },
  giantInsect: {
    level: 4,
    rounds: 100,
    concentration: true,
    initiative: 'caster',
    forms: INSECT_FORMS,
    icon: '🕷️',
    name: /^(rieseninsekt|giant insect)$/,
  },
  summonDragon: {
    level: 5,
    rounds: 600,
    concentration: true,
    initiative: 'caster',
    forms: DRAGON_FORMS,
    icon: '🐉',
    name: /^(drachen? herbeirufen|drachen beschwören|summon dragon)$/,
  },
  animateObjects: {
    level: 5,
    rounds: 10,
    concentration: true,
    initiative: 'caster',
    forms: OBJECT_FORMS,
    icon: '🪑',
    name: /^(gegenstände beleben|animate objects)$/,
  },
};

/** Markierung an einer beschworenen Figur. Spieler sehen `caster` nie. */
export interface TokenSummon {
  key: SummonKey;
  /** Bogen- bzw. Figuren-ID des Wirkers; null = unbekannt (für Spieler immer). */
  caster: string | null;
  /** Verbleibende Runden (zählen zu Beginn des Wirker-Zugs herunter); null = unbegrenzt. */
  rounds: number | null;
  /** Solange die Figur da ist, ist auch der Wirker gegen diese Schadensart resistent. */
  shares?: DamageType;
}

/** Zaubername ohne Grad-Zusatz („Tiere beschwören (Grad 5)“ → „tiere beschwören“). */
function baseName(name: string): string {
  return name
    .replace(/\(.*?\)/g, '')
    .trim()
    .toLowerCase();
}

/** Abweichungen je Regelstand; null = der Zauber setzt dort keine Figuren. */
const SUMMON_CHANGES: Record<Edition, Partial<Record<SummonKey, Partial<SummonDef> | null>>> = {
  // Werte je Zaubergrad gibt es erst im SRD 5.2.1.
  '2014': { findSteed: null, giantInsect: null, summonDragon: null, animateObjects: null },
  '2024': { conjureAnimals: null, spiritualWeapon: { concentration: true } },
};

/** Setzt der Zauber in diesem Regelstand Figuren? */
export const canSummon = (edition: Edition, key: SummonKey): boolean =>
  SUMMON_CHANGES[edition][key] !== null;

/** Beschwörung mit den Werten des Regelstands. */
export const summonDef = (edition: Edition, key: SummonKey): SummonDef => ({
  ...SUMMONS[key],
  ...SUMMON_CHANGES[edition][key],
  forms: formIds(edition, SUMMONS[key].forms),
});

/** Beschwörung zu einem Zaubernamen, sonst null. */
export function summonForSpell(edition: Edition, name: string): SummonKey | null {
  const n = baseName(name);
  const key = SUMMON_KEYS.find((k) => SUMMONS[k].name.test(n));
  return key && canSummon(edition, key) ? key : null;
}

/** Tiere beschwören: Anzahl je HG (Grundgrad). */
const CONJURE_COUNTS: readonly [number, number][] = [
  [0.25, 8],
  [0.5, 4],
  [1, 2],
  [2, 1],
];

/** Faktor durch höheren Platz: Grad 5 ×2, Grad 7 ×3, Grad 9 ×4. */
function slotFactor(slot: number | null | undefined): number {
  if (!slot || slot < 5) return 1;
  return slot >= 9 ? 4 : slot >= 7 ? 3 : 2;
}

/** Anzahl Figuren einer Beschwörung; 0 = Form zu stark bzw. zu groß. `mod` = Zaubermodifikator. */
export function summonCount(
  key: SummonKey,
  cr: string,
  slot?: number | null,
  spirit?: { form: string; mod: number },
): number {
  if (spirit && isSpiritForm(spirit.form)) return spiritCount(spirit.form, spirit.mod);
  if (key !== 'conjureAnimals') return 1;
  const v = crValue(cr);
  const base = CONJURE_COUNTS.find(([max]) => v <= max)?.[1] ?? 0;
  return base * slotFactor(slot);
}

/** Läuft eine Beschwörung mit dem Kampf ab (höchstens 1 Minute)? */
export function summonEndsWithCombat(s: TokenSummon): boolean {
  return s.rounds !== null && s.rounds <= 10;
}

/** Wem ein Teilnehmer in der Reihenfolge folgt (nur, wenn der im Kampf steht). */
export const leaderIn =
  (list: readonly Combatant[]) =>
  (c: Combatant): Combatant | undefined =>
    c.follows
      ? list.find(
          (p) => p !== c && !p.follows && (p.characterId === c.follows || p.tokenId === c.follows),
        )
      : undefined;

/**
 * Initiative „wie der Wirker“: Folgende Einträge (`follows`) bekommen den Wert ihres Wirkers und
 * stehen direkt hinter ihm. Erwartet eine bereits nach Initiative sortierte Liste.
 */
export function placeFollowers(list: readonly Combatant[]): Combatant[] {
  const leaderOf = leaderIn(list);
  const followers = new Map<string, Combatant[]>();
  const rest: Combatant[] = [];
  for (const c of list) {
    const lead = leaderOf(c);
    if (!lead) {
      rest.push(c);
      continue;
    }
    followers.set(lead.id, [
      ...(followers.get(lead.id) ?? []),
      { ...c, initiative: lead.initiative },
    ]);
  }
  return rest.flatMap((c) => [c, ...(followers.get(c.id) ?? [])]);
}
