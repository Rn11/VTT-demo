import { parseDice } from './dice';
import type { Character, SheetItem } from './types';

/**
 * Gaben der Mörk-Borg-Klassen (und Heilmittel), deren Wirkung sich rechnen lässt. Erkannt am Namen
 * des Eintrags (deutsch oder englisch), damit auch ältere Bögen sie haben. Alles andere bleibt Text.
 */

export interface MbGiftRule {
  /** Probe auf eine dieser Fähigkeiten gelingt von selbst. */
  succeed?: readonly string[];
  /** Heilt den Wurf des Eintrags. */
  heal?: true;
  /** Stoppt eine Entzündung. */
  cures?: true;
  /** Wurf des Eintrags zählt zum Schaden eines Treffers. */
  boost?: true;
  /** Ein Treffer richtet nur 1 Schaden an. */
  thick?: true;
  /** Der nächste Moralwurf der Gegner im Kampf ist um so viel schwerer. */
  sermon?: number;
  /** Wunden entzünden sich nicht. */
  immune?: true;
  /** Trägt so viele Dinge zusätzlich. */
  carries?: number;
  /** Nutzungen kommen mit jedem Kampf zurück. */
  perFight?: true;
  /** Vorrat: Eine Nacht füllt ihn nicht auf. */
  consumable?: true;
}

const RULES: readonly (readonly [de: string, en: string, rule: MbGiftRule])[] = [
  ['Der gerissene Strick', 'The snapped rope', { succeed: ['strength', 'agility'] }],
  ['Schweigegelübde', 'Vow of silence', { succeed: ['presence'] }],
  ['Haltung bewahren', 'Keep countenance', { succeed: ['presence', 'toughness'] }],
  ['Glas mit Grabmaden', 'Jar of grave maggots', { heal: true, cures: true, consumable: true }],
  ['Namenlose Wurst', 'Nameless sausage', { heal: true, consumable: true }],
  ['Bitterwurz', 'Bitterroot', { heal: true, consumable: true }],
  ['Wundsalbe', 'Wound salve', { heal: true, cures: true, consumable: true }],
  ['Aus dem Rücken', 'From behind', { boost: true }],
  ['Krötenschleim', 'Toad slime', { boost: true, consumable: true }],
  ['Schlafmohnpfeife', 'Poppy pipe', { consumable: true }],
  ['Schwarzer Sud', 'Black brew', { consumable: true }],
  ['Brandöl', 'Fire oil', { consumable: true }],
  ['Dicke Haut', 'Thick hide', { thick: true, perFight: true }],
  ['Blutrausch', 'Blood frenzy', { perFight: true }],
  ['Brandbibel', 'Scorched bible', { sermon: 2 }],
  ['Seuchenfest', 'Plague-proof', { immune: true }],
  ['Treuer Knappe', 'Loyal squire', { carries: 8 }],
];
const BY_NAME: ReadonlyMap<string, MbGiftRule> = new Map(
  RULES.flatMap(([de, en, rule]) => [
    [de.toLowerCase(), rule] as const,
    [en.toLowerCase(), rule] as const,
  ]),
);
export const MB_GIFT_NAMES: readonly (readonly [string, string])[] = RULES.map(([de, en]) => [
  de,
  en,
]);

type Sheet = Pick<Character, 'templateId' | 'items'>;

const NO_RULE: MbGiftRule = {};
export const mbGiftRule = (
  c: Pick<Character, 'templateId'>,
  it: Pick<SheetItem, 'name'>,
): MbGiftRule =>
  (c.templateId === 'morkborg' && BY_NAME.get(it.name.trim().toLowerCase())) || NO_RULE;

const rollable = (it: SheetItem): boolean => {
  try {
    return parseDice(it.roll).some((x) => x.type === 'dice');
  } catch {
    // Freitext statt Würfeln: hat keine Wirkung.
    return false;
  }
};

/** Noch da, noch Nutzungen übrig und (Heilung, Schaden) mit Würfeln. */
export function mbGiftReady(c: Pick<Character, 'templateId'>, it: SheetItem): boolean {
  const rule = mbGiftRule(c, it);
  return it.qty > 0 && it.uses !== 0 && (!(rule.heal || rule.boost) || rollable(it));
}

/** Einsetzbare Gaben mit dieser Wirkung, jeder Name einmal. */
export const mbGiftsWith = (c: Sheet, effect: keyof MbGiftRule): SheetItem[] =>
  c.items
    .filter((it) => mbGiftRule(c, it)[effect] !== undefined && mbGiftReady(c, it))
    .filter((it, i, all) => all.findIndex((x) => x.name === it.name) === i);

/** Gaben, mit denen eine Probe auf dieses Feld von selbst gelingt. */
export const mbSureGifts = (c: Sheet, field: string): SheetItem[] =>
  mbGiftsWith(c, 'succeed').filter((it) => mbGiftRule(c, it).succeed!.includes(field));

/** Eine Nutzung abbuchen; Einträge ohne Zähler bleiben. */
export function spendMbGift(items: readonly SheetItem[], name: string): SheetItem[] {
  const at = items.findIndex((it) => it.name === name && it.qty > 0 && it.uses !== 0);
  return items.map((it, i) =>
    i === at && it.uses !== null ? { ...it, uses: Math.max(0, it.uses - 1) } : it,
  );
}

/** Kampfbeginn: Gaben „einmal je Kampf“ sind wieder da; null = nichts zu ändern. */
export function refreshFightGifts(c: Sheet): SheetItem[] | null {
  const spent = (it: SheetItem) =>
    !!mbGiftRule(c, it).perFight && it.usesMax !== null && it.uses !== it.usesMax;
  return c.items.some(spent)
    ? c.items.map((it) => (spent(it) ? { ...it, uses: it.usesMax } : it))
    : null;
}
