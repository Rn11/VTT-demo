import { describe, expect, it } from 'vitest';
import {
  builtinEntry,
  currentShape,
  localizeEntry,
  monsterSheetValues,
  shapeSpeedValues,
  shapeSpeeds,
} from '../src';

const sheet = (id: string, lang: 'de' | 'en' = 'de') =>
  monsterSheetValues(localizeEntry(builtinEntry(id)!, lang).monster!, 'HG', lang);
const shapes = (id: string, lang?: 'de' | 'en') =>
  shapeSpeeds(sheet(id, lang)).map((s) => `${s.label}|${s.speed}|${s.fly}`);

describe('Tempo je Gestalt', () => {
  it.each([
    ['srd24-m-werewolf', 'de', ['Wolfsgestalt|12|0']],
    ['srd24-m-werewolf', 'en', ['wolf form|12|0']],
    ['srd24-m-quasit', 'de', ['Fledermaus|3|12', 'Kröte|12|0', 'Tausendfüßler|12|0']],
    ['srd24-m-imp', 'en', ['rat|6|0', 'raven|6|18', 'spider|6|0']],
    ['srd24-m-vampire', 'de', ['winzige Fledermaus|1.5|9', 'mittelgroße Nebelwolke|1.5|6']],
    ['srd24-m-vampire', 'en', ['Tiny bat|1.5|9', 'Medium cloud of mist|1.5|6']],
    ['srd24-m-succubus', 'de', ['|9|0']],
    ['srd-m-imp', 'de', ['Ratte|6|0', 'Rabe|6|18', 'Spinne|6|0']],
    ['srd-m-quasit', 'en', ['bat|3|12', 'centipede|12|0', 'toad|12|0']],
    ['srd-m-vampire', 'de', ['winzige Fledermaus|1.5|9']],
  ] as const)('%s (%s)', (id, lang, expected) => {
    expect(shapes(id, lang)).toEqual(expected);
  });

  it('andere Monster haben keine Auswahl', () => {
    for (const id of ['srd24-m-wolf', 'srd24-m-owl', 'srd24-m-mage', 'srd-m-werewolf'])
      expect(shapes(id), id).toEqual([]);
  });

  it('Unsinn im Bogen bremst nicht', () => {
    const filler = `12 m (nur in${' '.repeat(20_000)}a(`;
    const words = `Gestalt: ${'wort '.repeat(10_000)}`;
    const start = Date.now();
    expect(shapeSpeeds({ skills: filler, features: words })).toEqual([]);
    expect(Date.now() - start).toBeLessThan(2000);
  });

  it('Wechsel merkt sich das eigene Tempo, auch von Gestalt zu Gestalt', () => {
    const own = sheet('srd24-m-imp');
    const [raven, rat] = shapeSpeeds(own);
    const asRaven = { ...own, ...shapeSpeedValues(own, raven!) };
    expect(asRaven).toMatchObject({ speed: 6, flySpeed: 18 });
    expect(currentShape(asRaven)).toBe('Raben');
    const asRat = { ...asRaven, ...shapeSpeedValues(asRaven, rat!) };
    expect(asRat).toMatchObject({ speed: 6, flySpeed: 0 });
    const back = { ...asRat, ...shapeSpeedValues(asRat, null) };
    expect(back).toMatchObject({ speed: 6, flySpeed: 12 });
    expect(currentShape(back)).toBeNull();
  });
});
