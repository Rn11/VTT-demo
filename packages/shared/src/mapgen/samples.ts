import type { MapLayout } from './layout';
import { buildCrypt, buildDungeon, buildTavern, buildTower } from './samples-indoor';
import { normSeed } from './samples-kit';
import { buildBeach, buildCamp, buildCave, buildForest, buildVillage } from './samples-outdoor';

/** Beispielkarten für den Map-Builder; alles im Code erzeugt, deterministisch je Samen. */
export interface SampleMap {
  id: string;
  name: { de: string; en: string };
  w: number;
  h: number;
  /** true: "Neu würfeln" sinnvoll (prozedural) */
  random: boolean;
  build: (seed: number) => MapLayout;
}

export const SAMPLE_MAPS: readonly SampleMap[] = [
  {
    id: 'dungeon',
    name: { de: 'Gewölbe', en: 'Dungeon' },
    w: 32,
    h: 22,
    random: true,
    build: buildDungeon,
  },
  { id: 'cave', name: { de: 'Höhle', en: 'Cave' }, w: 36, h: 26, random: true, build: buildCave },
  {
    id: 'tavern',
    name: { de: 'Taverne', en: 'Tavern' },
    w: 28,
    h: 20,
    random: false,
    build: buildTavern,
  },
  {
    id: 'forest',
    name: { de: 'Waldlichtung', en: 'Forest clearing' },
    w: 36,
    h: 26,
    random: true,
    build: buildForest,
  },
  {
    id: 'village',
    name: { de: 'Dorfplatz', en: 'Village square' },
    w: 40,
    h: 30,
    random: true,
    build: buildVillage,
  },
  {
    id: 'crypt',
    name: { de: 'Krypta', en: 'Crypt' },
    w: 25,
    h: 22,
    random: false,
    build: buildCrypt,
  },
  {
    id: 'camp',
    name: { de: 'Lager in der Ruine', en: 'Ruined camp' },
    w: 30,
    h: 22,
    random: true,
    build: buildCamp,
  },
  {
    id: 'beach',
    name: { de: 'Küste', en: 'Coast' },
    w: 32,
    h: 22,
    random: true,
    build: buildBeach,
  },
  {
    id: 'tower',
    name: { de: 'Festung', en: 'Keep' },
    w: 29,
    h: 30,
    random: false,
    build: buildTower,
  },
];

/** Beispielkarte bauen; null bei unbekannter id. */
export function sampleMap(id: string, seed = 1): MapLayout | null {
  const s = SAMPLE_MAPS.find((m) => m.id === id);
  return s ? s.build(normSeed(seed)) : null;
}
