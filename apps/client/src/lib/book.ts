import { rulebook, type CompendiumEntry, type Rulebook } from '@vtt/shared';
import { useGame, type GameState } from './store';

type Entries = GameState['compendium'];
const books = new WeakMap<Entries, Rulebook>();

/** Regelbuch des Abenteuers; je Stand des Kompendiums einmal gebaut. */
export function bookOf({ compendium }: Pick<GameState, 'compendium'>): Rulebook {
  const known = books.get(compendium);
  if (known) return known;
  const own: CompendiumEntry[] = Object.values(compendium);
  const book = rulebook(own);
  books.set(compendium, book);
  return book;
}

/** SRD samt eigenen Klassen, Völkern und Hintergründen des Abenteuers. */
export const useBook = (): Rulebook => useGame(bookOf);
