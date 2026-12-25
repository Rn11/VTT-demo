import { describe, expect, it } from 'vitest';
import { changeText } from '../src/lib/sheetLog';

const text = (c: Parameters<typeof changeText>[1]) => changeText('dnd5e', c);

describe('Verlauf in Worten', () => {
  it('nennt Felder wie der Bogen, auch Zauberplätze und Trefferwürfel', () => {
    expect(text({ t: 'field', key: 'str', from: null, to: 12 })).toBe('Stärke: – → 12');
    expect(text({ t: 'field', key: 'slot2', from: 0, to: 3 })).toBe(
      'Zauberplätze Grad 2 übrig: 0 → 3',
    );
    expect(text({ t: 'field', key: 'slotMax2', from: 2, to: 3 })).toContain('maximal');
    expect(text({ t: 'field', key: 'hdSpent10', from: 2, to: 1 })).toBe(
      'Ausgegebene Trefferwürfel W10: 2 → 1',
    );
    expect(text({ t: 'field', key: 'inspiration', from: true, to: null })).toMatch(/: ✓ → –$/);
  });

  it('beschreibt Gegenstände', () => {
    expect(text({ t: 'gain', kind: 'item', name: 'Seil', qty: 1 })).toBe('+ Seil');
    expect(text({ t: 'loss', kind: 'item', name: 'Fackel', qty: 3 })).toBe('− 3× Fackel');
    expect(
      text({
        ...{ t: 'item', kind: 'item', name: 'Kerze' },
        bits: [
          { prop: 'name', from: 'Fackel', to: 'Kerze' },
          { prop: 'qty', from: '3', to: '2' },
          { prop: 'equipped', on: false },
        ],
      }),
    ).toBe('Kerze: vorher „Fackel“, Anzahl: 3 → 2, abgelegt');
  });
});
