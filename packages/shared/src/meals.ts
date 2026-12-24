import { z } from 'zod';
import { rollDice, type Rng } from './dice';
import { rulesOf, type Edition } from './edition';
import { exhaustionLevel, EXHAUSTION_DEAD } from './exhaustion';
import { timeParts } from './gametime';
import { PARTY_ITEMS_MAX, PARTY_QTY_MAX, type PartyItem } from './party';
import { MEAL_DAY_KEY } from './prep-flags';
import { eatRations, isRation, packDays, rationDays } from './supplies';
import { abilityModifier, fieldNumber } from './sheets';
import type { Character, SheetItem } from './types';

/**
 * Mahlzeiten und Hunger. Jeder Spielercharakter isst je Spieltag eine Ration: erst Gejagtes, dann
 * aus dem eigenen Bogen, dann aus dem Gruppeninventar. Der Bogen merkt sich den letzten
 * abgerechneten Tag (`mealDay`) und die Tage ohne Essen (`hungerDays`), damit Reise und Tageswechsel
 * denselben Tag nie doppelt zählen.
 *
 * Folgen: D&D 5e nach SRD 5.1 (nach 3 + KO-Modifikator Tagen je Tag eine Stufe Erschöpfung; Regelstand
 * 2024: ab dem fünften), Mörk Borg ab dem dritten Tag 1W4 TP, Call of Cthulhu und Delta Green ab dem vierten Tag je Tag eine
 * Konstitutionsprobe gegen 1W3 TP (Hausregel). Hungrig bringt die Rast in Shadowdark und Mörk Borg
 * keine Erholung und baut in D&D 5e keine Erschöpfung ab.
 */
type Values = Character['values'];
type Sheet = Pick<Character, 'templateId' | 'values'>;

export const mealMessages = [
  /**
   * Hungernder isst eine Ration aus seinem Bogen oder dem Gruppeninventar (Spieler nur eigene
   * Charaktere). Die SL macht auch ohne Ration satt.
   */
  z.object({ type: z.literal('food.eat'), characterId: z.string().min(1).max(64) }),
] as const;

/** Längere Zeitsprünge sind Zwischenzeit: Niemand zählt Rationen. */
export const MEALS_MAX_DAYS = 7;
/** Name neuer Rationen (gejagt, gesammelt); so heißen sie auch im Kompendium. */
const RATION_NAME = 'Rationen (1 Tag)';

/** Wer isst: lebende Charaktere der Spieler; in fremder Gestalt sorgt jeder für sich selbst. */
export const canEat = (
  c: Pick<Character, 'ownerPlayerId' | 'companionOf' | 'conditions' | 'form'>,
): boolean =>
  c.ownerPlayerId !== null && !c.companionOf && !c.conditions.includes('dead') && !c.form;

/** Tage von `from` bis `to` (einschließlich), für die noch nichts gegessen wurde. */
export function unpaidDays(values: Readonly<Values>, from: number, to: number): number {
  const paid = fieldNumber(values[MEAL_DAY_KEY]) ?? 0;
  // Abgerechnet bis in die Zukunft: Die Uhr wurde seither zurückgestellt.
  const first = paid <= from ? Math.max(from, paid + 1) : from;
  return Math.max(0, to - first + 1);
}

/** Erster und letzter Tag einer Reise, auch angebrochene. */
export const travelDays = (now: number, seconds: number): { from: number; to: number } => ({
  from: timeParts(now).day,
  to: timeParts(now + Math.max(0, seconds - 1)).day,
});

/** Reihum je einen Tag verteilen, bis nichts mehr da ist oder alle satt sind. */
function share(total: number, needs: readonly number[]): number[] {
  const got = needs.map(() => 0);
  let left = total;
  while (left > 0 && got.some((n, i) => n < needs[i]!))
    for (let i = 0; i < got.length && left > 0; i++)
      if (got[i]! < needs[i]!) {
        got[i]! += 1;
        left -= 1;
      }
  return got;
}

const sum = (list: readonly number[]): number => list.reduce((a, b) => a + b, 0);

export interface Diner {
  id: string;
  items: readonly SheetItem[];
  /** Tage, für die er essen muss. */
  days: number;
}

export interface Meals {
  diners: { id: string; items: SheetItem[]; days: number; missing: number }[];
  stash: PartyItem[];
  /** Tage, die das Gruppeninventar gestellt hat. */
  shared: number;
}

/** Übrige Jagdbeute ins Gruppeninventar legen; ist es voll, verdirbt sie. */
function store(stash: readonly PartyItem[], days: number, newId: () => string): PartyItem[] {
  if (days <= 0) return [...stash];
  const at = stash.findIndex((it) => isRation(it) && packDays(it) === 1 && !it.stats);
  if (at >= 0)
    return stash.map((it, i) =>
      i === at ? { ...it, qty: Math.min(PARTY_QTY_MAX, it.qty + days) } : it,
    );
  if (stash.length >= PARTY_ITEMS_MAX) return [...stash];
  return [...stash, { id: newId(), name: RATION_NAME, qty: days, note: '' }];
}

