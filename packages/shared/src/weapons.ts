import { parseDice } from './dice';
import { abilityModifier, signed } from './sheets';
import type { Character, QuickRoll, SheetItem, WeaponAbility } from './types';

/**
 * Waffenangriffe aus dem Inventar: Angriffswurf W20 + Attributsmodifikator (+ Übungsbonus
 * in D&D 5e), Schaden = Waffenwürfel + Modifikator. Nur Bögen mit Attributsmodifikatoren.
 */

/** Spielsysteme/Vorlagen mit Waffenangriffen und ob der Übungsbonus (`prof`) zählt. */
export const WEAPON_TEMPLATES: Record<string, { prof: boolean }> = {
  dnd5e: { prof: true },
  shadowdark: { prof: false },
};

/** Waffenart aus der Kurzinfo eines Kompendium-Gegenstands (deutsch oder englisch). */
export function weaponAbilityFromMeta(meta: string): WeaponAbility | undefined {
  // Magische Waffen würfeln meist Zusatzschaden (Flammenzunge 2W6 Feuer), keine Waffenwürfel.
  if (/magisch|magic/i.test(meta)) return undefined;
  if (/finesse/i.test(meta)) return 'finesse';
  if (/fernkampf|ranged/i.test(meta)) return 'dex';
  if (/waffe|weapon/i.test(meta)) return 'str';
  return undefined;
}

function num(v: unknown): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

/** Attributsmodifikator; leeres Attribut zählt als 10 (Modifikator 0). */
const mod = (values: Character['values'], key: string): number =>
  abilityModifier(num(values[key]) ?? 10);

export interface WeaponAttack {
  /** Angriffswurf, z. B. `d20+5`. */
  attack: string;
  /** Schadenswurf, z. B. `1d8+3`. */
  damage: string;
  bonus: number;
}

/** Angriff einer Waffe auf diesem Bogen; null = keine Waffe, kein gültiger Wurf oder Vorlage ohne Angriffe. */
export function weaponAttack(
  c: Pick<Character, 'templateId' | 'values'>,
  it: SheetItem,
): WeaponAttack | null {
  const tpl = WEAPON_TEMPLATES[c.templateId];
  if (!tpl || it.kind !== 'item' || !it.weapon || !it.roll) return null;
  try {
    if (!parseDice(it.roll).some((t) => t.type === 'dice')) return null;
  } catch {
    return null;
  }
  const m =
    it.weapon === 'finesse'
      ? Math.max(mod(c.values, 'str'), mod(c.values, 'dex'))
      : mod(c.values, it.weapon);
  const bonus = m + (tpl.prof ? (num(c.values['prof']) ?? 0) : 0);
  const damage = m === 0 ? it.roll : `${it.roll}${signed(m)}`;
  return { attack: `d20${signed(bonus)}`, damage, bonus };
}

/** Angriffspaare („Langschwert“, „Langschwert ⚔“) aller Waffen im Inventar (ohne Anzahl 0). */
export function weaponQuickRolls(
  c: Pick<Character, 'templateId' | 'values' | 'items'>,
): QuickRoll[] {
  return c.items.flatMap((it) => {
    const a = it.qty > 0 ? weaponAttack(c, it) : null;
    return a
      ? [
          { label: it.name, expression: a.attack, ...(it.onHit ? { onHit: it.onHit } : {}) },
          { label: `${it.name} ⚔`, expression: a.damage },
        ]
      : [];
  });
}

/** Schnellwürfe eines Bogens: erst Waffenangriffe, dann eigene Schnellwürfe. */
export function characterQuickRolls(
  c: Pick<Character, 'templateId' | 'values' | 'items' | 'quickRolls'>,
): QuickRoll[] {
  const weapons = weaponQuickRolls(c);
  return weapons.length ? [...weapons, ...c.quickRolls] : c.quickRolls;
}
