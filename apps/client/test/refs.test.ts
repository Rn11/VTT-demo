import { describe, expect, it } from 'vitest';
import type { Me } from '@vtt/shared';
import { applyFormat, completeRef, openRef } from '../src/lib/formatEdit';
import { findRef, playersSee, suggestRefs } from '../src/lib/refs';
import type { SearchState } from '../src/lib/search';

const gm = { role: 'gm', playerId: null } as unknown as Me;
const player = { role: 'player', playerId: 'p1' } as unknown as Me;
const watcher = { ...player, spectator: true } as Me;

const state = (me: Me, patch: object = {}): SearchState =>
  ({
    me,
    adventure: { activeSceneId: 's1' },
    players: {},
    scenes: {
      s1: { id: 's1', name: 'Krypta', pins: [{ id: 'n', title: 'Sarg', text: '', visible: true }] },
    },
    characters: {
      c1: { id: 'c1', name: 'Brunhild', templateId: 'dnd5e', ownerPlayerId: 'p1', items: [] },
    },
    handouts: { h1: { id: 'h1', title: 'Brief', body: '', folder: '', visibility: 'none' } },
    notes: { n1: { id: 'n1', title: 'Brief', body: '', folder: '' } },
    quests: [],
    journal: {},
    playerNotes: {},
    lore: {},
    houseRules: {},
    rollTables: { t1: { id: 't1', name: 'Gerüchte', rows: [] } },
    compendium: {},
    ...patch,
  }) as unknown as SearchState;

describe('Verweise auflösen', () => {
  it('nimmt die Fassung des Regelstands; die andere nur, wenn es keine eigene gibt', () => {
    const now = state(gm, { adventure: { activeSceneId: 's1', edition: '2024' } });
    expect(findRef(state(gm), 'Wunden heilen')?.id).toBe('srd-s-cure-wounds');
    expect(findRef(now, 'Wunden heilen')?.id).toBe('srd24-s-cure-wounds');
    expect(findRef(state(gm), 'Muskete')?.id).toBe('srd24-i-musket');
    expect(suggestRefs(state(gm), 'Muskete', false)).toEqual([]);
    expect(suggestRefs(now, 'Muskete', false).map((h) => h.id)).toEqual(['srd24-i-musket']);
  });

  it('findet Eigenes und Kompendium, Eigenes zuerst', () => {
    const s = state(gm);
    expect(findRef(s, 'krypta')).toMatchObject({ kind: 'scene', id: 's1' });
    expect(findRef(s, ' BRIEF ')?.kind).toBe('handout');
    expect(findRef(s, 'Gerüchte')?.kind).toBe('table');
    expect(findRef(s, 'Goblin')?.kind).toBe('compendium');
    expect(findRef(s, 'Fireball')?.id).toBe(findRef(s, 'Feuerball')?.id);
    expect(findRef(s, 'Sarg')).toMatchObject({ kind: 'pin', id: 'n', sceneId: 's1' });
    expect(findRef(s, 'Gibt es nicht')).toBeNull();
  });

  it('Spieler springen nicht zu Szenen und Monstern, Zuschauer nicht ins Kompendium', () => {
    expect(findRef(state(player), 'Krypta')).toBeNull();
    expect(findRef(state(player), 'Goblin')).toBeNull();
    expect(findRef(state(player), 'Feuerball')).not.toBeNull();
    expect(findRef(state(watcher), 'Feuerball')).toBeNull();
  });

  it('Aufgaben und Regelhilfe sind Ziele, Älteres geht bei gleichem Namen vor', () => {
    const quest = (id: string, title: string, shown: boolean) => ({
      id,
      title,
      shown,
      text: '',
      status: 'open',
    });
    const quests = [quest('q1', 'Rettet Mia', true), quest('q2', 'Brief', false)];
    const s = state(gm, { quests });
    expect(findRef(s, 'rettet mia')).toMatchObject({ kind: 'quest', id: 'q1' });
    expect(findRef(s, 'Brief')?.kind).toBe('handout');
    expect(findRef(s, 'Deckung')?.kind).toBe('rule');
    expect(findRef(state(watcher), 'Deckung')?.kind).toBe('rule');
    expect(playersSee(s, findRef(s, 'Deckung')!)).toBe(true);
    expect(playersSee(s, findRef(s, 'Rettet Mia')!)).toBe(true);
    const hidden = state(gm, { quests: [quest('q1', 'Rettet Mia', false)] });
    expect(playersSee(hidden, findRef(hidden, 'Rettet Mia')!)).toBe(false);
  });

  it('Kartennotizen: ohne Titel kein Ziel, für alle nur aufgedeckt auf der aktiven Szene', () => {
    const pin = (id: string, title: string, visible: boolean) => ({ id, title, visible, text: '' });
    const s = state(gm, {
      scenes: {
        s1: { id: 's1', name: 'A', pins: [pin('a', 'Offen', true), pin('b', 'Falle', false)] },
        s2: { id: 's2', name: 'B', pins: [pin('c', 'Woanders', true), pin('d', '', true)] },
      },
    });
    const seen = (name: string) => playersSee(s, findRef(s, name)!);
    expect([seen('Offen'), seen('Falle'), seen('Woanders')]).toEqual([true, false, false]);
    expect(findRef(s, 'Kartennotiz')).toBeNull();
  });

  it('Hausregeln sind Ziele und gehen eingebauten Regeln vor, für alle nur freigegebene', () => {
    const rule = (id: string, title: string, shown: boolean) => ({ id, title, shown, body: '' });
    const s = state(gm, {
      houseRules: { r1: rule('r1', 'Deckung', true), r2: rule('r2', 'Zeitdruck', false) },
    });
    expect(findRef(s, 'Deckung')).toMatchObject({ kind: 'houseRule', id: 'r1' });
    expect(playersSee(s, findRef(s, 'Deckung')!)).toBe(true);
    expect(playersSee(s, findRef(s, 'Zeitdruck')!)).toBe(false);
    expect(suggestRefs(s, 'zeitd', true)).toEqual([]);
  });

  it('folgt Änderungen am Zustand', () => {
    const s = state(gm);
    expect(findRef(s, 'Turm')).toBeNull();
    const next = { ...s, scenes: { s2: { id: 's2', name: 'Turm', pins: [] } } } as never;
    expect(findRef(next, 'Turm')?.id).toBe('s2');
  });

  it('schlägt vor, im Tagebuch nur für Spieler Sichtbares', () => {
    const s = state(gm);
    expect(suggestRefs(s, 'brie', false).map((h) => h.kind)).toEqual(['handout']);
    expect(suggestRefs(s, 'brie', true)).toEqual([]);
    expect(suggestRefs(s, 'brunh', true).map((h) => h.title)).toEqual(['Brunhild']);
    expect(playersSee(s, findRef(s, 'Goblin')!)).toBe(false);
    expect(suggestRefs(s, ' ', false)).toEqual([]);
  });
});

