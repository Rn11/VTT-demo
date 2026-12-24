import { describe, expect, it } from 'vitest';
import { filterEntries } from '../src/lib/compendium';

const ids = (query: string, filter: Parameters<typeof filterEntries>[3]) =>
  filterEntries([], 'spell', query, { system: 'dnd5e', ...filter }).map((e) => e.id);

describe('Kompendium-Liste nach Regelstand', () => {
  it('zeigt eine Fassung oder beide, die des Abenteuers zuerst', () => {
    expect(ids('Wunden heilen', { edition: '2014' })[0]).toBe('srd-s-cure-wounds');
    expect(ids('Wunden heilen', { edition: '2024' })[0]).toBe('srd24-s-cure-wounds');
    expect(ids('Wunden heilen', { preferEdition: '2024' }).slice(0, 2)).toEqual([
      'srd24-s-cure-wounds',
      'srd-s-cure-wounds',
    ]);
  });

  it('Monster je Regelstand, umbenannte auch unter dem alten Namen', () => {
    const monsters = (query: string, edition: '2014' | '2024') =>
      filterEntries([], 'monster', query, { edition }).map((e) => e.id);
    expect(monsters('Aboleth', '2014')).toEqual(['srd-m-aboleth']);
    expect(monsters('Aboleth', '2024')).toEqual(['srd24-m-aboleth']);
    expect(monsters('Käferschwarm', '2024')).toEqual(['srd24-m-swarm-of-insects']);
  });

  it('Gemeinsames steht in beiden, Neues nur in 2024', () => {
    for (const edition of ['2014', '2024'] as const)
      expect(ids('Segnen', { edition })).toContain('srd-s-bless');
    expect(ids('Eismesser', { edition: '2014' })).toEqual([]);
    expect(ids('Eismesser', { edition: '2024' })).toEqual(['srd24-s-ice-knife']);
  });
});
