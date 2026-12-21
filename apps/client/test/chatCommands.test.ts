import { describe, expect, it } from 'vitest';
import { parseChatCommand, withRecipient } from '../src/lib/chatCommands';

const players = [
  { id: 'p1', name: 'Alex' },
  { id: 'p2', name: 'Alex der Große' },
  { id: 'p3', name: 'Kim' },
  { id: 'p4', name: 'Jörg' },
  { id: 'p5', name: 'A.*' },
];

describe('parseChatCommand', () => {
  it('lässt normalen Text und // unverändert', () => {
    expect(parseChatCommand(' Hallo ', players)).toEqual({ kind: 'chat', text: 'Hallo' });
    expect(parseChatCommand('//shrug', players)).toEqual({ kind: 'chat', text: '/shrug' });
  });

  it('würfelt offen und verdeckt mit Beschriftung, auch mit Leerzeichen im Ausdruck', () => {
    expect(parseChatCommand('/r 2W6 + 3 Angriff mit Axt', players)).toEqual({
      kind: 'roll',
      expression: '2W6+3',
      label: 'Angriff mit Axt',
      hidden: false,
    });
    expect(parseChatCommand('/GR w20', players)).toEqual({
      kind: 'roll',
      expression: 'w20',
      label: undefined,
      hidden: true,
    });
  });

  it('versteht die Langformen /roll, /gmroll, /whisper, /help', () => {
    expect(parseChatCommand('/roll W20 Initiative', players)).toEqual({
      kind: 'roll',
      expression: 'W20',
      label: 'Initiative',
      hidden: false,
    });
    expect(parseChatCommand('/gmroll 2W6', players)).toMatchObject({ kind: 'roll', hidden: true });
    expect(parseChatCommand('/whisper Kim hallo', players)).toEqual({
      kind: 'chat',
      text: 'hallo',
      to: ['p3'],
    });
    expect(parseChatCommand('/help', players)).toMatchObject({ kind: 'notice', key: 'cmdHelp' });
    expect(parseChatCommand('/hilfe', players)).toMatchObject({ kind: 'notice', key: 'cmdHelp' });
  });

  it('flüstert an den passendsten Spieler oder die SL', () => {
    expect(parseChatCommand('/w alex der große psst', players)).toEqual({
      kind: 'chat',
      text: 'psst',
      to: ['p2'],
    });
    expect(parseChatCommand('/w Alex hallo', players)).toMatchObject({ to: ['p1'], text: 'hallo' });
    expect(parseChatCommand('/w jörg hi', players)).toMatchObject({ to: ['p4'], text: 'hi' });
    expect(parseChatCommand('/w A.* hi', players)).toMatchObject({ to: ['p5'] });
    expect(parseChatCommand('/gm Ich schleiche', players)).toEqual({
      kind: 'chat',
      text: 'Ich schleiche',
      to: ['gm'],
    });
  });

  it('meldet unbekannte Befehle, Spieler, Mehrdeutiges und fehlende Teile', () => {
    expect(parseChatCommand('/w Bob hi', players)).toMatchObject({ key: 'cmdNoPlayer' });
    expect(parseChatCommand('/w Kim', players)).toMatchObject({ key: 'cmdNoText' });
    expect(parseChatCommand('/gm', players)).toMatchObject({ key: 'cmdNoText' });
    expect(parseChatCommand('/xyz', players)).toMatchObject({ key: 'cmdUnknown' });
    expect(parseChatCommand('/r', players)).toMatchObject({ key: 'cmdNoExpr' });
    expect(parseChatCommand('/r Angriff', players)).toMatchObject({ key: 'cmdNoExpr' });
    const twins = [...players, { id: 'p9', name: 'kim' }];
    expect(parseChatCommand('/w Kim hi', twins)).toMatchObject({ key: 'cmdAmbiguous' });
    const long = parseChatCommand(`/${'x'.repeat(100)}`, players);
    expect(long.kind === 'notice' && long.params['cmd']!.length).toBeLessThanOrEqual(31);
  });
});

describe('withRecipient', () => {
  const players = [{ id: 'p1', name: 'Alex' }];
  it('schreibt den gewählten Empfänger in den Befehl', () => {
    expect(withRecipient('Psst', 'p1', players)).toBe('/w Alex Psst');
    expect(withRecipient('Psst', 'gm', players)).toBe('/gm Psst');
    expect(withRecipient('Psst', '', players)).toBe('Psst');
  });
  it('fehlender Empfänger wird nie zu einer Nachricht an alle', () => {
    const text = withRecipient('Psst', 'weg', players);
    expect(parseChatCommand(text, players).kind).toBe('notice');
  });
  it('lässt Würfe und eigene Empfänger unverändert', () => {
    expect(withRecipient('/r W20', 'p1', players)).toBe('/r W20');
    expect(withRecipient('/gm Hilfe', 'p1', players)).toBe('/gm Hilfe');
  });
});
