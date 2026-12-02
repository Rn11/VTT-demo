import { describe, expect, it } from 'vitest';
import { de } from '../src/i18n/de';
import { en } from '../src/i18n/en';
import { detectLang } from '../src/i18n';

describe('i18n', () => {
  it('Englisch hat genau dieselben Schlüssel wie Deutsch', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(de).sort());
  });

  it('Platzhalter stimmen in beiden Sprachen überein', () => {
    const vars = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();
    for (const k of Object.keys(de) as (keyof typeof de)[])
      expect(vars(en[k]), k).toEqual(vars(de[k]));
  });

  it('wählt gespeicherte Sprache, sonst Browsersprache', () => {
    expect(detectLang('en', 'de-DE')).toBe('en');
    expect(detectLang(null, 'de-AT')).toBe('de');
    expect(detectLang(null, 'en-US')).toBe('en');
    expect(detectLang('xx', 'fr')).toBe('en');
    expect(detectLang(null, undefined)).toBe('de');
  });
});
