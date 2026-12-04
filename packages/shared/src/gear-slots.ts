import type { Character, SheetItem } from './types';
import { fieldNumber } from './sheets';
import { armorOf, type ArmorCategory } from './armor';

/**
 * Shadowdark-Ausrüstungsplätze: Plätze = Stärke-Wert (mindestens 10). Jeder Gegenstand belegt
 * einen Platz je Stück, Rüstung mehr (leicht 1, mittel 2, schwer 3, Schild 1); Pfeile/Bolzen
 * und Schleudersteine teilen sich zu 20 einen Platz, Rationen zu 3. Die ersten 100 Münzen
 * sind frei, danach je angefangene 100 ein Platz. Zählt alle Gegenstände, ob angelegt oder nicht.
 */

export const GEAR_SLOT_TEMPLATES: ReadonlySet<string> = new Set(['shadowdark']);
const SLOTS_MIN = 10;
const FREE_COINS = 100;
const COINS_PER_SLOT = 100;
const ARMOR_SLOTS: Record<ArmorCategory, number> = { light: 1, medium: 2, heavy: 3, shield: 1 };
const STACKS: readonly (readonly [RegExp, number])[] = [
  [/pfeil|bolzen|arrow|bolt|schleuderstein|sling ?stone/i, 20],
  [/ration/i, 3],
];

/** Plätze, die ein Bogen-Gegenstand belegt (Fähigkeiten/Zauber: keine). */
export function itemSlots(it: SheetItem, templateId?: string): number {
  if (it.kind !== 'item') return 0;
  const qty = Math.max(0, Math.floor(it.qty));
  const armor = armorOf(it, templateId);
  if (armor) return qty * ARMOR_SLOTS[armor.category];
  const per = STACKS.find(([re]) => re.test(it.name))?.[1] ?? 1;
  return Math.ceil(qty / per);
}

export interface GearSlots {
  used: number;
  max: number;
  /** Davon Rüstung und Schilde. */
  armor: number;
  /** Davon Münzen über den freien 100. */
  coins: number;
}

type Sheet = Pick<Character, 'templateId' | 'values' | 'items'>;

/** Belegte und verfügbare Ausrüstungsplätze; null = Vorlage ohne Plätze. */
export function gearSlots(c: Sheet): GearSlots | null {
  if (!GEAR_SLOT_TEMPLATES.has(c.templateId)) return null;
  const max = Math.max(SLOTS_MIN, fieldNumber(c.values['str']) ?? SLOTS_MIN);
  const gold = Math.max(0, fieldNumber(c.values['gold']) ?? 0);
  const coins = Math.ceil(Math.max(0, gold - FREE_COINS) / COINS_PER_SLOT);
  let items = 0;
  let armor = 0;
  for (const it of c.items) {
    const n = itemSlots(it, c.templateId);
    items += n;
    if (armorOf(it, c.templateId)) armor += n;
  }
  return { used: items + coins, max, armor, coins };
}
