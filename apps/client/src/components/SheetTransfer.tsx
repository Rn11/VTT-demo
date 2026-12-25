import { useEffect, useRef, useState } from 'react';
import type { Character } from '@vtt/shared';
import { characterFileUrl, importCharacterFile } from '../lib/api';
import { useGame } from '../lib/store';
import { t } from '../i18n';
import { SheetLogButton } from './SheetLog';
import { SheetPrint } from './SheetPrint';

/** Bogen mitnehmen: als Datei sichern (Besitzer und SL) oder drucken; daneben sein Verlauf. */
export function SheetTransfer({ c, editable }: { c: Character; editable: boolean }) {
  const adventureId = useGame((s) => s.adventure?.id);
  const [printing, setPrinting] = useState(0);
  return (
    <div className="row">
      {editable && adventureId && (
        <a
          className="button secondary"
          href={characterFileUrl(adventureId, c.id)}
          title={t('characterSaveHint')}
          download
        >
          {t('characterSave')}
        </a>
      )}
      <button type="button" className="secondary" onClick={() => setPrinting((n) => n + 1)}>
        {t('characterPrint')}
      </button>
      {editable && c.ownerPlayerId && <SheetLogButton key={c.id} c={c} />}
      {printing > 0 && <SheetPrint c={c} request={printing} />}
    </div>
  );
}

/** Gesicherten Charakter laden (nur SL). */
export function CharacterLoad({ onLoaded }: { onLoaded: (id: string) => void }) {
  const adventureId = useGame((s) => s.adventure?.id);
  const input = useRef<HTMLInputElement>(null);
  const mounted = useRef(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    mounted.current = true;
    return () => void (mounted.current = false);
  }, []);

  const load = async (file: File | undefined) => {
    if (!file || !adventureId) return;
    setBusy(true);
    setError(null);
    try {
      const id = await importCharacterFile(adventureId, file);
      // Fenster inzwischen geschlossen: Bogen steht in der Liste, aber nicht ungefragt öffnen.
      if (mounted.current) onLoaded(id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack">
      <div className="row">
        <button
          type="button"
          className="secondary"
          disabled={busy}
          onClick={() => input.current?.click()}
        >
          {busy ? t('loading') : t('characterLoad')}
        </button>
        {error && (
          <span className="error-text" role="alert">
            {error}
          </span>
        )}
      </div>
      <span className="muted small">{t('characterLoadHint')}</span>
      {/* Ohne `accept`: iOS graut unbekannte Endungen sonst aus. */}
      <input
        ref={input}
        type="file"
        hidden
        data-testid="character-file"
        onChange={(e) => {
          void load(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
    </div>
  );
}
