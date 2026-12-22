import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Token } from '@vtt/shared';
import type { GameState } from '../src/lib/store';

// Der Store hängt sich zur Fehlersuche an `window` (Tests laufen ohne Browser).
vi.stubGlobal('window', {});
const { useGame } = await import('../src/lib/store');

const tok = (id: string, sceneId: string) => ({ id, sceneId, name: id }) as Token;

describe('Auswahl beim Stockwerkswechsel', () => {
  afterEach(() => useGame.getState().reset());

  it('SL: Figur, die das gezeigte Stockwerk verlässt, fällt aus der Auswahl', () => {
    useGame.setState({
      me: { role: 'gm', playerId: null, name: 'SL' } as GameState['me'],
      viewSceneId: 'eg',
      tokens: { ada: tok('ada', 'eg'), ork: tok('ork', 'eg') },
      selectedTokenId: 'ada',
      selectedTokenIds: ['ork', 'ada'],
    });
    const { apply } = useGame.getState();
    apply({ type: 'upsert', kind: 'token', item: { ...tok('ork', 'eg'), x: 5 } });
    expect(useGame.getState().selectedTokenIds).toEqual(['ork', 'ada']);
    apply({ type: 'upsert', kind: 'token', item: tok('ada', 'og') });
    expect(useGame.getState()).toMatchObject({ selectedTokenId: 'ork', selectedTokenIds: ['ork'] });
  });
});
