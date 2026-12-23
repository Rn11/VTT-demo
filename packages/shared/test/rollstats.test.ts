import { describe, expect, it } from 'vitest';
import {
  SESSION_GAP_MS,
  dieAverage,
  lastSession,
  rollDice,
  rollStats,
  sessionRecap,
  type Message,
} from '../src';

const rolled = (expression: string, ...values: number[]) => {
  const queue = [...values];
  return rollDice(expression, () => queue.shift()!);
};
const msg = (patch: Partial<Message>): Message => ({
  id: 'm',
  kind: 'roll',
  authorId: 'p1',
  authorName: 'Alex',
  characterName: null,
  text: '',
  roll: null,
  target: null,
  hidden: false,
  createdAt: 0,
  ...patch,
});
const system = (key: string, params: Record<string, string>) =>
  msg({ kind: 'system', authorId: 'gm', i18n: { key, params } });
const owners = {
  character: (id: string) => (id === 'c1' ? 'p1' : null),
  named: (name: string) => (name === 'Ada' ? 'p1' : null),
  token: (id: string) => (id === 't1' ? 'p1' : null),
};
const names = new Map([['p1', 'Alexa']]);

describe('Letzte Sitzung', () => {
  it('ist leer ohne Einträge', () => expect(lastSession([])).toBeNull());

  it('endet an der ersten langen Pause', () => {
    const t = 10 * SESSION_GAP_MS;
    expect(lastSession([t, t - 1000, t - 2000 - SESSION_GAP_MS, 5])).toEqual({
      from: t - 1000,
      to: t,
    });
    expect(lastSession([t, t - SESSION_GAP_MS])).toEqual({ from: t - SESSION_GAP_MS, to: t });
  });
});

describe('Würfelstatistik', () => {
  it('zählt Schnitt über alle Würfel, Krits und Patzer nur gewertet', () => {
    const [s] = rollStats(
      [
        msg({ roll: rolled('d20+5', 20) }),
        msg({ roll: rolled('2d20kh1', 1, 12) }),
        msg({ roll: rolled('2d20kl1', 1, 14) }),
        msg({ roll: rolled('2d6', 3, 4) }),
      ],
      owners,
      names,
    );
    expect(s).toMatchObject({ id: 'p1', name: 'Alexa', rolls: 4 });
    expect(s!.d20).toEqual({ count: 5, sum: 48, crits: 1, fumbles: 1 });
    expect(dieAverage(s!.d20)).toBe(9.6);
    expect(dieAverage(s!.d100)).toBeNull();
  });

  it('zählt Zusatzwürfel mit und wertet Erfolge nicht als Prozentwurf', () => {
    const [s] = rollStats(
      [msg({ roll: rolled('d20!', 20, 7) }), msg({ roll: rolled('d100>=50', 80) })],
      owners,
      names,
    );
    expect(s!.d20).toEqual({ count: 2, sum: 27, crits: 1, fumbles: 0 });
    expect(s!.d100).toEqual({ count: 1, sum: 80, crits: 0, fumbles: 0 });
  });

  it('zählt Bonuswürfel am W100 nicht als weitere Würfe', () => {
    const [s] = rollStats([msg({ roll: rolled('d100b1', 4, 7, 2) })], owners, names);
    expect(s!.d100).toMatchObject({ count: 1, sum: 24 });
  });

  it('wertet Prozentwürfe gegen den Zielwert', () => {
    const [s] = rollStats(
      [
        msg({ roll: rolled('d100', 1), target: 40 }),
        msg({ roll: rolled('d100', 97), target: 40 }),
        msg({ roll: rolled('d100', 97), target: 60 }),
        msg({ roll: rolled('d100', 97) }),
        msg({ roll: rolled('d100', 100) }),
      ],
      owners,
      names,
    );
    expect(s!.d100).toMatchObject({ count: 5, crits: 1, fumbles: 2 });
  });

  it('zählt Würfe beim Besitzer des Charakters, nicht beim Auslöser', () => {
    const i18n = { key: 'logConcSaveOk', params: {} };
    const stats = rollStats(
      [
        msg({ authorId: 'gm', characterName: 'Ada', roll: rolled('d20', 5) }),
        msg({ characterName: 'Ork', i18n, roll: rolled('d20', 6) }),
        // Selbst gewürfelt, Charakter inzwischen umbenannt oder gelöscht.
        msg({ characterName: 'Früher', roll: rolled('d20', 7) }),
      ],
      owners,
      names,
    );
    expect(stats.map((s) => [s.id, s.d20.sum])).toEqual([
      ['p1', 12],
      ['gm', 6],
    ]);
  });

  it('rechnet Proben und Rettungen dem Besitzer zu, die Spielleitung steht am Ende', () => {
    const stats = rollStats(
      [
        msg({
          authorId: 'gm',
          authorName: 'Leitung',
          check: {
            templateId: 'dnd5e',
            field: 'str',
            targets: [
              { characterId: 'c1', name: 'Ada', outcome: 'rolled', roll: rolled('d20', 8) },
              { characterId: 'weg', name: '?', outcome: 'rolled', roll: rolled('d20', 9) },
              {
                characterId: 'n',
                name: 'N',
                outcome: 'rolled',
                roll: rolled('d20', 7),
                secret: true,
              },
            ],
          },
          save: {
            dc: 12,
            ability: 'dex',
            half: false,
            targets: [
              { tokenId: 't1', name: 'Ada', outcome: 'fail', roll: rolled('d20', 1) },
              {
                tokenId: 't2',
                name: 'Ork',
                outcome: 'success',
                roll: rolled('d20', 20),
                byGm: true,
              },
              { tokenId: 't1', name: 'Ada', outcome: 'pending', roll: null },
            ],
          },
        }),
      ],
      owners,
      names,
    );
    expect(stats.map((s) => [s.id, s.rolls, s.d20.crits, s.d20.fumbles])).toEqual([
      ['p1', 2, 0, 1],
      ['gm', 2, 1, 0],
    ]);
  });
});

describe('Sitzungsrückblick', () => {
  it('fasst Kämpfe, Belohnungen und Aufstiege zusammen', () => {
    const recap = sessionRecap(
      [
        system('logCombatEnd', { rounds: '3' }),
        system('logRewardXp', { xp: '100', names: 'Ada' }),
        system('logRewardXp', { xp: '50', names: 'Ada' }),
        system('logRewardCoins', { coins: '12', names: 'Ada' }),
        system('logRewardLoot', { name: 'Ada', item: 'Seil', qty: '1' }),
        system('logRewardLoot', { name: 'Ada', item: 'Seil', qty: '2' }),
        system('logLevelUpDone', { name: 'Ada', level: '2' }),
        system('logLevelUpSpellsDone', { name: 'Ada', level: '3' }),
      ],
      [],
    );
    expect(recap).toEqual({
      combats: [3],
      xp: 150,
      coins: 12,
      loot: [{ name: 'Ada', item: 'Seil', qty: 3 }],
      levelUps: [{ name: 'Ada', level: 3 }],
      rolls: [],
    });
  });
});
