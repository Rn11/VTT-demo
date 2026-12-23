import { describe, expect, it } from 'vitest';
import type { Message, Token } from '@vtt/shared';
import { damageSum } from '../src/components/AttackLog';
import { newOwnRoll, shotSeries } from '../src/lib/ownRoll';
import { jumpScale, jumpTarget, ownTokens } from '../src/lib/ownTokens';

const tok = (id: string, over: Partial<Token> = {}): Token =>
  ({
    id,
    sceneId: 's',
    ownerPlayerId: 'p',
    characterId: null,
    x: 0,
    y: 0,
    ...over,
  }) as unknown as Token;

type View = Parameters<typeof ownTokens>[0];
const view = (tokens: Token[], over: object = {}): View =>
  ({
    me: { role: 'player', playerId: 'p' },
    characters: { c: { id: 'c', ownerPlayerId: 'p' } },
    tokens: Object.fromEntries(tokens.map((x) => [x.id, x])),
    combat: { active: false, currentId: null, combatants: [] },
    selectedTokenId: null,
    ...over,
  }) as unknown as View;
const ids = (list: Token[]) => list.map((x) => x.id);

describe('ownTokens', () => {
  it('nimmt nur eigene Figuren dieser Szene, Charaktere vor Begleitern', () => {
    const tokens = [
      tok('wolf'),
      tok('held', { ownerPlayerId: null, characterId: 'c' }),
      tok('fremd', { ownerPlayerId: 'q' }),
      tok('keller', { sceneId: 't' }),
    ];
    expect(ids(ownTokens(view(tokens), 's'))).toEqual(['held', 'wolf']);
  });

  it('stellt die Figur am Zug nach vorn, danach die gewählte', () => {
    const tokens = [tok('held', { characterId: 'c' }), tok('wolf'), tok('eule')];
    const combat = { active: true, currentId: 'x', combatants: [{ id: 'x', tokenId: 'eule' }] };
    expect(ids(ownTokens(view(tokens, { combat, selectedTokenId: 'wolf' }), 's'))).toEqual([
      'eule',
      'wolf',
      'held',
    ]);
  });

  it('kennt in der Spieleransicht der SL keine eigene Figur', () => {
    const me = { role: 'player', playerId: 'p', preview: 'p' };
    expect(ownTokens(view([tok('a')], { me }), 's')).toEqual([]);
  });
});

describe('Sprung zur Figur', () => {
  const a = { x: 100, y: 100 };
  const b = { x: 900, y: 100 };

  it('geht zur ersten Figur und von dort reihum weiter', () => {
    expect(jumpTarget([a, b], { x: 500, y: 500 }, 70)).toBe(a);
    expect(jumpTarget([a, b], { x: 105, y: 100 }, 70)).toBe(b);
    expect(jumpTarget([a, b], b, 70)).toBe(a);
    expect(jumpTarget([a], a, 70)).toBe(a);
    expect(jumpTarget([], a, 70)).toBeUndefined();
  });

  it('holt kleine Felder heran und lässt große in Ruhe', () => {
    expect(jumpScale(0.2, 70) * 70).toBeCloseTo(44);
    expect(jumpScale(1.5, 70)).toBe(1.5);
  });
});

describe('damageSum', () => {
  const attack = (over: object) =>
    ({ targets: [{ outcome: 'hit', armor: 2 }], damage: { total: 7 }, ...over }) as never;

  it('zieht Panzerung ab und zählt Zusatzwürfel mit', () => {
    expect(damageSum(attack({}))).toBe(5);
    expect(damageSum(attack({ extras: [{ roll: { total: 4 }, damageType: 'radiant' }] }))).toBe(9);
    expect(damageSum(attack({ damage: null }))).toBeNull();
  });
});

describe('newOwnRoll', () => {
  type RollView = Parameters<typeof newOwnRoll>[0];
  const roll = (authorId: string, kind = 'roll') =>
    ({ id: 'm', kind, authorId, roll: { total: 7, terms: [] } }) as unknown as Message;
  const state = (me: object, messages: Message[]) => ({ me, messages }) as unknown as RollView;
  const added = (me: object, m: Message) => newOwnRoll(state(me, []), state(me, [m]));
  const player = { role: 'player', playerId: 'p' };

  it('meldet nur eigene Würfe', () => {
    expect(added(player, roll('p'))?.id).toBe('m');
    expect(added(player, roll('q'))).toBeNull();
    expect(added(player, roll('gm'))).toBeNull();
    expect(added({ role: 'gm', playerId: null }, roll('gm'))?.id).toBe('m');
  });

  it('zählt die eigene Abwehr gegen einen Angriff der SL (Mörk Borg) mit', () => {
    const defense = { ...roll('gm'), attack: { targets: [], mb: { owner: 'p' } } };
    expect(added(player, defense as unknown as Message)?.id).toBe('m');
    expect(added({ ...player, playerId: 'q' }, defense as unknown as Message)).toBeNull();
  });

  it('meldet weder Chat noch Würfe in der Spieleransicht', () => {
    expect(added(player, roll('p', 'chat'))).toBeNull();
    expect(added({ ...player, preview: 'p' }, roll('p'))).toBeNull();
  });

  it('meldet die eigene Abwehr in Cthulhu und Delta Green, fremde nicht', () => {
    const attack = { targets: [], duel: { owner: 'p', defense: { choice: 'dodge' } } };
    const m = { ...roll('gm'), attack } as unknown as Message;
    expect(added(player, m)?.id).toBe('m');
    expect(added({ ...player, playerId: 'q' }, m)).toBeNull();
  });

  it('meldet den eigenen angesagten Angriff, bis das Ziel sich entschieden hat', () => {
    const chat = (authorId: string, duel: object) =>
      ({ id: 'm', kind: 'chat', authorId, attack: { targets: [], duel } }) as unknown as Message;
    expect(added(player, chat('p', { open: true }))?.id).toBe('m');
    expect(added(player, chat('gm', { open: true, owner: 'p' }))).toBeNull();
    expect(added(player, chat('p', {}))).toBeNull();
  });
});

describe('shotSeries', () => {
  const shot = (n: number, over: object = {}) =>
    ({
      id: `s${n}`,
      kind: 'roll',
      authorId: 'p',
      text: 'Revolver',
      attack: { duel: { fire: { mode: 'multi', shot: n, of: 3 } } },
      ...over,
    }) as unknown as Message;
  const names = (list: Message[]) => list.map((m) => m.id);

  it('sammelt alle Schüsse eines Angriffs', () => {
    const all = [shot(9, { attack: undefined }), shot(1), shot(2), shot(3)];
    expect(names(shotSeries(all, all[3]!))).toEqual(['s1', 's2', 's3']);
    expect(names(shotSeries(all, all[2]!))).toEqual(['s1', 's2']);
  });

  it('bleibt beim einzelnen Wurf ohne Serie oder mit Lücke', () => {
    const single = shot(1, { attack: undefined });
    expect(names(shotSeries([single], single))).toEqual(['s1']);
    const gap = [shot(1, { authorId: 'q' }), shot(2), shot(3)];
    expect(names(shotSeries(gap, gap[2]!))).toEqual(['s3']);
  });
});
