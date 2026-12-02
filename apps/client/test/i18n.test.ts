import { describe, expect, it } from 'vitest';
import { de } from '../src/i18n/de';
import { en } from '../src/i18n/en';
import { detectLang, messageText } from '../src/i18n';
import { SHEET_EN } from '../src/i18n/sheets-en';
import { SHEET_TEMPLATES } from '@vtt/shared/sheets';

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

describe('Bogenvorlagen auf Englisch', () => {
  it('jede Vorlage, jeder Abschnitt und jedes Feld hat eine Übersetzung', () => {
    const missing: string[] = [];
    for (const tpl of SHEET_TEMPLATES)
      for (const s of [
        tpl.name,
        ...tpl.sections.flatMap((sec) => [sec.title, ...sec.fields.map((f) => f.label)]),
      ])
        if (!(s in SHEET_EN)) missing.push(s);
    expect(missing).toEqual([]);
  });
});

describe('Protokoll-Systemmeldungen', () => {
  it('nutzt Textschlüssel, sonst gespeicherten Text', () => {
    expect(
      messageText({
        text: 'alt',
        i18n: { key: 'logEffectEnded', params: { effect: 'Gift', name: 'Ada' } },
      }),
    ).toBe('Effekt „Gift“ auf Ada endet.');
    expect(messageText({ text: 'alt', i18n: { key: 'gibtsnicht', params: {} } })).toBe('alt');
    expect(messageText({ text: 'alt', i18n: { key: 'constructor', params: {} } })).toBe('alt');
    expect(messageText({ text: 'alt' })).toBe('alt');
  });
});

describe('Platzhalter wörtlich', () => {
  it('setzt $& und {name} aus Spielereingaben unverändert ein', () => {
    expect(
      messageText({
        text: '',
        i18n: { key: 'logEffectEnded', params: { effect: '$&{name}', name: 'A' } },
      }),
    ).toBe('Effekt „$&{name}“ auf A endet.');
  });
});
