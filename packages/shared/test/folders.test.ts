import { describe, expect, it } from 'vitest';
import { clientMessage, compareSheets, groupByFolder, PLAYER_ACTIONS } from '../src';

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
    expect(PLAYER_ACTIONS.has('folder.place')).toBe(false);
  });

  it('sortiert nur Szenen und Bögen von Hand', () => {
    const msg = { type: 'folder.place', id: 'a', folder: '', before: null };
    expect(clientMessage.safeParse({ ...msg, kind: 'scene' }).success).toBe(true);
    expect(clientMessage.safeParse({ ...msg, kind: 'character' }).success).toBe(true);
    expect(clientMessage.safeParse({ ...msg, kind: 'note' }).success).toBe(false);
  });

  it('Bögen: von Hand sortierte vor den übrigen nach Namen', () => {
    const sheets = [
      { name: 'Zora' },
      { name: 'Bert', sort: 1 },
      { name: 'Alma' },
      { name: 'Udo', sort: 0 },
    ];
    expect([...sheets].sort(compareSheets).map((s) => s.name)).toEqual([
      'Udo',
      'Bert',
      'Alma',
      'Zora',
    ]);
  });
});
