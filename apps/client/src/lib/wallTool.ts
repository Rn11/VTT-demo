import { create } from 'zustand';

interface WallTool {
  /** Oberkante der nächsten Wand oder Tür in Feldern; null = bis zur Decke. */
  top: number | null;
  /** Klick ändert die Höhe vorhandener Wände, statt neue zu zeichnen. */
  edit: boolean;
  set(patch: Partial<Pick<WallTool, 'top' | 'edit'>>): void;
}

/** Wand-Werkzeug der SL (nur im Browser). */
export const useWallTool = create<WallTool>((set) => ({
  top: null,
  edit: false,
  set: (patch) => set(patch),
}));
