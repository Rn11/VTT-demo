import { randomInt } from 'node:crypto';
import {
  EXHAUSTION_DEAD,
  HUNGER_KEY,
  MEALS_MAX_DAYS,
  MEAL_DAY_KEY,
  canEat,
  exhaustionHpClamp,
  exhaustionLevel,
  hungerAfter,
  hungerDays,
  hungerToll,
  partyMembers,
  serveMeals,
  timeParts,
  unpaidDays,
  type Character,
  type ClientMessage,
  type PartyStash,
  type Rng,
} from '@vtt/shared';
import { ActionError } from './actions';
import type { ConditionCtx } from './conditions';
import { newId, tx } from './db';
import { exhaustionDeath } from './deathsave';
import { dropFallenSummons } from './summons';
import { loadTime } from './gametime';
import { sheetNumber, syncTokensFromSheet } from './hplink';
import { mbAfterHp } from './mbBroken';
import { loadParty } from './party';
import { getOne, toCharacter, editionOf } from './repo';
import { announce, writeValues } from './sdDying';
import type { Viewer } from './visibility';
import { woundAfterHp } from './wounds';
import { absentIds, owns } from './standIn';

/**
 * Mahlzeiten und Hunger auf dem Server (Regeln: shared/meals.ts). Reisen rechnen über march.ts ab,
 * der Tageswechsel über `mealsOverNight`; beide enden in `payMeals`.
 */

export type FoodMessage = Extract<ClientMessage, { type: 'food.eat' }>;

/** Offene Tage eines Charakters; danach ist bis `until` abgerechnet. */
export interface MealBill {
  characterId: string;
  days: number;
  until: number;
}

const serverRng: Rng = (sides) => randomInt(1, sides + 1);

const load = (ctx: ConditionCtx, id: string): Character | null =>
  getOne(ctx.db, 'characters', toCharacter, id, ctx.advId);

/** Stufen Erschöpfung dazu, samt gekappten TP und Tod auf Stufe 6. */
export function tire(ctx: ConditionCtx, id: string, levels: number): void {
  const c = load(ctx, id);
  if (!c) return;
  const exhaustion = Math.min(EXHAUSTION_DEAD, exhaustionLevel(c.values) + levels);
  const values = { ...c.values, exhaustion };
  writeValues(ctx, id, { exhaustion, ...exhaustionHpClamp(editionOf(ctx), values) });
  syncTokensFromSheet(ctx, id);
  exhaustionDeath(ctx, c, load(ctx, id) ?? c);
  dropFallenSummons(ctx);
}

/** Hunger kostet TP: Folgen wie bei anderem Schaden (Wunden, Zerbrochen). */
function weaken(ctx: ConditionCtx, id: string, damage: number, rng: Rng): void {
  const before = sheetNumber(load(ctx, id)?.values['hp']);
  if (before === null) return;
  writeValues(ctx, id, { hp: before - damage });
  woundAfterHp(ctx, id, before, damage, rng);
  mbAfterHp(ctx, id, before, damage, rng);
  syncTokensFromSheet(ctx, id);
}

function starve(ctx: ConditionCtx, c: Character, missing: number, before: number, rng: Rng): void {
  const days = hungerDays(c.values);
  announce(ctx, c, 'logHungry', `bleibt ${missing} Tag(e) ohne Essen.`, { n: missing });
  const toll = hungerToll(editionOf(ctx), c, before, days, rng);
  if (toll.exhaustion > 0) {
    const n = toll.exhaustion;
    announce(ctx, c, 'logHungerTired', `hungert seit ${days} Tagen: Erschöpfung +${n}.`, {
      days,
      n,
    });
    tire(ctx, c.id, n);
  }
  if (toll.damage > 0) {
    const n = toll.damage;
    announce(ctx, c, 'logHungerHurt', `hungert seit ${days} Tagen und verliert ${n} TP.`, {
      days,
      n,
    });
    weaken(ctx, c.id, n, rng);
  }
}

type Plate = Pick<Character, 'id' | 'items' | 'values'>;

/**
 * Bögen und Gruppeninventar (null = unverändert) gemeinsam speichern. Ohne Größengrenze: Ein
 * randvoller Bogen darf den Tageswechsel nicht für alle aufhalten, dazu kommen nur wenige Zeichen.
 */
function saveMeals(ctx: ConditionCtx, plates: readonly Plate[], party: PartyStash | null): void {
  const { db, rooms, advId } = ctx;
  tx(db, () => {
    const stmt = db.prepare('UPDATE characters SET data = ?, items = ? WHERE id = ?');
    for (const p of plates) stmt.run(JSON.stringify(p.values), JSON.stringify(p.items), p.id);
    if (party)
      db.prepare('UPDATE adventures SET party = ? WHERE id = ?').run(JSON.stringify(party), advId);
  });
  for (const { id } of plates) {
    const c = load(ctx, id);
    if (c) rooms.broadcastEntity(advId, 'character', c);
  }
  if (party) rooms.broadcastParty(advId, party);
}

