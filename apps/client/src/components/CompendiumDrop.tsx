import { useMemo } from 'react';
import { useGame } from '../lib/store';
import { droppableCharacters, entryName } from '../lib/compendium';
import { DROP_CHARACTER_ATTR, useCompendiumDrag } from '../lib/compendiumDrag';
import { t } from '../i18n';

/** Höchstens so viele Bogen-Chips in der Ablageleiste (Rest über Figuren auf der Karte). */
const CHIPS_MAX = 12;

/**
 * Während des Ziehens aus dem Kompendium: Vorschau am Zeiger und Ablageleiste mit den erlaubten Bögen
 * (Bögen liegen in einem anderen Reiter und sind beim Ziehen nicht zu sehen). Danach kurze Rückmeldung.
 */
export function CompendiumDrop() {
  const entry = useCompendiumDrag((s) => s.entry);
  const x = useCompendiumDrag((s) => s.x);
  const y = useCompendiumDrag((s) => s.y);
  const target = useCompendiumDrag((s) => s.target);
  const done = useCompendiumDrag((s) => s.done);
  const me = useGame((s) => s.me);
  const characters = useGame((s) => s.characters);
  const chips = useMemo(() => {
    const list = droppableCharacters({ me, characters });
    // Spieler-Charaktere zuerst (SL), dann nach Name.
    return list
      .sort(
        (a, b) =>
          Number(!a.ownerPlayerId) - Number(!b.ownerPlayerId) || a.name.localeCompare(b.name),
      )
      .slice(0, CHIPS_MAX);
  }, [me, characters]);

  // Statusbereich bleibt stehen (Screenreader melden nur Änderungen in vorhandenen Bereichen).
  const status = (
    <div className={done ? 'comp-drop-done' : 'sr-only'} role="status">
      {done}
    </div>
  );
  if (!entry) return <>{status}</>;

  const monster = entry.kind === 'monster';
  const over = target && target.kind !== 'map' ? target : null;
  return (
    <>
      {status}
      <div
        className={`comp-ghost${target ? ' ok' : ''}`}
        style={{ transform: `translate(${x + 14}px, ${y + 14}px)` }}
        aria-hidden="true"
      >
        {entryName(entry)}
        {over && ` → ${over.name}`}
      </div>
      <div className="comp-dropbar" data-testid="comp-dropbar">
        <span className="muted small">{monster ? t('compDropMap') : t('compDropHint')}</span>
        {!monster &&
          chips.map((c) => (
            <span
              key={c.id}
              className={`comp-drop-chip${over?.kind === 'character' && over.id === c.id ? ' over' : ''}`}
              {...{ [DROP_CHARACTER_ATTR]: c.id }}
            >
              {c.name}
            </span>
          ))}
      </div>
    </>
  );
}
