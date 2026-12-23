import { beforeEach, describe, expect, it } from 'vitest';
import type { Character } from '@vtt/shared';
import { toggleMeta, withMeta } from '../src/lib/metamagic';
import { useGame } from '../src/lib/store';

const entry = { kind: 'ability', qty: 1, note: '', roll: '', uses: null, usesMax: null };
const sora = {
  id: 'sora',
  name: 'Sora',
  templateId: 'dnd5e',
  values: { class: 'Zauberer 5', metamagic1: 'quickened', metamagic2: 'empowered' },
  items: [
    { ...entry, name: 'Zauberpunkte', uses: 5, usesMax: 5 },
    { ...entry, name: 'Feuerball', level: 3 },
  ],
} as unknown as Character;
const ball = { label: 'Feuerball (Grad 4)', as: 'sora' };

beforeEach(() => {
  useGame.getState().reset();
  const token = { id: 'figur', characterId: 'sora' };
  useGame.setState({
    characters: { sora },
    tokens: { figur: token } as never,
  });
});

describe('gewählte Metamagie', () => {
  it('hängt am nächsten Zauber, bis er bezahlt ist', () => {
    expect(withMeta(ball)).toEqual(ball);
    toggleMeta(sora, 'quickened');
    expect(withMeta(ball)).toEqual({ ...ball, meta: 'quickened' });
    expect(withMeta({ ...ball, as: 'figur' })).toHaveProperty('meta');
    // Abgelehnt: gleicher Vorrat, die Wahl bleibt. Bezahlt: weg.
    expect(withMeta(ball)).toHaveProperty('meta');
    const [points, spell] = sora.items;
    const paid = { ...sora, items: [{ ...points!, uses: 3 }, spell!] };
    useGame.setState({ characters: { sora: paid } });
    expect(withMeta(ball)).toEqual(ball);
    // Nach der Rast wieder gleich viele Punkte: Die alte Wahl kommt nicht zurück.
    useGame.setState({ characters: { sora } });
    expect(withMeta(ball)).toEqual(ball);
  });

  it('nicht bei Schaden, Bereitgehaltenem, anderen Würfen; noch einmal tippen nimmt sie zurück', () => {
    toggleMeta(sora, 'quickened');
    for (const msg of [
      { ...ball, label: 'Feuerball ⚔' },
      { ...ball, readied: true },
      { ...ball, label: 'Dolch' },
      { ...ball, as: 'wer' },
    ])
      expect(withMeta(msg)).toEqual(msg);
    toggleMeta(sora, 'quickened');
    expect(withMeta(ball)).toEqual(ball);
  });
});
