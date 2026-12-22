import { describe, expect, it } from 'vitest';
import {
  lairOptions,
  refreshLair,
  actionArea,
  SRD_ENTRIES,
  legendaryInfo,
  legendaryResistance,
  monsterSheetValues,
  multiattackPlan,
  rechargeMin,
  rechargeSpent,
  refreshLegendary,
  resistLeft,
  spendRecharge,
  stripMonsterState,
  type Combatant,
} from '../src';

const base: Combatant = {
  id: 'c',
  name: 'Drache',
  tokenId: null,
  characterId: null,
  initiative: 10,
  hidden: false,
  effects: [],
};

describe('Aufladung', () => {
  it('liest den Mindestwurf aus dem Namen (de/en)', () => {
    expect(rechargeMin('Feuerodem (Aufladung 5–6) ⚔')).toBe(5);
    expect(rechargeMin('Fire Breath (Recharge 5-6)')).toBe(5);
    expect(rechargeMin('Lightning (Recharge 6)')).toBe(6);
    expect(rechargeMin('Biss')).toBeNull();
  });

  it('verbraucht einmal, Schlüssel ohne Schadenszeichen', () => {
    const c = spendRecharge(base, 'Feuerodem (Aufladung 5–6) ⚔');
    expect(c.recharge).toEqual(['Feuerodem (Aufladung 5–6)']);
    expect(spendRecharge(c, 'Feuerodem (Aufladung 5–6)')).toBe(c);
    expect(spendRecharge(base, 'Biss')).toBe(base);
    expect(rechargeSpent(c, 'Feuerodem (Aufladung 5–6) ⚔')).toBe(true);
  });
});

describe('legendäre Aktionen und Resistenz', () => {
  const values = {
    features: [
      'Legendäre Resistenz (3/Tag): Misslingt ein Rettungswurf, besteht er.',
      'Legendäre Aktionen (3): Entdecken; Schwanzangriff; Flügelangriff (kostet 2 Aktionen). Nur am Ende fremder Züge; frisch zu Zugbeginn.',
    ].join('\n\n'),
  };

  it('liest Vorrat und Optionen mit Kosten (Satzende beendet die Liste)', () => {
    expect(legendaryInfo(values)).toEqual({
      actions: 3,
      options: [
        { name: 'Entdecken', cost: 1 },
        { name: 'Schwanzangriff', cost: 1 },
        { name: 'Flügelangriff', cost: 2 },
      ],
    });
    expect(
      legendaryInfo({ features: 'Legendary Actions (2): Detect; Wing Attack (Costs 2 Actions).' }),
    ).toMatchObject({
      actions: 2,
      options: [{ name: 'Detect' }, { name: 'Wing Attack', cost: 2 }],
    });
    expect(legendaryInfo({ features: 'Mehrfachangriff: zwei Klauen.' })).toBeNull();
  });

  it('Resistenz zählt herunter', () => {
    expect(legendaryResistance(values)).toBe(3);
    expect(resistLeft({ legendaryResist: 2 }, values)).toBe(1);
    expect(legendaryResistance({ features: 'Legendary Resistance (3/Day).' })).toBe(3);
  });

  it('Zugbeginn frischt auf; Spieler sehen keinen Vorrat', () => {
    const used = { ...base, legendary: 2, recharge: ['x'], legendaryResist: 1 };
    expect(refreshLegendary(used).legendary).toBeUndefined();
    expect(stripMonsterState(used)).toEqual(base);
    expect(stripMonsterState(base)).toBe(base);
  });
});

describe('Mehrfachangriff und Fläche', () => {
  it('baut die Angriffsfolge aus dem Text', () => {
    const de = { features: 'Mehrfachangriff: Ein Biss und zwei Klauenangriffe; davor Präsenz.' };
    expect(multiattackPlan(de, ['Biss', 'Klaue', 'Schwanz'])).toEqual(['Biss', 'Klaue', 'Klaue']);
    const en = { features: 'Multiattack: One bite and two claw attacks.' };
    expect(multiattackPlan(en, ['Bite', 'Claw'])).toEqual(['Bite', 'Claw', 'Claw']);
    expect(multiattackPlan({ features: '' }, ['Biss'])).toEqual([]);
  });

  it('erkennt Kegel und Kugel im Aktionstext', () => {
    const entry = SRD_ENTRIES.find((e) => e.id === 'srd-m-adult-red-dragon')!;
    const values = monsterSheetValues(entry.monster!, 'HG');
    expect(actionArea(values, 'Feuerodem (Aufladung 5–6) ⚔')).toBe('cone');
    expect(actionArea(values, 'Flügelangriff ⚔')).toBe('burst');
    expect(actionArea(values, 'Biss')).toBeNull();
    expect(legendaryInfo(values)?.options.map((o) => o.name)).toEqual([
      'Entdecken',
      'Schwanzangriff',
      'Flügelangriff',
    ]);
    expect(legendaryResistance(values)).toBe(3);
  });
});

describe('lairOptions', () => {
  it('liest Hortaktionen aus dem Bogentext, auf Deutsch und Englisch', () => {
    const de = {
      features: 'Zäh: egal\n\nHortaktionen: Lavafontäne; Beben ; beben. Bei Initiative 20.',
    };
    expect(lairOptions(de)).toEqual(['Lavafontäne', 'Beben', 'beben']);
    expect(lairOptions({ features: 'Lair Actions: Tremor; Poison cloud' })).toEqual([
      'Tremor',
      'Poison cloud',
    ]);
    expect(lairOptions({ features: 'Legendäre Aktionen (3): Beben' })).toEqual([]);
    expect(lairOptions(undefined)).toEqual([]);
  });

  it('merkt sich nur die Aktion der vorigen Runde', () => {
    expect(refreshLair({ used: 'Beben', last: 'Lava' })).toEqual({ last: 'Beben' });
    expect(refreshLair({ last: 'Beben' })).toEqual({});
  });
});