/** Alle offenen Tage gemeinsam essen, dann den Hunger der Leerausgegangenen verbuchen. */
export function payMeals(
  ctx: ConditionCtx,
  bills: readonly MealBill[],
  found = 0,
  rng: Rng = serverRng,
): void {
  const open = bills.flatMap((bill) => {
    const c = load(ctx, bill.characterId);
    return c && canEat(c) ? [{ c, bill }] : [];
  });
  if (open.length === 0 && found === 0) return;
  const party = loadParty(ctx.db, ctx.advId);
  const meals = serveMeals(
    open.map(({ c, bill }) => ({ id: c.id, items: c.items, days: bill.days })),
    party.items,
    found,
    newId,
  );
  const plates = open.map(({ c, bill }, i) => {
    const { items, missing } = meals.diners[i]!;
    const before = hungerDays(c.values);
    const hunger = hungerAfter(before, bill.days, missing);
    const { [HUNGER_KEY]: _hunger, ...rest } = c.values;
    const values = {
      ...rest,
      [MEAL_DAY_KEY]: bill.until,
      ...(hunger > 0 ? { [HUNGER_KEY]: hunger } : {}),
    };
    // Vor dieser Reihe Hungertage lag eine Mahlzeit: Sie zählt von vorn.
    return {
      id: c.id,
      items,
      values,
      missing,
      before: missing < bill.days ? 0 : before,
    };
  });
  const stashed = meals.shared > 0 || found > 0;
  saveMeals(ctx, plates, stashed ? { ...party, items: meals.stash } : null);
  if (meals.shared > 0)
    ctx.post({
      kind: 'system',
      text: `Die Gruppe isst ${meals.shared} Tagesration(en) aus dem Gruppeninventar.`,
      i18n: { key: 'logMealsShared', params: { n: meals.shared } },
      roll: null,
      hidden: false,
      characterName: null,
      target: null,
    });
  for (const p of plates) {
    const c = p.missing > 0 && load(ctx, p.id);
    if (c) starve(ctx, c, p.missing, p.before, rng);
  }
}

/** Wer heute nicht dabei ist, isst auch nicht mit (und hungert nicht). */
const heroes = (ctx: ConditionCtx): Character[] => {
  const absent = absentIds(ctx.db, ctx.advId);
  return partyMembers(
    (
      ctx.db.prepare('SELECT * FROM characters WHERE adventure_id = ?').all(ctx.advId) as Record<
        string,
        unknown
      >[]
    ).map(toCharacter),
  ).filter((c) => canEat(c) && !absent.has(c.ownerPlayerId ?? ''));
};

/** Mahlzeiten einer Reise: Rechnungen der Reisenden und was sie unterwegs fanden. */
export interface TripMeals {
  food: readonly MealBill[];
  found: number;
}

/**
 * Zeit zwischen `before` und `after` (Spielzeit) ist vergangen: Reisende und, wenn der Tageswechsel
 * zählt (`daily`), alle übrigen essen gemeinsam, damit das Gruppeninventar gerecht reicht.
 */
export function mealsOverTime(
  ctx: ConditionCtx,
  before: number,
  after: number,
  daily: boolean,
  trip: TripMeals = { food: [], found: 0 },
): void {
  const from = timeParts(before).day;
  const to = timeParts(after).day - 1;
  const away = new Set(trip.food.map((b) => b.characterId));
  const list = daily && to >= from ? heroes(ctx).filter((c) => !away.has(c.id)) : [];
  const counted = to - from + 1 <= MEALS_MAX_DAYS;
  const home = counted
    ? list
        .map((c) => ({ characterId: c.id, days: unpaidDays(c.values, from, to), until: to }))
        .filter((b) => b.days > 0)
    : [];
  payMeals(ctx, [...trip.food, ...home], trip.found);
  if (counted) return;
  for (const c of list) if (hungerDays(c.values) > 0) writeValues(ctx, c.id, { [HUNGER_KEY]: 0 });
  if (list.length === 0) return;
  ctx.post({
    kind: 'system',
    text: `Mehr als ${MEALS_MAX_DAYS} Tage Zwischenzeit: Die Vorräte bleiben unangetastet, niemand hungert.`,
    i18n: { key: 'logMealsSkipped', params: { n: MEALS_MAX_DAYS } },
    roll: null,
    hidden: true,
    characterName: null,
    target: null,
  });
}

/** `food.eat`: Hungernder isst sich satt. */
export function handleFood(
  ctx: ConditionCtx & { viewer: Viewer },
  { characterId }: FoodMessage,
): void {
  const c = load(ctx, characterId);
  const { viewer } = ctx;
  const isGm = viewer.role === 'gm';
  if (!c || (viewer.role !== 'gm' && !owns(viewer, c.ownerPlayerId)))
    throw new ActionError('notFound', { what: 'character' });
  if (hungerDays(c.values) === 0 || c.form || (!isGm && !canEat(c)))
    throw new ActionError('notHungry', { name: c.name });
  const party = loadParty(ctx.db, ctx.advId);
  const meals = serveMeals([{ id: c.id, items: c.items, days: 1 }], party.items, 0, newId);
  const { items, missing } = meals.diners[0]!;
  if (missing > 0 && !isGm) throw new ActionError('noRations');
  const { [HUNGER_KEY]: _hunger, ...rest } = c.values;
  // Damit ist auch heute abgerechnet.
  const values = { ...rest, [MEAL_DAY_KEY]: timeParts(loadTime(ctx).seconds).day };
  const stash = meals.shared > 0 ? { ...party, items: meals.stash } : null;
  saveMeals(ctx, [{ id: c.id, items, values }], stash);
  announce(ctx, c, 'logAte', 'isst sich satt.');
}
