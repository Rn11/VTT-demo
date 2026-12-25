import { useState } from 'react';
import type { HandoutVisibility, LoreEntry } from '@vtt/shared';
import { useGame } from '../lib/store';
import { t } from '../i18n';

export interface Visibility {
  visibility: HandoutVisibility;
  /** Fehlt beim Wechsel der Art: Die Auswahl bleibt, wie sie ist. */
  playerIds?: string[];
}

/** Niemand, alle oder ausgewählte Spieler (Handout, Person oder Ort). */
export function VisibilityControl({
  visibility,
  playerIds,
  onChange,
}: {
  visibility: HandoutVisibility;
  playerIds: readonly string[];
  onChange: (next: Visibility) => void;
}) {
  const players = Object.values(useGame((s) => s.players));
  const toggle = (id: string, on: boolean) =>
    onChange({
      visibility: 'some',
      playerIds: on ? [...playerIds, id] : playerIds.filter((x) => x !== id),
    });
  return (
    <div className="visibility">
      <select
        aria-label={t('visibility')}
        value={visibility}
        onChange={(e) => onChange({ visibility: e.target.value as HandoutVisibility })}
      >
        <option value="none">{t('visNone')}</option>
        {/* „Alle“ zuletzt: Mit den Pfeiltasten käme man sonst auf dem Weg zur Auswahl daran vorbei. */}
        <option value="some">{t('visSome')}</option>
        <option value="all">{t('visAll')}</option>
      </select>
      {visibility === 'some' && (
        <div className="player-checks">
          {players.length === 0 && <em>{t('noPlayersYet')}</em>}
          {players.map((p) => (
            <label key={p.id} className="check">
              <input
                type="checkbox"
                checked={playerIds.includes(p.id)}
                onChange={(e) => toggle(p.id, e.target.checked)}
              />
              <span style={{ color: p.color }}>{p.name}</span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

type Share = Pick<LoreEntry, 'shown' | 'playerIds'>;

/** Person oder Ort aufdecken. „Ausgewählte Spieler“ ohne Auswahl ist noch verdeckt. */
export function LoreShare({ value, onChange }: { value: Share; onChange: (share: Share) => void }) {
  const [choosing, setChoosing] = useState(false);
  const { shown, playerIds } = value;
  const some = choosing || playerIds.length > 0;
  return (
    <div className="grow">
      {t('visibility')}
      <VisibilityControl
        visibility={shown ? 'all' : some ? 'some' : 'none'}
        playerIds={playerIds}
        onChange={(next) => {
          setChoosing(next.visibility === 'some');
          onChange({
            shown: next.visibility === 'all',
            playerIds: next.visibility === 'some' ? (next.playerIds ?? []) : [],
          });
        }}
      />
    </div>
  );
}
