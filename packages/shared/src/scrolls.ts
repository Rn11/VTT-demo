import { z } from 'zod';
import { applyAdvantage, type Advantage } from './dice';
import type { Edition } from './edition';
import { exhaustionLevel, exhaustionMode, exhaustionTerm } from './exhaustion';
import { handShape } from './hand-schema';
import { itemSpellEntry, itemSpellLevel } from './item-spells';
import { maxSlotLevel, parseClasses } from './levelup';
import { magicValues } from './magic';
import { spellcastingModifier } from './reactions';
import { findSdSpell, SHADOWDARK_TEMPLATE } from './sd-magic';
import { signed } from './sheets';
import type { Character, ItemSpell, SheetItem } from './types';
import { spellSlots } from './uses';

/**
 * Schriftrollen lesen. D&D 5e (SRD): Ist der Zauber höher als alles, was der Bogen selbst wirken
 * kann, braucht es erst eine Probe auf das Zauberattribut gegen SG 10 + Grad; misslingt sie, ist
 * die Rolle verloren. Shadowdark: Jede Rolle verlangt die Zauberprobe und zerfällt danach.
 */

const SCROLL_DC_BASE = 10;
const SCROLL_NAME = /schriftrolle|\bscroll\b(?! case)/i;

type Sheet = Pick<Character, 'templateId' | 'values' | 'items'>;
/** Ohne Besitzer (NSC) entscheidet die SL, was ihre Figuren lesen können. */
type Reader = Sheet & { ownerPlayerId?: string | null };

/** Der eine Zauber einer Schriftrolle; null = etwas anderes (Stab, Trank, nur Text). */
export function scrollSpell(it: SheetItem): ItemSpell | null {
  const only = it.spells?.length === 1 ? it.spells[0]! : null;
  return it.kind === 'item' && it.uses === null && SCROLL_NAME.test(it.name) ? only : null;
}

/** Höchster Grad, den der Bogen selbst wirken kann: aus Zauberplätzen oder Klasse und Stufe. */
export function highestCastable(edition: Edition, c: Sheet): number {
  const slots = spellSlots(c.values).map((s) => s.level);
  const classes = parseClasses(String(c.values['class'] ?? '')).map((p) =>
    p.key ? maxSlotLevel(edition, p.key, p.level) : 0,
  );
  return Math.max(0, ...slots, ...classes);
}

export interface ScrollCheck {
  spell: ItemSpell;
  level: number;
  dc: number;
  expression: string;
}

/** Probe, die vor dem Wirken dieser Rolle noch fehlt; null = keine nötig oder schon gelungen. */
export function scrollCheck(
  edition: Edition,
  c: Reader,
  it: SheetItem,
  mode: Advantage = 'normal',
): ScrollCheck | null {
  const spell = c.templateId === 'dnd5e' && c.ownerPlayerId ? scrollSpell(it) : null;
  if (!spell || it.read) return null;
  const level = itemSpellLevel(spell);
  if (level < 1 || level <= highestCastable(edition, c)) return null;
  const values = magicValues(c);
  const mod = spellcastingModifier(values);
  const tired = exhaustionLevel(values);
  const effective = exhaustionMode(edition, mode, tired, 'check');
  return {
    spell,
    level,
    dc: SCROLL_DC_BASE + level,
    expression:
      applyAdvantage(mod ? `1d20${signed(mod)}` : '1d20', effective) +
      exhaustionTerm(edition, tired),
  };
}

/**
 * Vorrätige Rolle dieses Namens mit diesem Zauber (gleich benannte können verschiedene tragen):
 * lieber eine, die sich gleich wirken lässt.
 */
export function findScroll(
  c: Pick<Character, 'items'>,
  name: string,
  spell: string,
): SheetItem | null {
  const same = c.items.filter(
    (it) => it.name === name && it.qty > 0 && scrollSpell(it)?.name === spell,
  );
  return same.find((it) => it.read) ?? same[0] ?? null;
}

const withoutRead = ({ read: _read, ...it }: SheetItem): SheetItem => it;

/** Gelungene Probe merken: gilt für ein Stück, bis es gewirkt ist oder zur nächsten Rast. */
export const markRead = (it: SheetItem): SheetItem => ({ ...it, read: true });
export const forgetRead = (it: SheetItem): SheetItem => (it.read ? withoutRead(it) : it);
/** Ein Stück verbraucht. */
export const spendScroll = (it: SheetItem): SheetItem => ({
  ...forgetRead(it),
  qty: Math.max(0, it.qty - 1),
});

/** Schriftrolle mit Zauber auf einem Shadowdark-Bogen? */
export const isSdScroll = (c: Pick<Character, 'templateId'>, it: SheetItem): boolean =>
  c.templateId === SHADOWDARK_TEMPLATE && (scrollSpell(it)?.level ?? 0) >= 1;

/** Zauber der Rolle als Bogenzeile („Feuerball (Schriftrolle)“). */
export const sdScrollEntry = (it: SheetItem): SheetItem => itemSpellEntry(it, scrollSpell(it)!);

/** Gehaltener Shadowdark-Zauber, auch aus einer (schon zerfallenen) Rolle. */
export function heldSdSpell(
  c: Pick<Character, 'templateId' | 'items'>,
  name: string,
): SheetItem | null {
  const scrolls = c.items.filter((it) => isSdScroll(c, it)).map(sdScrollEntry);
  return findSdSpell(c, name) ?? scrolls.find((it) => it.name === name) ?? null;
}

export const scrollMessages = [
  /** D&D 5e: Schriftrolle zu hohen Grades entziffern; der Server rechnet Bonus und SG. */
  z.object({
    type: z.literal('scroll.read'),
    as: z.string().min(1).max(64),
    item: z.string().min(1).max(80),
    /** Zauber der Rolle. */
    spell: z.string().min(1).max(80),
    hidden: z.boolean().optional(),
    advantage: z.enum(['advantage', 'normal', 'disadvantage']).optional(),
    ...handShape,
  }),
] as const;
