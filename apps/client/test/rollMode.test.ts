import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Character } from '@vtt/shared';

const send = vi.hoisted(() => vi.fn((_msg: unknown) => true));
vi.mock('../src/lib/socket', () => ({ send }));
// Zieht sonst Würfel, Ton und Browser-Einstellungen mit; Ada hat keine Zauberplätze.
vi.mock('../src/components/QuickRollButtons', () => ({
  slotChoice: () => null,
  upcastAttack: (attack: unknown) => attack,
}));

import { sendChatInput } from '../src/lib/chatSend';
import { checkMacro, quickMacro, runMacro } from '../src/lib/macros';
import { useGame } from '../src/lib/store';

const ada = {
  id: 'ada',
  name: 'Ada',
  templateId: 'dnd5e',
  ownerPlayerId: null,
  values: { perception: 4 },
  custom: [],
  quickRolls: [{ label: 'Dolch', expression: 'd20+5' }],
  items: [],
  conditions: [],
} as unknown as Character;
const sent = () => send.mock.calls.at(-1)?.[0];
const mode = () => useGame.getState().rollMode;

beforeEach(() => {
  send.mockClear();
  send.mockReturnValue(true);
  useGame.getState().reset();
  useGame.setState({ me: { role: 'gm', playerId: null } as never, characters: { ada } });
});

describe('Makros mit Vorteil/Nachteil', () => {
  it('Schnellwurf, Probe und Befehl nehmen die Wahl mit, danach gilt wieder normal', () => {
    for (const macro of [
      quickMacro('ada', 'Dolch'),
      checkMacro('ada', 'perception', 'Wahrnehmung'),
      { kind: 'command', label: 'Angriff', text: '/r W20+5 Angriff' } as const,
    ]) {
      useGame.getState().setRollMode('advantage');
      expect(runMacro(macro)).toBe(true);
      expect(sent()).toMatchObject({
        type: 'dice.roll',
        expression: expect.stringContaining('2d20kh1'),
      });
      expect(mode()).toBe('normal');
    }
    runMacro(quickMacro('ada', 'Dolch'));
    expect(sent()).toMatchObject({ expression: 'd20+5' });
  });

  it('Text, Wurf ohne W20 und nicht gesendeter Wurf verbrauchen die Wahl nicht', () => {
    useGame.getState().setRollMode('disadvantage');
    runMacro({ kind: 'command', label: 'Hallo', text: 'Hallo' });
    expect(mode()).toBe('disadvantage');
    runMacro({ kind: 'command', label: 'Schaden', text: '/r 2W6+3' });
    expect(mode()).toBe('disadvantage');
    send.mockReturnValue(false);
    expect(runMacro(quickMacro('ada', 'Dolch'))).toBe(false);
    expect(mode()).toBe('disadvantage');
  });

  it('getippte Befehle im Chat bleiben, wie sie dastehen', () => {
    useGame.getState().setRollMode('advantage');
    sendChatInput('/r W20+5', null);
    expect(JSON.stringify(sent())).not.toContain('kh1');
    expect(mode()).toBe('advantage');
  });
});
