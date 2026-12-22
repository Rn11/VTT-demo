import { describe, expect, it } from 'vitest';
import { isPlainChat, isRollCommand, parseChatCommand } from '../src/lib/chatCommands';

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

  it('versteht /pause', () => {
    expect(parseChatCommand('/pause', players)).toEqual({ kind: 'pause' });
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
    expect(parseChatCommand('/r (W8 + 3 )* 2 Wucht', players)).toMatchObject({
      expression: '(W8+3)*2',
      label: 'Wucht',
    });
    expect(parseChatCommand('/r 6W10!>= 8 Kraft', players)).toMatchObject({
      expression: '6W10!>=8',
      label: 'Kraft',
    });
    expect(parseChatCommand('/r 2W6r1 Rr!', players)).toMatchObject({
      expression: '2W6r1',
      label: 'Rr!',
    });
    expect(parseChatCommand('/r Angriff', players)).toMatchObject({ key: 'cmdNoExpr' });
    const twins = [...players, { id: 'p9', name: 'kim' }];
    expect(parseChatCommand('/w Kim hi', twins)).toMatchObject({ key: 'cmdAmbiguous' });
    const long = parseChatCommand(`/${'x'.repeat(100)}`, players);
    expect(long.kind === 'notice' && long.params['cmd']!.length).toBeLessThanOrEqual(31);
  });
});

describe('isPlainChat', () => {
  it('unterscheidet Text von Befehlen', () => {
    expect(isPlainChat('Psst')).toBe(true);
    expect(isPlainChat(' //wörtlich')).toBe(true);
    expect(isPlainChat('/r W20')).toBe(false);
    expect(isPlainChat(' /gm Hilfe')).toBe(false);
  });
});

describe('isRollCommand', () => {
  it('erkennt Würfelbefehle, nicht Chat oder Flüstern', () => {
    expect(isRollCommand('/r 2W6+3 Schaden')).toBe(true);
    expect(isRollCommand('/gr W20')).toBe(true);
    expect(isRollCommand('2W6 Orks greifen an')).toBe(false);
    expect(isRollCommand('/w Alex /r W20')).toBe(false);
  });
});
