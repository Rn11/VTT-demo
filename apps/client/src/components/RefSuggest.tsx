import { useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { suggestRefs } from '../lib/refs';
import type { SearchHit } from '../lib/search';
import { useGame } from '../lib/store';
import { t } from '../i18n';
import { Icon } from './Icon';

/** Vorschläge zum angefangenen Verweis `[[…` unter dem Textfeld. */
export function RefSuggest({
  query,
  shared,
  onPick,
}: {
  query: string;
  /** Nur Ziele, die auch die Spieler sehen (Tagebuch: alle lesen den getippten Text). */
  shared: boolean;
  onPick: (hit: SearchHit) => void;
}) {
  const known = useGame(
    useShallow((s) => ({
      me: s.me,
      adventure: s.adventure,
      players: s.players,
      scenes: s.scenes,
      characters: s.characters,
      handouts: s.handouts,
      notes: s.notes,
      journal: s.journal,
      rollTables: s.rollTables,
      compendium: s.compendium,
    })),
  );
  const hits = useMemo(() => suggestRefs(known, query, shared), [known, query, shared]);
  if (hits.length === 0) return null;
  return (
    <div className="ref-suggest" role="group" aria-label={t('refSuggest')}>
      {hits.map((h) => (
        <button
          key={`${h.kind}:${h.id}`}
          type="button"
          className="secondary small"
          title={t(h.label)}
          data-testid="ref-suggest"
          // Fokus und Schreibmarke bleiben im Textfeld.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onPick(h)}
        >
          <Icon name={h.icon} size={14} /> {h.title}
        </button>
      ))}
    </div>
  );
}
