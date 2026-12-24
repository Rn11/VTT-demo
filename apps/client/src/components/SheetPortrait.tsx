import { useRef, useState } from 'react';
import type { Character } from '@vtt/shared';
import { assetUrl, deletePortrait, uploadPortrait } from '../lib/api';
import { useGame } from '../lib/store';
import { tokenRing } from '../lib/tokenRing';
import { t } from '../i18n';
import { CropDialog, type CropSource } from './CropDialog';
import { realOwner } from '../lib/standIn';

const NPC_RING = '#8a7a5c';

/** Rundes Porträt eines Charakters; ohne Bild nichts. */
export function PortraitThumb({ c }: { c: Character }) {
  return c.portrait ? (
    <img className="portrait-thumb" src={assetUrl(c.portrait, true)} alt="" draggable={false} />
  ) : null;
}

/** Porträt im Bogenkopf: hochladen (mit Zuschnitt), ändern, entfernen. */
export function SheetPortrait({ c, editable }: { c: Character; editable: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const adventureId = useGame((s) => s.adventure?.id);
  const ownerColor = useGame((s) => s.players[realOwner(c) ?? '']?.color ?? null);
  const [source, setSource] = useState<CropSource | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remove = async () => {
    if (!adventureId) return;
    setBusy(true);
    setError(null);
    try {
      await deletePortrait(adventureId, c.id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!editable) return <PortraitThumb c={c} />;
  return (
    <div className="sheet-portrait" role="group" aria-label={t('portrait')}>
      <PortraitThumb c={c} />
      <button
        type="button"
        className="secondary"
        title={t('portraitHint')}
        onClick={() => input.current?.click()}
      >
        {c.portrait ? t('portraitChange') : t('portraitUpload')}
      </button>
      {c.portrait && (
        <button
          type="button"
          className="icon"
          aria-label={t('portraitRemove')}
          title={t('portraitRemove')}
          disabled={busy}
          onClick={() => void remove()}
        >
          ✕
        </button>
      )}
      {error && (
        <span className="error-text" role="alert">
          {error}
        </span>
      )}
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        data-testid="portrait-file"
        onChange={(e) => {
          const file = e.target.files?.[0];
          setError(null);
          if (file) setSource({ data: file, name: 'portrait' });
          e.target.value = '';
        }}
      />
      {source && (
        <CropDialog
          source={source}
          ring={tokenRing({ color: NPC_RING, stance: 'none' }, ownerColor)}
          onClose={() => setSource(null)}
          upload={(id, file) => uploadPortrait(id, c.id, file)}
          onDone={() => setSource(null)}
        />
      )}
    </div>
  );
}
