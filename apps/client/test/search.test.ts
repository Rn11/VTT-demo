import { describe, expect, it } from 'vitest';
import type { Character, CompendiumEntry, Handout, Me, Note, Scene } from '@vtt/shared';
import { linkTargets, search, type SearchState } from '../src/lib/search';

const gm = { role: 'gm', playerId: null } as unknown as Me;
const player = { role: 'player', playerId: 'p1' } as unknown as Me;

const pin = (id: string, title: string, text = '') => ({ id, title, text, x: 1, y: 2 });
const scene = (id: string, name: string, pins: object[] = []) =>
  ({ id, name, pins }) as unknown as Scene;
const note = (id: string, title: string, body = '', folder = '') =>
  ({ id, title, body, folder }) as Note;

const state = (patch: object = {}): SearchState =>
  ({
    me: gm,
    adventure: { activeSceneId: 's1' },
    players: { p1: { id: 'p1', name: 'Alex' } },
    scenes: {
      s1: scene('s1', 'Taverne', [pin('pin1', 'Theke')]),
      s2: scene('s2', 'Krypta', [pin('pin2', 'Sarg', 'Hier liegt der Vampirfürst')]),
    },
    characters: {
      c1: {
        id: 'c1',
        name: 'Brunhild',
        templateId: 'dnd5e',
        ownerPlayerId: 'p1',
        items: [{ name: 'Kletterseil' }],
      } as unknown as Character,
    },
    handouts: { h1: { id: 'h1', title: 'Brief', body: 'Komm zur Krypta', folder: '' } as Handout },
    notes: {},
    quests: [],
    journal: {},
    playerNotes: {},
    lore: {},
    houseRules: {},
    rollTables: {},
    compendium: {},
    ...patch,
  }) as SearchState;

const ids = (s: SearchState, q: string) => search(s, q).map((h) => h.id);

describe('Suche', () => {
  it('zeigt vom Kompendium nur den Regelstand des Abenteuers', () => {
    const now = state({ adventure: { activeSceneId: 's1', edition: '2024' } });
    expect(ids(state(), 'wunden heilen')).toContain('srd-s-cure-wounds');
    expect(ids(state(), 'wunden heilen')).not.toContain('srd24-s-cure-wounds');
    expect(ids(now, 'wunden heilen')).toContain('srd24-s-cure-wounds');
    expect(ids(now, 'wunden heilen')).not.toContain('srd-s-cure-wounds');
  });

  it('leere Eingabe findet nichts', () => {
    expect(search(state(), '   ')).toEqual([]);
  });

  it('Titel vor Text, mit Ausschnitt um die Fundstelle', () => {
    const hits = search(state(), 'krypta');
    expect(hits.map((h) => h.id)).toEqual(['s2', 'h1', 'pin2']);
    expect(hits[1]!.detail).toBe('Komm zur Krypta');
  });

  it('findet eigene Notizen; bei der SL steht der Verfasser dabei, Verweisziel sind sie dort nicht', () => {
    const playerNotes = {
      n1: { id: 'n1', playerId: 'p1', title: 'Verdacht', body: 'Der Graf lügt', shared: true },
    };
    const own = state({ me: { role: 'player', playerId: 'p1', name: 'Alex' }, playerNotes });
    expect(search(own, 'graf')).toMatchObject([{ kind: 'playerNote', id: 'n1' }]);
    expect(linkTargets(own).some((x) => x.hit.id === 'n1')).toBe(true);
    expect(search(state({ playerNotes }), 'verdacht')[0]!.detail).toBe('Alex');
    expect(linkTargets(state({ playerNotes })).some((x) => x.hit.id === 'n1')).toBe(false);
  });

  it('findet Aufgaben in Titel und Text', () => {
    const quests = [
      {
        id: 'q1',
        title: 'Rettet Mia',
        text: 'Sie ist in der **Mühle**',
        status: 'open',
        shown: true,
      },
    ];
    expect(search(state({ quests }), 'mühle')[0]).toMatchObject({
      kind: 'quest',
      id: 'q1',
      detail: 'Sie ist in der Mühle',
    });
  });

  it('alle Wörter müssen vorkommen, Akzente und Groß/klein egal', () => {
    const s = state({ notes: { n1: note('n1', 'Café Zürich', 'Treffpunkt', 'Stadt') } });
    expect(ids(s, 'ZURICH stadt')).toEqual(['n1']);
    expect(ids(s, 'zurich wald')).toEqual([]);
  });

  it('kürzt lange Texte um die Fundstelle', () => {
    const body = `${'a '.repeat(200)}Geheimgang ${'b '.repeat(200)}`;
    const [hit] = search(state({ notes: { n1: note('n1', 'Plan', body) } }), 'geheimgang');
    expect(hit!.detail).toMatch(/^….*Geheimgang.*…$/);
    expect(hit!.detail.length).toBeLessThan(100);
  });

  it('findet Bögen über Besitzer und Gegenstände', () => {
    expect(ids(state(), 'alex')).toContain('c1');
    expect(ids(state(), 'kletterseil')).toContain('c1');
  });

  it('Spieler: keine Szenen, keine Monster, Kartennotizen nur der aktiven Szene', () => {
    const s = state({ me: player });
    expect(ids(s, 'taverne')).toEqual(['pin1']);
    expect(ids(s, 'vampirfürst')).toEqual([]);
    expect(search(s, 'goblin').some((h) => h.label === 'compMonsters')).toBe(false);
    expect(search(state(), 'goblin').some((h) => h.label === 'compMonsters')).toBe(true);
  });

  it('Zuschauer und Spieleransicht bekommen kein Kompendium (Reiter fehlt)', () => {
    const own = { x: { id: 'x', kind: 'item', name: 'Feuerstab', nameEn: '', meta: '' } };
    const s = state({ compendium: own as unknown as Record<string, CompendiumEntry> });
    const books = (st: SearchState, q: string) =>
      search(st, q).filter((h) => h.kind === 'compendium');
    expect(ids(s, 'feuerstab')).toEqual(['x']);
    expect(books({ ...s, me: { ...player, spectator: true } as Me }, 'feuer')).toEqual([]);
    expect(books({ ...s, me: { ...player, preview: 'p1' } as Me }, 'feuer')).toEqual([]);
  });

  it('Kompendium verdrängt eigene Treffer nicht', () => {
    const hits = search(state({ notes: { n1: note('n1', 'X', 'er') } }), 'er');
    expect(hits.length).toBeLessThanOrEqual(40);
    expect(hits.filter((h) => h.kind === 'compendium')).toHaveLength(15);
    expect(hits.some((h) => h.id === 'n1')).toBe(true);
  });

  it('findet Regeln des Systems im Titel und Text, Übersichten der SL nur für sie', () => {
    const rule = (s: SearchState, q: string) => search(s, q).filter((h) => h.kind === 'rule');
    expect(rule(state(), 'betäubt')[0]).toMatchObject({ id: 'cond-stunned', title: 'Betäubt' });
    expect(rule(state(), 'handlungsunfähig bewegungslos').length).toBeGreaterThan(0);
    expect(rule(state(), 'reisetempo').map((h) => h.id)).toEqual(['travel']);
    expect(rule(state({ me: player }), 'reisetempo')).toEqual([]);
  });
});
