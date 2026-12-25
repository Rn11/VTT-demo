import { describe, expect, it } from 'vitest';
import { layoutZones, zoneSpot, type Scene, type Token, type ZoneInput } from '@vtt/shared';
import type { GameState } from '../src/lib/store';
import { menuFor } from '../src/lib/openMenu';
import {
  arrivalZone,
  boardGroups,
  gapLabel,
  measuredFrom,
  mayMove,
  movers,
  zoneInputs,
} from '../src/lib/zones';

const input: ZoneInput[] = [
  { name: 'Theke', gap: 'near' },
  { name: 'Tür', gap: 'beside' },
  { name: 'Galerie', gap: 'far', hidden: true },
];
let n = 0;
const zones = layoutZones(input, () => `z${n++}`);
const scene = { id: 's', zones, props: [], lights: [], gridSize: 50 } as unknown as Scene;

const tok = (id: string, zone: number, over: Partial<Token> = {}): Token =>
  ({
    id,
    sceneId: 's',
    name: id,
    ownerPlayerId: null,
    characterId: null,
    conditions: [],
    ...zoneSpot(zones[zone]!),
    ...over,
  }) as unknown as Token;

const state = (tokens: Token[], over: object = {}): GameState =>
  ({
    me: { role: 'player', playerId: 'p' },
    adventure: { paused: false },
    players: {},
    characters: {},
    scenes: { s: scene },
    tokens: Object.fromEntries(tokens.map((x) => [x.id, x])),
    combat: { active: false, currentId: null, combatants: [] },
    selectedTokenId: null,
    selectedTokenIds: [],
    ...over,
  }) as unknown as GameState;
const ids = (list: readonly Token[]) => list.map((x) => x.id);
const own = { ownerPlayerId: 'p' };

describe('Gruppen ohne Karte', () => {
  it('sortiert Figuren in ihre Gruppen, Spielerfiguren zuerst', () => {
    const list = [tok('Ork 10', 0), tok('Ork 2', 0), tok('Zoe', 0, own), tok('Wirt', 1)];
    const { groups, apart } = boardGroups(scene, state(list).tokens);
    expect(groups.map((g) => ids(g.tokens))).toEqual([['Zoe', 'Ork 2', 'Ork 10'], ['Wirt'], []]);
    expect(apart).toEqual([]);
  });

  it('zeigt die eigene Figur abseits, wenn der Spieler ihre Gruppe nicht kennt', () => {
    const known = { id: 's', zones: zones.slice(0, 2) };
    const { groups, apart } = boardGroups(known, state([tok('Ada', 2, own)]).tokens);
    expect(groups.flatMap((g) => g.tokens)).toEqual([]);
    expect(ids(apart)).toEqual(['Ada']);
  });

  it('nennt den Abstand als Stufe und in Metern', () => {
    const [a, b, c] = zones.map((z) => z.at);
    expect(gapLabel(a!, a!)).toBe('hier');
    expect(gapLabel(a!, b!)).toBe('direkt daneben · 1,5 m');
    expect(gapLabel(c!, b!)).toBe('fern · 18 m');
  });

  it('schickt die einzige eigene Figur auch, während ein Ziel gewählt ist', () => {
    const list = [tok('Ada', 0, own), tok('Ork', 1)];
    const aimed = { selectedTokenId: 'Ork', selectedTokenIds: ['Ork'] };
    expect(ids(movers(state(list, aimed), 's'))).toEqual(['Ada']);
    // Zwei eigene: erst wählen.
    const two = [...list, tok('Wolf', 0, own)];
    expect(movers(state(two, aimed), 's')).toEqual([]);
    const wolf = { selectedTokenId: 'Wolf', selectedTokenIds: ['Wolf'] };
    expect(ids(movers(state(two, wolf), 's'))).toEqual(['Wolf']);
  });

  it('die SL verschiebt nur Gewähltes, Zuschauer und Angehaltene nichts', () => {
    const list = [tok('Ada', 0, own), tok('Ork', 1)];
    const gm = { me: { role: 'gm' } };
    expect(movers(state(list, gm), 's')).toEqual([]);
    const all = { ...gm, selectedTokenIds: ['Ada', 'Ork'] };
    expect(ids(movers(state(list, all), 's'))).toEqual(['Ada', 'Ork']);
    expect(movers(state(list, { adventure: { paused: true } }), 's')).toEqual([]);
    const eyes = state(list, { me: { role: 'player', playerId: 'p', spectator: true } });
    expect(mayMove(eyes, list[0]!)).toBe(false);
    expect(mayMove(state(list), tok('Ada', 0, { ...own, locked: true }))).toBe(false);
  });

  it('misst Abstände von der eigenen Figur, bei der SL von der gewählten', () => {
    const list = [tok('Ada', 0, own), tok('Ork', 1)];
    const aimed = { selectedTokenId: 'Ork', selectedTokenIds: ['Ork'] };
    expect(measuredFrom(state(list, aimed), 's')?.id).toBe('Ada');
    expect(measuredFrom(state(list, { ...aimed, me: { role: 'gm' } }), 's')?.id).toBe('Ork');
    expect(measuredFrom(state(list, { me: { role: 'gm' } }), 's')).toBeNull();
  });

  it('neue Figuren kommen in die gewählte Gruppe, sonst in die erste', () => {
    expect(arrivalZone(scene, zones[1]!.id)?.name).toBe('Tür');
    expect(arrivalZone(scene, 'gelöscht')?.name).toBe('Theke');
  });

  it('Gespeichertes wird unverändert wieder zur Eingabe', () => {
    expect(layoutZones(zoneInputs(zones), () => 'neu')).toEqual(zones);
  });

  it('bietet im Menü kein Signal an, das eine Karte braucht', () => {
    const { actions } = menuFor(state([tok('Ork', 0)], { me: { role: 'gm' } }), scene, {
      tokenId: 'Ork',
      selected: [],
    });
    expect(actions).toContain('hide');
    expect(actions).not.toContain('ping');
  });
});
