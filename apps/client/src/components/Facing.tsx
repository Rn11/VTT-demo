import type { ReactNode } from 'react';
import { facingOf, useTableDevice } from '../lib/tableScreen';
import { useGame } from '../lib/store';

/**
 * Leisten über der Karte in Leserichtung des Tisch-Bildschirms: eine Fläche über dem ganzen Feld, die
 * sich dreht. Ohne Drehung ist sie fürs Layout nicht da.
 */
export function Facing({ children }: { children: ReactNode }) {
  const device = useTableDevice((s) => s.device);
  const turn = useGame((s) => facingOf(s.me, device));
  return (
    <div className="facing" data-turn={turn}>
      {children}
    </div>
  );
}
