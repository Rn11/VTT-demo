import { describe, expect, it } from 'vitest';
import {
  CAMP_SECONDS,
  DAY,
  DEFAULT_TRAVEL,
  HOUR,
  bestGuide,
  cellCenter,
  cellSpec,
  eatRations,
  guideRoll,
  legInto,
  logMarch,
  lostRisks,
  marchProblem,
  marchedSince,
  mealDays,
  planMarch,
  planTravel,
  rationDays,
  travelSchema,
  type Character,
  type SheetItem,
  type Travel,
  type TravelLeg,
} from '../src';

const scene = {
  gridSize: 60,
  gridType: 'hex' as const,
  gridOffsetX: 13,
  gridOffsetY: 7,
  gridDistance: 9,
  gridUnit: 'km',
};
const spec = cellSpec(scene);
const at = (a: number, b = 0) => cellCenter({ a, b }, spec);
/** Je Feld 2 Std. */
const legs = (n: number): TravelLeg[] => planTravel(scene, at(0), [at(n)]);
const travel = (patch: Partial<Travel>): Travel => ({ ...DEFAULT_TRAVEL, ...patch });
const START = 8 * HOUR;

describe('Zwischenziele', () => {
  it('der Weg führt über alle Ziele, jedes Feld einmal', () => {
    const way = planTravel(scene, at(0), [at(2), at(2, 2), at(2, 2)]);
    expect(way.map((l) => l.cell)).toEqual([
      { a: 1, b: 0 },
      { a: 2, b: 0 },
      { a: 2, b: 1 },
      { a: 2, b: 2 },
    ]);
  });
});

describe('Tagesmarsch', () => {
  it('zählt ohne Einstellung nichts mit', () => {
    expect(planMarch(DEFAULT_TRAVEL, legs(10), 0)).toMatchObject({
      camps: 0,
      seconds: 20 * HOUR,
      dcs: [],
    });
  });

  it('lagert erst, wenn nach 8 Stunden noch Weg übrig ist', () => {
    const camp = travel({ march: 'camp' });
    expect(planMarch(camp, legs(4), 0)).toMatchObject({ camps: 0, marched: 8 * HOUR });
    expect(planMarch(camp, legs(5), 0)).toMatchObject({
      camps: 1,
      seconds: 10 * HOUR + CAMP_SECONDS,
      marched: 2 * HOUR,
    });
    expect(planMarch(camp, legs(8), 0)).toMatchObject({ camps: 1, marched: 8 * HOUR });
    // Heute schon 6 Std. unterwegs: 2 Std. heute, 8 morgen, 2 übermorgen.
    expect(planMarch(camp, legs(6), 6 * HOUR)).toMatchObject({ camps: 2, marched: 2 * HOUR });
    // Tag schon voll: zuerst lagern.
    expect(planMarch(camp, legs(1), 9 * HOUR)).toMatchObject({ camps: 1, marched: 2 * HOUR });
  });

  it('Gewaltmarsch: SG 11 für die neunte Stunde, dann steigend; schon Gewürfeltes zählt nicht neu', () => {
    const forced = travel({ march: 'forced' });
    expect(planMarch(forced, legs(4), 0).dcs).toEqual([]);
    expect(planMarch(forced, legs(5), 0).dcs).toEqual([11, 12]);
    expect(planMarch(forced, legs(1), 10 * HOUR).dcs).toEqual([13, 14]);
  });

  it('Gewaltmarsch endet nach 24 Stunden', () => {
    const forced = travel({ march: 'forced' });
    const problem = (n: number) => marchProblem(forced, legs(n), planMarch(forced, legs(n), 0));
    expect(problem(12)).toBeNull();
    expect(problem(13)).toBe('travelForcedTooLong');
  });

  it('merkt sich den Marsch je Figur bis zur Rast', () => {
    const camp = travel({ march: 'camp' });
    const after = logMarch(camp, ['a'], START, planMarch(camp, legs(3), 0));
    const end = START + 6 * HOUR;
    expect(marchedSince(after, ['a'], end)).toBe(6 * HOUR);
    expect(marchedSince(after, ['b'], end)).toBe(0);
    expect(marchedSince(after, ['a', 'b'], end + 7 * HOUR)).toBe(6 * HOUR);
    expect(marchedSince(after, ['a'], end + 8 * HOUR)).toBe(0);
    // Uhr zurückgestellt: der Eintrag liegt in der Zukunft und zählt nicht.
    expect(marchedSince(after, ['a'], START)).toBe(0);
    const later = logMarch(after, ['b'], end + 2 * DAY, planMarch(camp, legs(1), 0));
    expect(Object.keys(later.log!)).toEqual(['b']);
  });

  it('ältere Exporte ohne die neuen Felder bleiben lesbar, der Vermerk geht nicht mit', () => {
    const { march: _m, supplies: _s, lostDc: _l, ...old } = DEFAULT_TRAVEL;
    expect(travelSchema.parse(old)).toEqual(DEFAULT_TRAVEL);
    const log = { a: { at: 1, marched: 1, fed: 1 } };
    expect(travelSchema.parse({ ...DEFAULT_TRAVEL, log })).toEqual(DEFAULT_TRAVEL);
  });
});

