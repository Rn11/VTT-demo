import { describe, expect, it } from 'vitest';
import { EMPTY_COMBAT, type Combat, type Combatant, type Message } from '@vtt/shared';
import { groupMoved, openAlerts } from '../src/lib/alerts';
import type { GameState } from '../src/lib/store';

const HERO = { id: 'hero', ownerPlayerId: 'p1' };
const OTHER = { id: 'other', ownerPlayerId: 'p2' };

function state(over: Record<string, unknown> = {}): GameState {
  return {
    me: { role: 'player', playerId: 'p1', name: 'Mira' },
    combat: EMPTY_COMBAT,
    characters: { hero: HERO, other: OTHER },
    tokens: { t1: { id: 't1', characterId: 'hero', ownerPlayerId: null } },
    messages: [],
    offers: [],
    ...over,
  } as unknown as GameState;
}

const fighter = (id: string, characterId: string | null) =>
  ({ id, name: id, characterId, tokenId: null }) as unknown as Combatant;

const fight = (currentId: string | null, over: Partial<Combat> = {}): Combat => ({
  ...EMPTY_COMBAT,
  active: true,
  round: 1,
  currentId,
  combatants: [fighter('a', 'hero'), fighter('b', 'other')],
  ...over,
});

const check = (characterId: string, outcome = 'pending') =>
  ({
    id: 'm1',
    text: 'Wahrnehmung',
    check: { templateId: 'dnd5e', field: 'gibt-es-nicht', targets: [{ characterId, outcome }] },
  }) as unknown as Message;

const save = (tokenId: string, countered = false) =>
  ({
    id: 'm2',
    text: 'Feuerball',
    save: { targets: [{ tokenId, outcome: 'pending' }] },
    reactions: countered ? { countered: { ok: true } } : null,
  }) as unknown as Message;

const keys = (s: GameState) => openAlerts(s).map((a) => a.key);

describe('openAlerts', () => {
  it('meldet der SL jede neue X-Karte, sonst nichts', () => {
    const gm = { me: { role: 'gm', name: 'SL' }, combat: fight('a') };
    expect(keys(state(gm))).toEqual([]);
    expect(keys(state({ ...gm, safetyCard: { at: 5, pause: false } }))).toEqual(['safety:5']);
  });

  it('meldet der SL neu geteilte Notizen, Spielern nie', () => {
    const shared = {
      unseenNotes: ['n1', 'weg'],
      playerNotes: { n1: { id: 'n1', playerId: 'p1', title: 'Verdacht' } },
      players: { p1: { id: 'p1', name: 'Mira' } },
    };
    const [note, ...rest] = openAlerts(state({ ...shared, me: { role: 'gm', name: 'SL' } }));
    expect(note).toMatchObject({ key: 'note:n1', kind: 'note', noteId: 'n1' });
    expect(note!.text).toContain('Mira');
    expect(rest).toEqual([]);
    expect(keys(state(shared))).toEqual([]);
  });

  it('meldet nur den eigenen Zug, jede Runde neu', () => {
    expect(keys(state({ combat: fight('a') }))).toEqual(['turn:1:a']);
    expect(keys(state({ combat: fight('a', { round: 2 }) }))).toEqual(['turn:2:a']);
    expect(keys(state({ combat: fight('b') }))).toEqual([]);
  });

  it('schweigt bei verdecktem Zug und ohne laufenden Kampf', () => {
    expect(keys(state({ combat: fight(null) }))).toEqual([]);
    expect(keys(state({ combat: fight('a', { active: false }) }))).toEqual([]);
  });

  it('meldet offene Proben eigener Bögen mit Namen, gewürfelte und fremde nicht', () => {
    const [open] = openAlerts(state({ messages: [check('hero')] }));
    expect(open).toMatchObject({ key: 'roll:m1', kind: 'roll' });
    expect(open!.text).toContain('Wahrnehmung');
    expect(keys(state({ messages: [check('hero', 'success')] }))).toEqual([]);
    expect(keys(state({ messages: [check('other')] }))).toEqual([]);
  });

  it('meldet offene Rettungswürfe, außer der Zauber wurde aufgehoben', () => {
    expect(keys(state({ messages: [save('t1')] }))).toEqual(['roll:m2']);
    expect(keys(state({ messages: [save('t1', true)] }))).toEqual([]);
  });

  it('meldet Angebote an eigene Charaktere, eigene Angebote nicht', () => {
    const offer = (fromId: string, toId: string) => ({
      id: 'o',
      fromId,
      toId,
      name: 'Seil',
      qty: 2,
    });
    const [open] = openAlerts(state({ offers: [offer('other', 'hero')] }));
    expect(open).toMatchObject({ key: 'offer:o', kind: 'offer' });
    expect(open!.text).toContain('2× Seil');
    expect(keys(state({ offers: [offer('hero', 'other')] }))).toEqual([]);
  });

  it('lässt Spielleitung, Zuschauer und Spieleransicht in Ruhe', () => {
    const busy = {
      combat: fight('a'),
      messages: [check('hero')],
      offers: [{ id: 'o', toId: 'hero' }],
    };
    for (const me of [
      { role: 'gm', playerId: null },
      { role: 'player', playerId: 'p1', spectator: true },
      { role: 'player', playerId: 'p1', preview: 'p1' },
    ])
      expect(keys(state({ ...busy, me }))).toEqual([]);
  });
});

describe('groupMoved', () => {
  const at = (viewSceneId: string, mira: string | null, ben: string | null, role = 'gm') =>
    state({
      me: { role },
      adventure: { id: 'a', activeSceneId: 's1' },
      viewSceneId,
      players: {
        p1: { id: 'p1', name: 'Mira', sceneId: mira },
        p2: { id: 'p2', name: 'Ben', sceneId: ben },
        p3: { id: 'p3', name: 'Fernseher', spectator: true },
      },
      scenes: { s1: { name: 'Mühle' }, s2: { name: 'Keller' } },
    });

  it('sagt der SL, wohin die Gruppe oder ein Teil gegangen ist', () => {
    expect(groupMoved(at('s1', 's2', null), at('s1', 's2', 's2'))).toMatchObject({
      kind: 'scene',
      sceneId: 's2',
      text: 'Die Gruppe ist jetzt in „Keller“. Hingehen',
    });
    expect(groupMoved(at('s1', null, null), at('s1', 's2', null))?.text).toBe(
      'Mira: jetzt in „Keller“. Hingehen',
    );
  });

  it('schweigt, wenn die SL schon dort ist, nur blättert oder jemand mitspielt', () => {
    expect(groupMoved(at('s2', null, null), at('s2', 's2', 's2'))).toBeNull();
    expect(groupMoved(at('s1', null, null), at('s2', null, null))).toBeNull();
    expect(groupMoved(at('s1', null, null, 'player'), at('s1', 's2', 's2', 'player'))).toBeNull();
  });
});
