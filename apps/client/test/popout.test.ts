import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Me } from '@vtt/shared';
import { parsePopout, popoutPath } from '../src/lib/popout';
import { startPopoutGuest, startPopoutHost } from '../src/lib/popoutLink';
import { openHit } from '../src/lib/searchJump';
import type { SearchHit } from '../src/lib/search';
import { useGame } from '../src/lib/store';

describe('Adresse des eigenen Fensters', () => {
  it('hin und zurück', () => {
    for (const target of [
      { kind: 'log' },
      { kind: 'character', id: 'c 1/ä' },
      { kind: 'handout', id: 'h1' },
    ] as const)
      expect(parsePopout(popoutPath('a1', target))).toEqual({ adventureId: 'a1', target });
  });

  it('alles andere ist kein Fenster', () => {
    for (const path of [
      '/a/a1',
      '/a/a1/window/notes/n1',
      '/a/a1/window/character',
      '/a/a1/window/log/x',
      '/a/%E0%A4%A/window/log',
    ])
      expect(parsePopout(path)).toBeNull();
  });
});

/** Gegenseite im selben Prozess: ein nackter Kanal. */
describe('Verbindung zum Spieltisch', () => {
  const gm = { role: 'gm', playerId: null, name: 'SL' } as unknown as Me;
  let other: BroadcastChannel;
  let heard: { type: string; [k: string]: unknown }[];
  let stop: () => void = () => undefined;

  beforeEach(() => {
    useGame.getState().reset();
    heard = [];
    other = new BroadcastChannel('vtt.table.a1');
    other.onmessage = (e) => heard.push((e as MessageEvent).data);
  });
  afterEach(() => {
    stop();
    other.close();
    useGame.getState().reset();
  });

  const hears = (type: string) =>
    vi.waitFor(() => {
      const msg = heard.find((m) => m.type === type);
      expect(msg).toBeDefined();
      return msg!;
    });

  it('Tisch meldet die Auswahl und übernimmt Werkzeuge', async () => {
    useGame.setState({ me: gm });
    stop = startPopoutHost('a1');
    useGame.getState().selectTokens(['t1', 't2']);
    expect(await hears('view')).toMatchObject({ view: { selectedTokenIds: ['t1', 't2'] } });
    other.postMessage({
      type: 'tool',
      n: 'x',
      tool: { mapTool: 'area-place', areaDraft: null, areaMoveId: 'z1' },
    });
    expect(await hears('done')).toMatchObject({ n: 'x' });
    expect(useGame.getState()).toMatchObject({ mapTool: 'area-place', areaMoveId: 'z1' });
  });

  it('nur der zuletzt benutzte Tisch übernimmt, beim Gehen leert er die Auswahl', async () => {
    useGame.setState({ me: gm });
    stop = startPopoutHost('a1');
    other.postMessage({ type: 'lead' });
    const tool = { mapTool: 'area-place', areaDraft: null, areaMoveId: 'z1' };
    other.postMessage({ type: 'tool', n: 'x', tool });
    await new Promise((r) => setTimeout(r, 50));
    expect(heard).toEqual([{ type: 'lead' }]);
    expect(useGame.getState().mapTool).toBe('pan');
    other.postMessage({ type: 'bye' });
    other.postMessage({ type: 'tool', n: 'y', tool });
    expect(await hears('done')).toMatchObject({ n: 'y' });
    stop();
    stop = () => undefined;
    expect(await hears('view')).toMatchObject({ view: { selectedTokenIds: [] } });
  });

  it('in der Spieleransicht schweigt der Tisch', async () => {
    useGame.setState({ me: { ...gm, preview: 'p1' } as unknown as Me });
    stop = startPopoutHost('a1');
    useGame.getState().selectTokens(['t1']);
    other.postMessage({ type: 'hello' });
    await new Promise((r) => setTimeout(r, 50));
    expect(heard).toEqual([{ type: 'lead' }]);
  });

  it('Fenster übernimmt die Auswahl und reicht Kartenwerkzeug und Sprünge weiter', async () => {
    const onTask = vi.fn();
    stop = startPopoutGuest('a1', onTask);
    useGame.setState({ me: gm, tokens: { t1: { id: 't1' } } as never });
    await hears('hello');
    other.postMessage({
      type: 'view',
      view: {
        viewSceneId: 'weg',
        selectedTokenId: 't2',
        selectedTokenIds: ['t1', 't2'],
        attackCover: 'half',
      },
    });
    await vi.waitFor(() => expect(useGame.getState().attackCover).toBe('half'));
    expect(useGame.getState()).toMatchObject({
      viewSceneId: null,
      selectedTokenId: 't2',
      selectedTokenIds: ['t1', 't2'],
    });
    // Antwort an ein anderes Fenster.
    other.postMessage({ type: 'view', to: 'fremd', view: { attackCover: 'auto' } });

    useGame.getState().startAreaMove('z1');
    expect(useGame.getState().mapTool).toBe('pan');
    const tool = await hears('tool');
    expect(tool).toMatchObject({ tool: { mapTool: 'area-place', areaMoveId: 'z1' } });
    other.postMessage({ type: 'done', n: tool.n });
    await vi.waitFor(() => expect(onTask).toHaveBeenCalledWith(true));

    openHit({ kind: 'handout', id: 'h1' } as SearchHit);
    await hears('hit');
    expect(useGame.getState().reveal).toBeNull();
    expect(useGame.getState().attackCover).toBe('half');
    // Niemand antwortet: Hinweis, dass der Spieltisch fehlt.
    await vi.waitFor(() => expect(onTask).toHaveBeenCalledWith(false), { timeout: 3000 });
  });
});