const ration = (name: string, qty: number): SheetItem => ({
  kind: 'item',
  name,
  qty,
  note: '',
  roll: '',
  uses: null,
  usesMax: null,
});

describe('Vorräte', () => {
  it('jeder angebrochene Reisetag kostet eine Mahlzeit, derselbe Tag nur einmal', () => {
    const t = travel({ supplies: true });
    expect(mealDays(DEFAULT_TRAVEL, 'a', START, DAY)).toBe(0);
    expect(mealDays(t, 'a', START, 4 * HOUR)).toBe(1);
    expect(mealDays(t, 'a', START, 16 * HOUR)).toBe(1);
    expect(mealDays(t, 'a', START, 17 * HOUR)).toBe(2);
    const after = logMarch(t, ['a'], START, planMarch(t, legs(2), 0));
    expect(mealDays(after, 'a', START + 4 * HOUR, 4 * HOUR)).toBe(0);
    expect(mealDays(after, 'a', START + DAY, 4 * HOUR)).toBe(1);
    expect(mealDays(after, 'b', START + 4 * HOUR, 4 * HOUR)).toBe(1);
  });

  it('isst einzelne Tage vor Päckchen und lässt den Rest übrig', () => {
    const items = [
      ration('Rationen (3 Tage)', 2),
      ration('Seil', 1),
      ration('Rationen (1 Tag)', 1),
    ];
    expect(rationDays(items)).toBe(7);
    const one = eatRations(items, 2);
    expect(one.missing).toBe(0);
    expect(one.items.map((x) => [x.name, x.qty])).toEqual([
      ['Rationen (3 Tage)', 1],
      ['Seil', 1],
      ['Rationen (1 Tag)', 2],
    ]);
    const all = eatRations(items, 9);
    expect(all.missing).toBe(2);
    expect(rationDays(all.items)).toBe(0);
  });

  it('letztes Päckchen angebrochen: der Rest steht als einzelne Tage im Bogen', () => {
    const { items } = eatRations([ration('Rations (3 days)', 1)], 1);
    expect(rationDays(items)).toBe(2);
    expect(items.map((x) => [x.name, x.qty])).toEqual([['Rations (1 day)', 2]]);
  });

  it('erkennt Vorräte am Namen, nicht an Fähigkeiten oder ähnlichen Wörtern', () => {
    expect(rationDays([ration('Proviant', 2), ration('Reiseproviant', 1)])).toBe(3);
    expect(rationDays([ration('Rationalität', 1), ration('Karte der Rationen', 1)])).toBe(0);
    expect(rationDays([{ ...ration('Rationen', 1), kind: 'ability' }])).toBe(0);
  });
});

const sheet = (
  templateId: string,
  values: Record<string, unknown>,
  custom: { label: string; value: string }[] = [],
) => ({ templateId, values, custom, items: [] }) as unknown as Character;

describe('Verirren', () => {
  it('je 8 Stunden Weg eine Probe gegen das schwerste Gelände; Straße ist sicher', () => {
    const on = (terrain: Travel['base'], a: number) =>
      legInto({ ...scene, travel: travel({ base: terrain }) }, { a, b: 0 });
    // Straße 2 Std., Ebene 2, Wald 4 | Ebene 2.
    const way = [on('road', 1), on('plain', 2), on('forest', 3), on('plain', 4)];
    expect([...lostRisks(way, 15)]).toEqual([
      [0, { dc: 15, at: [1, 2] }],
      [3, { dc: 10, at: [3] }],
    ]);
    expect(lostRisks(way, 0).size).toBe(0);
    expect(lostRisks([on('road', 1)], 15).size).toBe(0);
  });

  it('jedes System würfelt sein eigenes Feld; der beste Kenner führt', () => {
    expect(guideRoll(sheet('dnd5e', { wis: 14, survival: 5 }))).toEqual({
      expression: 'd20+5',
      target: null,
    });
    expect(guideRoll(sheet('coc7', {}, [{ label: 'Orientierung', value: '45' }]))?.target).toBe(45);
    expect(guideRoll(sheet('deltagreen', {}))?.target).toBe(10);
    expect(guideRoll(sheet('free', {}))).toBeNull();
    const weak = sheet('dnd5e', { survival: 1 });
    const good = sheet('dnd5e', { survival: 7 });
    expect(bestGuide([weak, good, sheet('free', {})], 15)?.sheet).toBe(good);
    // Erschöpft würfelt er mit Nachteil: Der andere kennt sich gerade besser aus.
    const tired = sheet('dnd5e', { survival: 4, exhaustion: 1 });
    expect(bestGuide([tired, weak], 15)?.sheet).toBe(weak);
    expect(bestGuide([sheet('free', {})], 15)).toBeNull();
  });
});
