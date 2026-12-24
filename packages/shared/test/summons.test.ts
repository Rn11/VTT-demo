import { describe, expect, it } from 'vitest';
import {
  BUILTIN_ENTRIES,
  EDITIONS,
  SUMMON_KEYS,
  companionForms,
  isSpiritForm,
  placeFollowers,
  summonCount,
  summonDef,
  summonEndsWithCombat,
  summonForSpell,
  type Combatant,
} from '../src';

const c = (id: string, initiative: number | null, follows?: string): Combatant => ({
  id,
  name: id,
  tokenId: `t-${id}`,
  characterId: `ch-${id}`,
  hidden: false,
  initiative,
  effects: [],
  ...(follows ? { follows } : {}),
});

describe('Beschwörungen', () => {
  it('erkennt Zauber deutsch/englisch, auch mit Grad-Zusatz', () => {
    expect(summonForSpell('2014', 'Vertrauten finden')).toBe('findFamiliar');
    expect(summonForSpell('2014', 'Tiere beschwören (Grad 5)')).toBe('conjureAnimals');
    expect(summonForSpell('2014', 'Spiritual Weapon')).toBe('spiritualWeapon');
    expect(summonForSpell('2014', 'Feuerball')).toBeNull();
  });

  it('Tiere beschwören: Anzahl nach HG und Platz', () => {
    expect(summonCount('conjureAnimals', '1/4')).toBe(8);
    expect(summonCount('conjureAnimals', '1/2')).toBe(4);
    expect(summonCount('conjureAnimals', '1')).toBe(2);
    expect(summonCount('conjureAnimals', '2', 3)).toBe(1);
    expect(summonCount('conjureAnimals', '1', 5)).toBe(4);
    expect(summonCount('conjureAnimals', '1/4', 9)).toBe(32);
    expect(summonCount('conjureAnimals', '3')).toBe(0);
    expect(summonCount('findFamiliar', '0')).toBe(1);
  });

  it('alle Gestalten gibt es im Kompendium', () => {
    for (const edition of EDITIONS) {
      const own = BUILTIN_ENTRIES.filter((e) => e.monster && e.edition === edition);
      const ids = new Set(own.map((e) => e.id));
      const forms = [
        ...companionForms(edition),
        ...SUMMON_KEYS.flatMap((key) => summonDef(edition, key).forms),
      ];
      expect(forms.filter((f) => !ids.has(f) && !isSpiritForm(f))).toEqual([]);
    }
  });

  it('Wesen mit Werten je Zaubergrad gibt es nur im Regelstand 2024', () => {
    for (const name of [
      'Reittier finden',
      'Rieseninsekt',
      'Drachen herbeirufen (Grad 6)',
      'Animate Objects',
    ]) {
      expect(summonForSpell('2014', name), name).toBeNull();
      expect(summonForSpell('2024', name), name).not.toBeNull();
    }
    const objects = (form: string, mod: number) =>
      summonCount('animateObjects', '0', 5, { form: `spirit-object-${form}`, mod });
    expect([objects('medium', 5), objects('large', 5), objects('huge', 5)]).toEqual([5, 2, 1]);
    expect(objects('huge', 2)).toBe(0);
  });

  it('nur Beschwörungen bis 1 Minute enden mit dem Kampf', () => {
    expect(summonEndsWithCombat({ key: 'spiritualWeapon', caster: 'x', rounds: 10 })).toBe(true);
    expect(summonEndsWithCombat({ key: 'conjureAnimals', caster: 'x', rounds: 600 })).toBe(false);
    expect(summonEndsWithCombat({ key: 'findFamiliar', caster: 'x', rounds: null })).toBe(false);
  });

  it('Folgende stehen mit gleicher Initiative direkt hinter dem Wirker', () => {
    const list = [c('a', 20), c('w', null, 'ch-b'), c('b', 15), c('x', 10)];
    const out = placeFollowers(list);
    expect(out.map((x) => x.id)).toEqual(['a', 'b', 'w', 'x']);
    expect(out[2]!.initiative).toBe(15);
    // Ohne Wirker im Kampf bleibt der Eintrag, wo er ist.
    expect(placeFollowers([c('w', 3, 'weg'), c('a', 1)]).map((x) => x.id)).toEqual(['w', 'a']);
  });
});
