import { formatTerm, parseDice } from './dice';
import { rulesOf, sheetEdition } from './edition';
import { parseClasses, subclassOf } from './levelup';
import type { DndClassKey } from './levelup-data';
import { hasOwnRule } from './own-rules';
import type { Character, SheetItem } from './types';
import { FIGHTING_STYLES, STYLE_KEYS, styleFeats, type FightingStyle } from './fighting-style-keys';

/**
 * Kampfstile (D&D 5e, SRD 5.1). Gewählt im Bogen (`fightingStyle1`, `fightingStyle2`), sobald die
 * Klasse einen Stil hat. Angriff, Schaden und RK rechnen sie von selbst ein (weapons.ts, armor.ts);
 * „Schutz“ bietet der Server als Reaktion an (reactions.ts).
 */

export * from './fighting-style-keys';

export const ARCHERY_BONUS = 2;
export const DUELING_BONUS = 2;
export const DEFENSE_STYLE_AC = 1;
/** Kampf mit großen Waffen: Schadenswürfel bis zu diesem Wert einmal neu würfeln. */
const GREAT_WEAPON_REROLL = 2;

const CLASS_STYLES: Partial<
  Record<DndClassKey, { level: number; styles: readonly FightingStyle[] }>
> = {
  fighter: { level: 1, styles: FIGHTING_STYLES },
  paladin: { level: 2, styles: ['defense', 'dueling', 'greatWeapon', 'protection'] },
  ranger: { level: 2, styles: ['archery', 'defense', 'dueling', 'twoWeapon'] },
};

type Sheet = Pick<Character, 'values'> & { templateId?: string };

/** Kampfstile, die der Bogen wählen darf: je Platz die erlaubten Stile. */
export function styleSlots(c: Sheet): (readonly FightingStyle[])[] {
  if ((c.templateId ?? 'dnd5e') !== 'dnd5e') return [];
  const rule = rulesOf(sheetEdition(c)).fightingStyles;
  const slots = parseClasses(String(c.values['class'] ?? '')).flatMap((part) => {
    const own = part.key && CLASS_STYLES[part.key];
    if (!own || part.level < own.level) return [];
    const styles = rule.any ? FIGHTING_STYLES : own.styles;
    const champion =
      part.key === 'fighter' && part.level >= rule.second && subclassOf(part).kind === 'srd';
    return champion ? [styles, styles] : [styles];
  });
  const own = (['fightingStyle', 'secondStyle'] as const).filter((r) => hasOwnRule(c.values, r));
  return [...slots, ...own.map(() => FIGHTING_STYLES)].slice(0, STYLE_KEYS.length);
}

/** Gewählte Kampfstile, die zur Klasse passen. */
export function fightingStyles(c: Sheet): FightingStyle[] {
  const feats = styleFeats(c.values);
  if (!feats.length && STYLE_KEYS.every((k) => !c.values[k])) return [];
  const slots = styleSlots(c);
  const chosen = slots.flatMap((allowed, i) =>
    allowed.filter((s) => s === c.values[STYLE_KEYS[i]!]),
  );
  // Das Talent setzt das Klassenmerkmal „Kampfstil“ voraus.
  return [...new Set([...chosen, ...(slots.length ? feats : [])])];
}

export const hasStyle = (c: Sheet, style: FightingStyle): boolean =>
  fightingStyles(c).includes(style);

const TWO_HANDED = /zweihändig|two-handed/i;
const VERSATILE = /(?:vielseitig|versatile)\s*\((\d*[wd]\d+)\)/i;
const LIGHT = /\bleicht\b|\blight\b/i;

type Weapon = Pick<SheetItem, 'note' | 'roll' | 'weapon'>;

/** Wird die Waffe zweihändig geführt (vielseitig: Bogen würfelt den großen Würfel)? */
export function twoHanded(it: Weapon): boolean {
  if (TWO_HANDED.test(it.note)) return true;
  const big = VERSATILE.exec(it.note)?.[1]?.toLowerCase().replace('w', 'd');
  return !!big && it.roll.toLowerCase().replace('w', 'd').startsWith(big);
}

export const isLightMelee = (it: Weapon): boolean =>
  !!it.weapon && it.weapon !== 'dex' && LIGHT.test(it.note);

/** Kampf mit großen Waffen: Der Waffenwürfel (erster Würfel) wirft 1 und 2 einmal neu. */
export function greatWeaponDice(roll: string): string {
  const terms = parseDice(roll);
  const at = terms.findIndex((t) => t.type === 'dice');
  return terms
    .map((t, i) =>
      formatTerm(
        i === at && t.type === 'dice' && t.sides > GREAT_WEAPON_REROLL && t.reroll === undefined
          ? { ...t, reroll: GREAT_WEAPON_REROLL }
          : t,
        i === 0,
      ),
    )
    .join('');
}
