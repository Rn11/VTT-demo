import { describe, expect, it } from 'vitest';
import { isRefName, refAt, refKey, renameRefs, splitRefs, stripRefs } from '../src/index';

const none = () => false;

describe('Verweise lesen', () => {
  it('unterscheidet Name und Würfelausdruck', () => {
    expect(refAt('[[Der Brief]]', 0)).toEqual({
      kind: 'link',
      name: 'Der Brief',
      label: null,
      length: 13,
    });
    expect(refAt('x [[ 2W6+3 | Feuer ]]', 2)).toMatchObject({
      kind: 'roll',
      expression: '2W6+3',
      label: 'Feuer',
    });
    expect(refAt('[[d20]]', 0)?.kind).toBe('roll');
    // Nur Zahlen sind kein Wurf.
    expect(refAt('[[1312]]', 0)?.kind).toBe('link');
  });

  it.each(['[[]]', '[[ ]]', '[[a\nb]]', '[[a|b|c]]', '[Name]', `[[${'x'.repeat(121)}]]`])(
    'lässt „%s“ stehen',
    (s) => expect(refAt(s, 0)).toBeNull(),
  );

  it('vergleicht Namen ohne Groß-/Kleinschreibung und Akzente', () => {
    expect(refKey('  Größe   der CAFÉS ')).toBe(refKey('grosse der cafes'));
  });
});

describe('Verweise entfernen', () => {
  it('ersetzt durch den angezeigten Text, Würfel bleiben', () => {
    expect(stripRefs('Zu [[Krypta]], [[Verräter|ihm]], [[Kelch|]] und [[1W6|Gift]].', none)).toBe(
      'Zu Krypta, ihm, Kelch und [[1W6|Gift]].',
    );
    expect(stripRefs('[[Krypta]] [[Brief]]', (k) => k === 'brief')).toBe('Krypta [[Brief]]');
  });

  it('verschweigt den Namen auch bei verunglückter Beschriftung', () => {
    expect(stripRefs('[[Geheim|die [alte] Tür]] [[Geheim|a|b]] [[Geheim|a\nb]]', none)).toBe(
      'die [alte] Tür]] a|b]] a\nb]]',
    );
  });

  it('hält den Text wörtlich, statt ihn zu formatieren', () => {
    expect(stripRefs('[[*x*]]', none)).toBe('\\*x\\*');
    expect(stripRefs('[[# Turm]]', none)).toBe('\\# Turm');
    expect(stripRefs('[[1. Akt]]', none)).toBe('1\\. Akt');
  });

  it('bleibt bei böswilligen Texten schnell', () => {
    const start = Date.now();
    stripRefs('[['.repeat(10_000) + '[[a'.repeat(5000), none);
    expect(Date.now() - start).toBeLessThan(500);
  });
});

describe('Verweise umschreiben und zerlegen', () => {
  it('zieht einen neuen Namen nach, Beschriftung und Würfel bleiben', () => {
    const text = '[[Tor]] [[ tor |dort]] [[Turm]] [[2W6|Tor]] Tor';
    expect(renameRefs(text, 'Tor', 'Pforte', false)).toBe(
      '[[Pforte]] [[Pforte|dort]] [[Turm]] [[2W6|Tor]] Tor',
    );
    expect(renameRefs(text, 'Tor', 'Pforte', true)).toBe(
      '[[Pforte|Tor]] [[Pforte|dort]] [[Turm]] [[2W6|Tor]] Tor',
    );
    // Zurückbenannt fällt die überflüssige Beschriftung weg.
    expect(renameRefs('[[Pforte|Tor]]', 'Pforte', 'Tor', true)).toBe('[[Tor]]');
    expect(renameRefs('[[A]]', 'A', '$& $1', false)).toBe('[[$& $1]]');
  });

  it('kennt Namen, die sich nicht verlinken lassen', () => {
    expect(['Tor', 'Tor [alt]', 'A|B', '2W6', ' ', 'x'.repeat(121)].map(isRefName)).toEqual([
      true,
      false,
      false,
      false,
      false,
      false,
    ]);
  });

  it('zerlegt Chattext und lässt Kaputtes stehen', () => {
    expect(splitRefs('Zu [[Tor]]! [[[2W6]] [[')).toMatchObject([
      'Zu ',
      { kind: 'link', name: 'Tor' },
      '! [',
      { kind: 'roll', expression: '2W6' },
      ' [[',
    ]);
    expect(splitRefs('ohne')).toEqual(['ohne']);
  });

  it('maskiert im Chat nichts', () => {
    expect(stripRefs('[[*A*|#b]] [[*A*]]', none, true)).toBe('#b *A*');
  });
});
