import { useRef, useState } from 'react';
import { importUvtt } from '../lib/api';
import { useGame } from '../lib/store';
import { t } from '../i18n';

/** Endungen von Universal-VTT-Dateien (Dungeondraft, Dungeon Alchemist, DungeonFog u. a.). */
const UVTT_ACCEPT = '.dd2vtt,.uvtt,.df2vtt,.json';

/** Karte samt Raster, Wänden, Türen und Lichtern aus einer .dd2vtt/.uvtt-Datei als neue Szene. */
export function UvttImport() {
  const input = useRef<HTMLInputElement>(null);
  const adventureId = useGame((s) => s.adventure?.id);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ text: string; isError: boolean } | null>(null);

  const handleFile = async (file: File | undefined) => {
    if (!file || !adventureId) return;
    setBusy(true);
    setStatus(null);
    try {
      const r = await importUvtt(adventureId, file);
      useGame.getState().setViewScene(r.sceneId);
      setStatus({
        text: t('uvttImported', { walls: r.walls, doors: r.doors, lights: r.lights }),
        isError: false,
      });
    } catch (e) {
      setStatus({ text: (e as Error).message, isError: true });
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  return (
    <span className="upload">
      <button
        type="button"
        className="secondary"
        disabled={busy}
        title={t('uvttImportHint')}
        onClick={() => input.current?.click()}
      >
        🗺️ {busy ? t('loading') : t('uvttImport')}
      </button>
      <input
        ref={input}
        type="file"
        accept={UVTT_ACCEPT}
        hidden
        data-testid="uvtt-file"
        onChange={(e) => void handleFile(e.target.files?.[0])}
      />
      {status && (
        <span className={status.isError ? 'error-text' : 'muted'} role="status">
          {status.text}
        </span>
      )}
    </span>
  );
}