describe('Verweise schreiben', () => {
  it('fasst die Auswahl ein oder öffnet leere Klammern', () => {
    expect(applyFormat({ text: 'Zu Turm hin', start: 3, end: 8 }, 'ref', '')).toEqual({
      text: 'Zu [[Turm]] hin',
      start: 9,
      end: 9,
    });
    expect(applyFormat({ text: 'ab', start: 1, end: 1 }, 'ref', '')).toEqual({
      text: 'a[[]]b',
      start: 3,
      end: 3,
    });
  });

  it('erkennt den angefangenen Verweis und setzt den Vorschlag ein', () => {
    expect(openRef('Zu [[Kry', 8)).toEqual({ from: 5, query: 'Kry' });
    expect(openRef('Zu [[Kry]] ', 11)).toBeNull();
    expect(openRef('Zu [[', 5)).toBeNull();
    expect(completeRef('Zu [[Kry', 8, 5, 'Krypta').text).toBe('Zu [[Krypta]]');
    expect(completeRef('Zu [[Kry]] hin', 8, 5, 'Krypta')).toEqual({
      text: 'Zu [[Krypta]] hin',
      start: 13,
      end: 13,
    });
    expect(completeRef('[[Kry|dort]]', 5, 2, 'Krypta')).toEqual({
      text: '[[Krypta|dort]]',
      start: 15,
      end: 15,
    });
    // In einer Tabelle trennt der Strich Zellen.
    expect(completeRef('| [[Kry | b |', 7, 4, 'Krypta').text).toBe('| [[Krypta]] | b |');
  });
});
