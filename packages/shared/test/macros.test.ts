import { describe, expect, it } from 'vitest';
import {
  EMPTY_MACROS,
  MACRO_LABEL_MAX,
  clientMessage,
  macroLabel,
  normalizeMacros,
  type Macro,
} from '../src';

const cmd: Macro = { kind: 'command', label: 'Gruß', text: 'Hallo' };

describe('Makroleiste', () => {
  it('normalizeMacros: immer zehn Plätze, Ungültiges wird leer', () => {
    expect(normalizeMacros(null)).toEqual(EMPTY_MACROS);
    const bar = normalizeMacros([null, cmd, { kind: 'command', label: 'x' }, 7, ...Array(20)]);
    expect(bar).toHaveLength(10);
    expect(bar[1]).toEqual(cmd);
    expect(bar.filter(Boolean)).toHaveLength(1);
  });

  it('macroLabel kürzt und ist nie leer', () => {
    expect(macroLabel('  Angriff ')).toBe('Angriff');
    expect(macroLabel('x'.repeat(90))).toHaveLength(MACRO_LABEL_MAX);
    expect(macroLabel('   ')).toBe('?');
  });

  it('lehnt Plätze außerhalb der Leiste und leere Befehle ab', () => {
    const ok = (m: unknown) => clientMessage.safeParse(m).success;
    expect(ok({ type: 'macro.set', slot: 9, macro: cmd })).toBe(true);
    expect(ok({ type: 'macro.set', slot: 10, macro: cmd })).toBe(false);
    expect(ok({ type: 'macro.swap', from: -1, to: 0 })).toBe(false);
    expect(ok({ type: 'macro.set', slot: 0, macro: { ...cmd, text: '  ' } })).toBe(false);
  });
});
