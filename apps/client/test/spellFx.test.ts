import { describe, expect, it } from 'vitest';
import {
  rollDice,
  type AttackOutcome,
  type DamageType,
  type Message,
  type SaveOutcome,
  type SpellArea,
  type Token,
} from '@vtt/shared';
import { spellFxFor, type FxView } from '../src/lib/spellFx';

const me = { role: 'player' };
const view = (v: Partial<FxView> = {}): FxView => ({
  me,
  messages: [],
  tokens: {},
  scenes: {},
  ...v,
});
const damage = rollDice('2d6', () => 3);
const msg = (id: string, m: object = {}) => ({ id, text: '', roll: null, ...m }) as Message;
const attack = (id: string, damageType: DamageType | undefined, outcomes: AttackOutcome[]) =>
  msg(id, {
    attack: {
      targets: outcomes.map((outcome, i) => ({ tokenId: `t${i}`, name: '', ac: null, outcome })),
      damage: outcomes.some((o) => o !== 'miss') ? damage : null,
      crit: false,
      damageType,
    },
  });
const save = (id: string, outcomes: SaveOutcome[], half = true) =>
  msg(id, {
    roll: damage,
    save: {
      dc: 14,
      ability: 'dex',
      half,
      damageType: 'fire',
      targets: outcomes.map((outcome, i) => ({ tokenId: `t${i}`, name: '', outcome, roll: null })),
    },
  });
const token = (hp: number | null, hpMax = 20, extra: Partial<Token> = {}) =>
  ({ id: 'a', hp, hpMax, ...extra }) as Token;
const area = (name: string, extra: Partial<SpellArea> = {}) =>
  ({ id: 'z', name, effect: null, ...extra }) as SpellArea;

describe('spellFxFor: Treffer', () => {
  it('zeigt die Schadensart nur auf getroffenen Zielen', () => {
    const cues = spellFxFor(view(), view({ messages: [attack('m', 'cold', ['hit', 'miss'])] }));
    expect(cues).toEqual([{ type: 'token', kind: 'cold', tokenId: 't0', afterDice: true }]);
  });

  it('bleibt bei Waffenschaden, fehlender Schadensart und Fehlschlag still', () => {
    for (const m of [
      attack('m', 'slashing', ['hit']),
      attack('m', undefined, ['hit']),
      attack('m', 'fire', ['miss']),
    ])
      expect(spellFxFor(view(), view({ messages: [m] }))).toEqual([]);
  });

  it('spielt Rettungswürfe genau einmal, sobald sie gewürfelt sind', () => {
    const open = view({ messages: [save('s', ['pending', 'pending'])] });
    const one = view({ messages: [save('s', ['fail', 'pending'])] });
    const both = view({ messages: [save('s', ['fail', 'success'])] });
    const ids = (a: FxView, b: FxView) =>
      spellFxFor(a, b).map((c) => (c.type === 'token' ? c.tokenId : c.areaId));
    expect(ids(view(), open)).toEqual([]);
    expect(ids(open, one)).toEqual(['t0']);
    expect(ids(one, both)).toEqual(['t1']);
  });

  it('gelungene Rettung ohne halben Schaden bleibt still', () => {
    const open = view({ messages: [save('s', ['pending'], false)] });
    expect(spellFxFor(open, view({ messages: [save('s', ['success'], false)] }))).toEqual([]);
  });

  it('schweigt nach dem Neuladen', () => {
    const next = view({ me: { role: 'player' }, messages: [attack('m', 'fire', ['hit'])] });
    expect(spellFxFor(view(), next)).toEqual([]);
  });
});

describe('spellFxFor: Heilung', () => {
  const heal = (before: Token, after: Token) =>
    spellFxFor(view({ tokens: { a: before } }), view({ tokens: { a: after } })).length;

  it('zeigt gestiegene TP, aber keinen Schaden', () => {
    expect(heal(token(5), token(9))).toBe(1);
    expect(heal(token(9), token(5))).toBe(0);
  });

  it('hält neue Höchst-TP und verdeckte TP nicht für Heilung', () => {
    expect(heal(token(5), token(30, 34))).toBe(0);
    expect(heal(token(null), token(9))).toBe(0);
  });

  it('zurückgenommener Schaden ist keine Heilung', () => {
    const tokens = { t0: token(9) };
    const before = view({ tokens: { t0: token(5) } });
    expect(spellFxFor(before, view({ tokens, quietTokens: tokens }))).toEqual([]);
    expect(spellFxFor(before, view({ tokens }))).toHaveLength(1);
  });
});

describe('spellFxFor: Flächen', () => {
  const cast = (a: SpellArea, text = a.name) =>
    spellFxFor(
      view({ scenes: { s: { areas: [] } } }),
      view({ scenes: { s: { areas: [a] } }, messages: [msg('m', { text })] }),
    ).filter((c) => c.type === 'area');

  it('nimmt die Schadensart der Wirkung, für Spieler die des bekannten Zaubers', () => {
    const effect = { ability: 'dex', dc: 14, half: true, damageType: 'acid' } as const;
    expect(cast(area('Säurepfütze', { effect }))[0]?.kind).toBe('acid');
    expect(cast(area('Feuerwand (Grad 5)'))[0]?.kind).toBe('fire');
    expect(cast(area('Netz'))[0]?.kind).toBe('plain');
  });

  it('erkennt Auren an Figuren', () => {
    const next = view({
      tokens: { a: token(5, 20, { areas: [area('Geistige Wächter')] }) },
      messages: [msg('m', { text: 'Geistige Wächter' })],
    });
    expect(spellFxFor(view({ tokens: { a: token(5) } }), next)).toEqual([
      { type: 'area', kind: 'radiant', areaId: 'z' },
    ]);
  });

  it('bleibt still, wenn eine alte Fläche nur in Sicht kommt oder versetzt wird', () => {
    expect(cast(area('Netz'), 'Hallo')).toEqual([]);
    const at = (x: number) =>
      view({
        scenes: { s: { areas: [area('Netz', { x })] } },
        messages: [msg('m', { text: 'Netz' })],
      });
    expect(spellFxFor(at(1), at(2))).toEqual([]);
  });
});
