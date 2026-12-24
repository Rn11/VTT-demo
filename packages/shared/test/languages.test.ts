import { describe, expect, it } from 'vitest';
import {
  characterLanguages,
  knowsLanguage,
  languageChoices,
  languageName,
  monsterSheetValues,
  SHEET_TEMPLATES,
  splitLanguageText,
  SRD_ENTRIES,
  takeForm,
} from '../src/index';

const sheet = (values: Record<string, string | number | boolean>, custom = [] as never[]) => ({
  values,
  custom,
});

describe('Sprachen vom Bogen lesen', () => {
  it('hat in jeder Vorlage ein Feld dafür', () => {
    for (const tpl of SHEET_TEMPLATES)
      expect(tpl.sections.flatMap((s) => s.fields.map((f) => f.key))).toContain('languages');
  });

  it('trennt Aufzählungen und lässt Platzhalter weg', () => {
    expect(
      characterLanguages(
        sheet({
          languages: 'Gemeinsprache, Elfisch und Latein (50 %); Arabisch 20 %, eine weitere',
        }),
      ),
    ).toEqual(['Gemeinsprache', 'Elfisch', 'Latein', 'Arabisch']);
    expect(
      characterLanguages(
        sheet({
          languages:
            "versteht Abyssisch (spricht nicht), understands Common but can't speak, Telepathie 36 m, Elfisch (lesen, schreiben)",
        }),
      ),
    ).toEqual(['Abyssisch', 'Common', 'Elfisch']);
  });

  it('liest ältere Bögen mit einer Zeile „Sprachen: …“ und eigene Felder', () => {
    expect(
      characterLanguages({
        values: { skills: 'Alle Waffen\nSprachen: Gemeinsprache, Zwergisch\nSonst nichts' },
        custom: [{ label: 'Fremdsprachen', value: 'Dwarvish, Orkisch' }],
      }),
    ).toEqual(['Gemeinsprache', 'Zwergisch', 'Orkisch']);
    expect(characterLanguages(sheet({ notes: 'Elfisch klingt schön' }))).toEqual([]);
  });

  it('hält deutsche und englische Namen für dieselbe Sprache', () => {
    const c = sheet({ languages: 'Elvish, Alte Zunge' });
    expect(knowsLanguage(c, 'elfisch')).toBe(true);
    expect(knowsLanguage(c, 'ALTE  zunge')).toBe(true);
    expect(knowsLanguage(c, 'Elf')).toBe(false);
    expect(languageName('Elvish', 'de')).toBe('Elfisch');
    expect(languageName('Alte Zunge', 'en')).toBe('Alte Zunge');
  });

  it('bietet der SL Fantasy-Sprachen nur in Fantasy-Runden an', () => {
    expect(languageChoices([sheet({ languages: 'Englisch, Latein' })])).toEqual([
      'Englisch',
      'Latein',
    ]);
    expect(languageChoices([sheet({ languages: 'Elfisch' })])).toContain('Drakonisch');
  });

  it('behält die Sprachen in Tiergestalt, auch von älteren Bögen', () => {
    const wolf = SRD_ENTRIES.find((e) => e.monster && e.name === 'Wolf')!.monster!;
    const own = {
      values: { skills: 'Sprachen: Druidisch', hp: 10, hpMax: 10 },
      items: [],
      quickRolls: [],
    };
    const wild = takeForm('2014', own, wolf, 'wild');
    expect(characterLanguages(sheet(wild.values))).toEqual(['Druidisch']);
    expect(wild.saved.values).toMatchObject({ languages: null });
  });

  it('schreibt Sprachen eines Monsters ins eigene Feld', () => {
    const m = SRD_ENTRIES.find((e) => e.monster?.languages === 'Drakonisch')!.monster!;
    expect(monsterSheetValues(m, 'HG')).toMatchObject({ languages: 'Drakonisch' });
  });

  it('bleibt bei langen Eingaben schnell', () => {
    const start = Date.now();
    for (const s of ['1 ', ' ', '\n', '(', 'Sprachen:', ': '])
      characterLanguages(sheet({ notes: s.repeat(10000), languages: s.repeat(10000) + 'x' }));
    expect(Date.now() - start).toBeLessThan(1000);
  });
});

describe('Sprache und Text trennen', () => {
  it('erkennt bekannte Namen, eigene Namen und Anführungszeichen', () => {
    expect(splitLanguageText('Elfisch Wer da?')).toEqual({ language: 'Elfisch', text: 'Wer da?' });
    expect(splitLanguageText('tiefe sprache: Hm')).toEqual({
      language: 'Tiefe Sprache',
      text: 'Hm',
    });
    expect(splitLanguageText('Alte Zunge Hm', ['Alte Zunge'])).toMatchObject({
      language: 'Alte Zunge',
    });
    expect(splitLanguageText('„Alte Zunge“ Hm')).toEqual({ language: 'Alte Zunge', text: 'Hm' });
    expect(splitLanguageText('Klingonisch Qapla')).toMatchObject({ language: 'Klingonisch' });
    expect(splitLanguageText('Elfisch, wer da?')).toEqual({ language: 'Elfisch', text: 'wer da?' });
    expect(splitLanguageText('Klingonisch, ja')).toMatchObject({ language: 'Klingonisch' });
    expect(splitLanguageText('Elfisch')).toEqual({ language: 'Elfisch', text: '' });
    expect(splitLanguageText('  ')).toBeNull();
  });
});
