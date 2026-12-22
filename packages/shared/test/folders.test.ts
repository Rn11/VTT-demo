import { describe, expect, it } from 'vitest';
import { clientMessage, groupByFolder, PLAYER_ACTIONS } from '../src';

describe('Ordner', () => {
  it('gruppiert alphabetisch, ohne Ordner zuletzt, Reihenfolge bleibt', () => {
    const items = ['', 'Stadt', 'Kapitel 10', 'Kapitel 2', 'Stadt'].map((folder, n) => ({
      folder,
      n,
    }));
    expect(groupByFolder(items).map((g) => [g.name, g.items.map((i) => i.n)])).toEqual([
      ['Kapitel 2', [3]],
      ['Kapitel 10', [2]],
      ['Stadt', [1, 4]],
      ['', [0]],
    ]);
    expect(groupByFolder([])).toEqual([]);
  });

  it('prüft Namen und lässt nur die SL umbenennen', () => {
    const msg = { type: 'folder.rename', kind: 'note', from: ' Alt ', to: ' ' };
    expect(clientMessage.parse(msg)).toMatchObject({ from: 'Alt', to: '' });
    expect(clientMessage.safeParse({ ...msg, from: ' ' }).success).toBe(false);
    expect(clientMessage.safeParse({ ...msg, to: 'x'.repeat(61) }).success).toBe(false);
    expect(PLAYER_ACTIONS.has('folder.rename')).toBe(false);
  });
});