/** Alle essen gemeinsam; `found` = unterwegs gefundene Tagesrationen. */
export function serveMeals(
  diners: readonly Diner[],
  stash: readonly PartyItem[],
  found: number,
  newId: () => string,
): Meals {
  const fresh = share(
    found,
    diners.map((d) => d.days),
  );
  const own = diners.map((d, i) => eatRations(d.items, d.days - fresh[i]!));
  const lent = share(
    rationDays(stash),
    own.map((x) => x.missing),
  );
  const shared = sum(lent);
  const eaten = eatRations(stash, shared, PARTY_ITEMS_MAX);
  const names = new Map(stash.map((it) => [it.id, it.name]));
  const seen = new Set<string>();
  // Der Rest eines angebrochenen Päckchens ist ein eigener Eintrag und braucht eine eigene ID.
  const left = eaten.items
    .filter((it) => it.qty > 0)
    .map((it) => {
      const opened = seen.has(it.id) || names.get(it.id) !== it.name;
      seen.add(it.id);
      return opened ? { ...it, id: newId() } : it;
    });
  return {
    diners: diners.map((d, i) => ({
      id: d.id,
      days: d.days,
      items: own[i]!.items,
      missing: own[i]!.missing - lent[i]!,
    })),
    stash: store(left, found - sum(fresh), newId),
    shared,
  };
}

/** Gruppeninventar vor und nach einer Mahlzeit, nur die geänderten Einträge. */
export interface StashStep {
  before: PartyItem[];
  after: PartyItem[];
}

export function stashStep(
  before: readonly PartyItem[],
  after: readonly PartyItem[],
): StashStep | null {
  const changed = (list: readonly PartyItem[], other: readonly PartyItem[]) =>
    list.filter((it) => other.find((x) => x.id === it.id)?.qty !== it.qty);
  const step = { before: changed(before, after), after: changed(after, before) };
  return step.before.length + step.after.length > 0 ? step : null;
}

/** Mahlzeit zurücknehmen: nur ihre Stückzahlen; was seither dazukam oder wegging, bleibt so. */
export function restoreStash(now: readonly PartyItem[], step: StashStep): PartyItem[] {
  const qty = (list: readonly PartyItem[], id: string) => list.find((x) => x.id === id)?.qty ?? 0;
  const delta = (id: string) => qty(step.before, id) - qty(step.after, id);
  const kept = now.map((it) => ({ ...it, qty: Math.min(PARTY_QTY_MAX, it.qty + delta(it.id)) }));
  const back = step.before
    .filter((it) => !now.some((x) => x.id === it.id))
    .map((it) => ({ ...it, qty: delta(it.id) }));
  return [...kept, ...back].filter((it) => it.qty > 0);
}

/** Tage ohne Essen nach der Mahlzeit: Wer an einem Tag isst, fängt von vorn an. */
export const hungerAfter = (before: number, days: number, missing: number): number =>
  missing < days ? missing : before + missing;

const MB_LIMIT = 2;
const PERCENT_LIMIT = 3;
const PERCENT_TEMPLATES: ReadonlySet<string> = new Set(['coc7', 'deltagreen']);
const DND_BASE_LIMIT = 3;

/** So viele Tage hält er ohne Folgen durch; null = das System kennt keine. */
export function hungerLimit(edition: Edition, c: Sheet): number | null {
  if (c.templateId === 'dnd5e')
    return (
      rulesOf(edition).hungerDays ??
      Math.max(1, DND_BASE_LIMIT + abilityModifier(fieldNumber(c.values['con']) ?? 10))
    );
  if (c.templateId === 'morkborg') return MB_LIMIT;
  return PERCENT_TEMPLATES.has(c.templateId) ? PERCENT_LIMIT : null;
}

export interface HungerToll {
  exhaustion: number;
  damage: number;
}

const conTarget = (c: Sheet): number => {
  const con = fieldNumber(c.values['con']) ?? 0;
  return c.templateId === 'deltagreen' ? con * 5 : con;
};

/** Folgen der Hungertage `before` + 1 bis `after`. */
export function hungerToll(
  edition: Edition,
  c: Sheet,
  before: number,
  after: number,
  rng: Rng,
): HungerToll {
  const limit = hungerLimit(edition, c);
  const over = limit === null ? 0 : Math.max(0, after - Math.max(before, limit));
  if (over === 0) return { exhaustion: 0, damage: 0 };
  if (c.templateId === 'dnd5e')
    return { exhaustion: Math.min(over, EXHAUSTION_DEAD - exhaustionLevel(c.values)), damage: 0 };
  const hp = Math.max(0, fieldNumber(c.values['hp']) ?? 0);
  let damage = 0;
  // Wer zusammenbricht, verliert durch Hunger nichts mehr; über sein Ende entscheiden die Regeln.
  for (let day = 0; day < over && damage < hp; day++) {
    if (c.templateId === 'morkborg') damage += rng(4);
    else if (rollDice('d100', rng).total > conTarget(c)) damage += rng(3);
  }
  return { exhaustion: 0, damage: Math.min(hp, damage) };
}
