import { describe, expect, it } from 'vitest';
import {
  canAct,
  canShake,
  curable,
  curesOf,
  empowerDice,
  empowerRoll,
  fallAsleep,
  hasDivineSense,
  healEnds,
  isSleepPool,
  parseSave,
  parseSaveEffect,
  rollDice,
  saveEffectOf,
  sensedKind,
  sleepless,
  tokenBreakSchema,
  withEndings,
  type Character,
  type SpellSave,
} from '../src';

const sheet = (values: Character['values']) => ({
  templateId: 'dnd5e',
  values,
  items: [],
});

describe('Enden aus dem Regeltext', () => {
  it('Schlafodem und Hypnotisches Muster: Schaden oder Wachrütteln', () => {
    expect(
      parseSaveEffect(
        'Kegel, SG 13 KO oder 1 Minute bewusstlos; endet bei Schaden oder Wachrütteln',
      ),
    ).toMatchObject({ condition: 'unconscious', rounds: 10, fragile: true, shake: true });
    expect(
      parseSaveEffect('Charmed for 1 minute; damage or a shake ends it for that creature'),
    ).toMatchObject({ condition: 'charmed', fragile: true, shake: true });
  });

  it('neuer Rettungswurf bei Schaden ist kein Ende, Gift endet nicht mit dem Schlaf', () => {
    const dominate = parseSaveEffect(
      '1 Minute bezaubert; neuer Rettungswurf, wenn es Schaden nimmt',
    );
    expect(dominate).not.toHaveProperty('fragile');
    const drow = parseSaveEffect(
      'oder 1 Stunde vergiftet, dazu bewusstlos, bis es Schaden erleidet oder geweckt wird',
    );
    expect(drow.condition).toBe('poisoned');
    expect(drow).not.toHaveProperty('fragile');
  });

  it('Schlaf 2024: erst kampfunfähig, beim zweiten Misserfolg bewusstlos', () => {
    const note =
      'WE-Rettungswurf oder kampfunfähig bis Ende des nächsten Zugs, dann neuer Rettungswurf oder in tiefem Schlaf (bewusstlos); Schaden oder Wachrütteln beendet es.';
    const bare: SpellSave = { ability: 'wis', half: false };
    const save = withEndings(bare, note);
    expect(save).toMatchObject({
      condition: 'unconscious',
      rounds: 10,
      deepen: true,
      fragile: true,
      shake: true,
    });
    expect(saveEffectOf(save)).toMatchObject({ deepen: true, fragile: true, shake: true });
  });

  it('parseSave übernimmt die Enden in den Bogen', () => {
    expect(
      parseSave(
        'WE-Rettungswurf SG 15 oder 1 Minute bezaubert und kampfunfähig; endet bei Schaden oder Wachrütteln',
      ),
    ).toMatchObject({ condition: 'charmed', fragile: true, shake: true });
  });

  it('alte Bögen lernen die Enden aus der Kurzinfo, Abgewähltes bleibt ab', () => {
    const note = '1 Minute bezaubert; endet bei Schaden oder Wachrütteln';
    const old = { ability: 'wis' as const, half: false, condition: 'charmed' as const };
    expect(withEndings(old, note)).toMatchObject({ fragile: true, shake: true });
    const off = { ...old, fragile: false };
    expect(withEndings(off, note)).toBe(off);
    const other = { ...old, condition: 'prone' as const };
    expect(withEndings(other, note)).toBe(other);
  });
});

