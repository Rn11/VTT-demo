import { describe, expect, it } from 'vitest';
import { baseName, type AttackOutcome, type Message } from '@vtt/shared';
import { followsInMob, logRows, mobLines, openHits } from '../src/lib/mob';

const attack = (id: string, by: string, target: string, outcome: AttackOutcome): Message =>
  ({
    id,
    kind: 'roll',
    characterName: by,
    attack: {
      targets: [{ tokenId: target, name: target, ac: 10, outcome }],
      damage: outcome === 'miss' ? null : { total: 5, terms: [], expression: '5' },
      crit: outcome === 'crit',
      mob: { id: 'm', by },
    },
  }) as unknown as Message;
const plain = (id: string): Message => ({ id, kind: 'chat' }) as Message;
const damage = (id: string, source: string, undone = false): Message =>
  ({ id, kind: 'system', hp: { targets: [], source, undone } }) as unknown as Message;

const one = attack('1', 'Goblin', 'Ada', 'hit');
const two = attack('2', 'Goblin 2', 'Ada', 'crit');
const three = attack('3', 'Goblin 3', 'Bo', 'miss');

describe('Gruppenangriff im Protokoll', () => {
  it('fasst Angriffe und ihren Schaden an der ersten Stelle zusammen', () => {
    const hp = damage('h', '2');
    const rows = logRows([plain('a'), one, plain('b'), two, three, hp, damage('x', 'anderswo')]);
    expect(rows.map((r) => (r.kind === 'mob' ? r.id : r.m.id))).toEqual(['a', 'm', 'b', 'x']);
    expect(rows[1]).toEqual({ kind: 'mob', id: 'm', attacks: [one, two, three], hp: [hp] });
  });

  it('rechnet je Ziel Angreifer, Treffer und Schaden', () => {
    const lines = mobLines([one, two, three], baseName, (m) => m.attack!.damage!.total);
    expect(lines).toMatchObject([
      { target: 'Ada', attackers: [['Goblin', 2]], hits: 2, crits: 1, damage: 10 },
      { target: 'Bo', attackers: [['Goblin', 1]], hits: 0, damage: 0 },
    ]);
  });

  it('nennt Angreifer auch ohne sichtbares Ziel', () => {
    const unseen = { ...one, attack: { ...one.attack!, targets: [], damage: null } };
    expect(mobLines([unseen], baseName, () => 0)).toMatchObject([
      { target: null, attackers: [['Goblin', 1]] },
    ]);
  });

  it('kennt offene Treffer; Zurückgenommenes ist wieder offen', () => {
    const open = (hp: Message[]) => openHits([one, two, three], hp).map((m) => m.id);
    expect(open([])).toEqual(['1', '2']);
    expect(open([damage('h', '1')])).toEqual(['2']);
    expect(open([damage('h', '1', true)])).toEqual(['1', '2']);
  });

  it('lässt nur für den ersten Angriff Würfel rollen', () => {
    expect(followsInMob([plain('a'), one], one)).toBe(false);
    expect(followsInMob([one, plain('a'), two], two)).toBe(true);
    expect(followsInMob([one, plain('a')], plain('a'))).toBe(false);
  });
});
