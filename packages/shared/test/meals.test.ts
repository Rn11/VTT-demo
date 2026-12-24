import { describe, expect, it } from 'vitest';
import {
  DAY,
  HOUR,
  bestGuide,
  forageDcOn,
  hungerAfter,
  hungerDays,
  hungerLimit,
  hungerToll,
  mbRest,
  rationDays,
  restSheet,
  restoreStash,
  serveMeals,
  stashStep,
  travelDays,
  unpaidDays,
  type PartyItem,
  type SheetItem,
  type TravelLeg,
} from '../src';

const ration = (qty: number, name = 'Rationen (1 Tag)'): SheetItem => ({
  kind: 'item',
  name,
  qty,
  note: '',
  roll: '',
  uses: null,
  usesMax: null,
});
const stock = (id: string, qty: number, name = 'Rationen (1 Tag)'): PartyItem => ({
  id,
  name,
  qty,
  note: '',
});
let n = 0;
const newId = () => `neu${++n}`;
const always = (value: number) => () => value;

describe('Abgerechnete Tage', () => {
  it('jeder angebrochene Reisetag kostet eine Mahlzeit, derselbe Tag nur einmal', () => {
    const start = 8 * HOUR;
    expect(travelDays(start, 16 * HOUR)).toEqual({ from: 1, to: 1 });
    expect(travelDays(start, 17 * HOUR)).toEqual({ from: 1, to: 2 });
    expect(travelDays(start + DAY, 0)).toEqual({ from: 2, to: 2 });
    expect(unpaidDays({}, 1, 2)).toBe(2);
    expect(unpaidDays({ mealDay: 1 }, 1, 2)).toBe(1);
    expect(unpaidDays({ mealDay: 2 }, 2, 2)).toBe(0);
  });

  it('Uhr zurückgestellt: der alte Vermerk zählt nicht', () => {
    expect(unpaidDays({ mealDay: 30 }, 3, 4)).toBe(2);
  });
});

describe('Gemeinsam essen', () => {
  it('erst Gejagtes, dann der eigene Bogen, dann das Gruppeninventar reihum', () => {
    const r = serveMeals(
      [
        { id: 'a', items: [ration(1)], days: 3 },
        { id: 'b', items: [], days: 3 },
      ],
      [stock('p', 2), stock('seil', 1, 'Seil')],
      1,
      newId,
    );
    // Gejagtes an a, sein Vorrat deckt Tag 2; der Rest kommt reihum von der Gruppe.
    expect(r.diners.map((d) => [d.id, d.missing])).toEqual([
      ['a', 0],
      ['b', 2],
    ]);
    expect(r.shared).toBe(2);
    expect(r.stash.map((x) => x.id)).toEqual(['seil']);
  });

  it('übrige Beute wandert ins Gruppeninventar, bestehender Vorrat wächst', () => {
    const one = [{ id: 'a', items: [], days: 1 }];
    expect(serveMeals(one, [stock('p', 2)], 5, newId).stash).toEqual([stock('p', 6)]);
    const fresh = serveMeals(one, [], 3, newId).stash;
    expect(fresh).toHaveLength(1);
    expect(rationDays(fresh)).toBe(2);
  });

  it('angebrochenes Päckchen der Gruppe bekommt eine eigene ID', () => {
    const { stash } = serveMeals(
      [{ id: 'a', items: [], days: 1 }],
      [stock('p', 2, 'Rationen (3 Tage)')],
      0,
      newId,
    );
    expect(stash.map((x) => [x.name, x.qty])).toEqual([
      ['Rationen (3 Tage)', 1],
      ['Rationen (1 Tag)', 2],
    ]);
    expect(new Set(stash.map((x) => x.id)).size).toBe(2);
    const last = [stock('p', 1, 'Rationen (3 Tage)')];
    expect(serveMeals([{ id: 'a', items: [], days: 1 }], last, 0, newId).stash[0]!.id).not.toBe(
      'p',
    );
  });

  it('Zurücknehmen rechnet nur die eigenen Stückzahlen heraus', () => {
    // Erbeutet: 3 neue Rationen; seither kamen 2 dazu.
    const hunt = stashStep([], [stock('n', 3)])!;
    expect(restoreStash([stock('n', 5)], hunt)).toEqual([stock('n', 2)]);
    expect(restoreStash([stock('n', 1)], hunt)).toEqual([]);
    // Päckchen angebrochen: seither eine Tagesration mehr.
    const pack = stock('p', 1, 'Rationen (3 Tage)');
    const open = stashStep([pack], [stock('n', 2)])!;
    expect(restoreStash([stock('n', 3)], open)).toEqual([stock('n', 1), pack]);
    expect(stashStep([pack], [pack])).toBeNull();
  });

  it('Unerkanntes isst niemand', () => {
    const odd = { ...ration(3), secret: { real: {} } } as unknown as SheetItem;
    expect(rationDays([odd])).toBe(0);
  });
});