describe('Schlaf nach TP', () => {
  it('erkennt den Vorrat, nicht den Rettungswurf', () => {
    expect(isSleepPool({ name: 'Schlaf', roll: '5W8' })).toBe(true);
    expect(isSleepPool({ name: 'Sleep', roll: '5d8', save: { ability: 'wis', half: false } })).toBe(
      false,
    );
    expect(isSleepPool({ name: 'Feuerball', roll: '8d6' })).toBe(false);
  });

  it('die Schwächsten zuerst; reicht es für einen nicht, ist Schluss', () => {
    const goblins = [
      { id: 'c', hp: 20 },
      { id: 'a', hp: 5 },
      { id: 'b', hp: 7 },
      { id: 'd', hp: 21 },
    ];
    expect(fallAsleep(33, goblins)).toEqual(['a', 'b', 'c']);
    expect(fallAsleep(31, goblins)).toEqual(['a', 'b']);
    expect(fallAsleep(4, goblins)).toEqual([]);
  });

  it('wer nicht schläft: je Regelstand', () => {
    const undead = sheet({ species: 'Untoter' });
    const elf = sheet({ features: 'Trance' });
    const tireless = sheet({ features: 'Zustandsimmunitäten: Erschöpfung, vergiftet' });
    const charmless = sheet({ features: 'Zustandsimmunitäten: bezaubert' });
    expect(sleepless('2014', undead)).toBe(true);
    expect(sleepless('2024', undead)).toBe(false);
    for (const edition of ['2014', '2024'] as const) expect(sleepless(edition, elf)).toBe(true);
    expect(sleepless('2024', tireless)).toBe(true);
    expect(sleepless('2014', tireless)).toBe(false);
    expect(sleepless('2014', charmless)).toBe(true);
    expect(sleepless('2014', null)).toBe(false);
  });
});

describe('Wachrütteln', () => {
  it('Effekt im Kampf oder Eintrag an der Figur', () => {
    expect(canShake({})).toBe(false);
    expect(canShake({}, [{ id: 'e', name: 'Schlaf', rounds: 3, shake: true }])).toBe(true);
    expect(canShake({ breaks: [{ condition: 'unconscious', name: 'Schlaf', shake: true }] })).toBe(
      true,
    );
    expect(canAct(['prone'])).toBe(true);
    expect(canAct(['stunned'])).toBe(false);
  });
});

it('Datei: Der Auslöser eines Eintrags bleibt zurück', () => {
  const entry = { condition: 'unconscious', name: 'Schlaf', fragile: true, shake: true } as const;
  expect(tokenBreakSchema.parse({ ...entry, cause: 'm1' })).toEqual(entry);
});

describe('Genesung und Heilung', () => {
  it('was der Zauber nennt und das Ziel hat', () => {
    const lesser = curesOf('Schwache Genesung')!;
    expect(curesOf('Lesser Restoration')).toEqual(lesser);
    expect(curable(lesser, ['blinded', 'prone', 'charmed'], {})).toEqual(['blinded']);
    const greater = curesOf('Vollständige Genesung')!;
    expect(curable(greater, ['charmed', 'blinded'], { exhaustion: 2 })).toEqual([
      'exhaustion',
      'charmed',
    ]);
    expect(curesOf('Wunden heilen')).toBeNull();
  });

  it('Heilung nimmt 2024 auch das Gift', () => {
    expect(healEnds('2014', 'Heilung')).toEqual(['blinded']);
    expect(healEnds('2024', 'Mass Heal')).toEqual(['blinded', 'poisoned']);
    expect(healEnds('2024', 'Wunden heilen')).toEqual([]);
  });
});

describe('Verstärkter Zauber mit echten Würfeln', () => {
  const queue =
    (...list: number[]) =>
    () =>
      list.shift()!;
  const roll = { ...rollDice('3d6+1d4', queue(1, 5, 2, 4)), hand: true as const };

  it('fragt genau die niedrigsten Würfel und behält die Kennzeichnung', () => {
    expect(empowerDice(roll, 2)).toBe('2d6');
    const own = empowerRoll(roll, 2, queue(6, 6), true)!;
    expect(own.roll).toMatchObject({ hand: true, total: 21 });
    expect(empowerRoll(roll, 2, queue(6, 6))!.roll).not.toHaveProperty('hand');
  });
});

describe('Göttliches Gespür', () => {
  it('nur 2024, Paladin ab Stufe 3', () => {
    expect(hasDivineSense('2024', sheet({ class: 'Paladin 3' }))).toBe(true);
    expect(hasDivineSense('2024', sheet({ class: 'Paladin 2' }))).toBe(false);
    expect(hasDivineSense('2014', sheet({ class: 'Paladin 9' }))).toBe(false);
  });
  it('meldet Himmlische, Unholde und Untote', () => {
    expect(sensedKind(sheet({ species: 'Untoter' }))).toBe('undead');
    expect(sensedKind(sheet({ species: 'Humanoider' }))).toBeNull();
    expect(sensedKind(null)).toBeNull();
  });
});