describe('Hunger', () => {
  const sheet = (templateId: string, values: Record<string, string | number> = {}) => ({
    templateId: templateId as 'dnd5e',
    values,
  });

  it('eine Mahlzeit setzt die Zählung zurück', () => {
    expect(hungerAfter(2, 2, 2)).toBe(4);
    expect(hungerAfter(2, 3, 1)).toBe(1);
    expect(hungerAfter(5, 1, 0)).toBe(0);
    expect(hungerDays({ hungerDays: 'x' })).toBe(0);
  });

  it('D&D 5e: 3 + KO-Modifikator Tage, mindestens einer, danach je Tag eine Stufe', () => {
    expect(hungerLimit('2014', sheet('dnd5e', { con: 14 }))).toBe(5);
    expect(hungerLimit('2014', sheet('dnd5e', { con: 3 }))).toBe(1);
    const c = sheet('dnd5e', { con: 10 });
    expect(hungerToll('2014', c, 0, 3, always(1))).toEqual({ exhaustion: 0, damage: 0 });
    expect(hungerToll('2014', c, 2, 5, always(1))).toEqual({ exhaustion: 2, damage: 0 });
    expect(hungerToll('2014', c, 4, 5, always(1))).toEqual({ exhaustion: 1, damage: 0 });
    expect(hungerToll('2014', c, 0, 300, always(1)).exhaustion).toBe(6);
  });

  it('Mörk Borg verliert TP, Prozentsysteme erst nach misslungener Probe, nie unter 0', () => {
    expect(hungerToll('2014', sheet('morkborg', { hp: 9 }), 2, 4, always(3)).damage).toBe(6);
    expect(hungerToll('2014', sheet('morkborg', { hp: 5 }), 2, 9, always(3)).damage).toBe(5);
    expect(hungerToll('2014', sheet('coc7', { hp: 9, con: 0 }), 3, 4, always(3)).damage).toBe(3);
    expect(hungerToll('2014', sheet('coc7', { hp: 9, con: 50 }), 3, 4, always(3)).damage).toBe(0);
    // Delta Green würfelt gegen KO × 5.
    expect(
      hungerToll('2014', sheet('deltagreen', { hp: 9, con: 10 }), 3, 4, always(3)).damage,
    ).toBe(0);
    expect(hungerToll('2014', sheet('shadowdark', { hp: 9 }), 0, 9, always(3)).damage).toBe(0);
  });

  it('hungrig hilft die Rast nicht', () => {
    const dnd = { ...sheet('dnd5e', { hp: 1, hpMax: 8, exhaustion: 2, hungerDays: 1 }), items: [] };
    expect(restSheet('2014', dnd, 'long').values).toMatchObject({ exhaustion: 2, hp: 8 });
    const sd = { ...sheet('shadowdark', { hp: 1, hpMax: 8, hungerDays: 1 }), items: [] };
    expect(restSheet('2014', sd, 'long').values['hp']).toBe(1);
    const mb = { ...sheet('morkborg', { hp: 1, hpMax: 8, hungerDays: 1 }), items: [] };
    expect(mbRest(mb, 'long', always(3)).hp).toBe(0);
  });
});

describe('Jagen und Sammeln', () => {
  it('karges Land macht es schwerer; es zählt das Gelände, durch das der Weg am längsten führt', () => {
    const leg = (terrain: TravelLeg['terrain'], seconds: number): TravelLeg => ({
      cell: { a: 0, b: 0 },
      terrain,
      seconds,
    });
    expect(forageDcOn([leg('forest', 5), leg('desert', 3)], 10)).toBe(10);
    expect(forageDcOn([leg('forest', 5), leg('desert', 3), leg('desert', 3)], 10)).toBe(15);
  });

  it('Prozentsysteme würfeln auf Überleben', () => {
    const c = (label: string) =>
      ({ templateId: 'coc7', values: {}, items: [], custom: [{ label, value: '60' }] }) as const;
    const pick = bestGuide(
      '2014',
      [c('Orientierung'), c('Überleben (Wald)')] as never,
      10,
      'forage',
    );
    expect(pick?.roll.target).toBe(60);
  });
});
