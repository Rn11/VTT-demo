import { useRef, useState } from 'react';
import { animationFormat } from '@vtt/shared';
import { isAnimatedFile } from '../lib/animatedFile';
import { assetUrl, uploadAsset } from '../lib/api';
import { useGame } from '../lib/store';
import type { Ring } from '../lib/tokenRing';
import { t } from '../i18n';
import { CropDialog, type CropSource } from './CropDialog';
import { IMAGE_ACCEPT, ImagePicker } from './ui';

interface Props {
  value: string | null;
  onChange: (id: string | null) => void;
  /** Ring der Figur für die Vorschau. */
  ring: Ring;
}

/** Bildauswahl für Figuren: neue Bilder und vorhandene laufen durch den Zuschnitt-Dialog. */
export function TokenImagePicker({ value, onChange, ring }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const current = useGame((s) => (value ? s.assets[value] : undefined));
  const adventureId = useGame((s) => s.adventure?.id);
  const [source, setSource] = useState<CropSource | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** Bewegte Dateien gehen ohne Zuschnitt hoch, sonst bliebe nur ein Standbild. */
  const pick = async (file: File) => {
    setError(null);
    setBusy(true);
    try {
      if (adventureId && (await isAnimatedFile(file)))
        onChange((await uploadAsset(adventureId, file)).id);
      else setSource({ data: file, name: file.name.replace(/\.[^.]+$/, '') });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <ImagePicker
        value={value}
        onChange={onChange}
        actions={
          <>
            {value && current && !animationFormat(value) && (
              <button
                type="button"
                className="secondary"
                onClick={() => setSource({ data: assetUrl(value), name: current.name })}
              >
                {t('cropAction')}
              </button>
            )}
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={() => input.current?.click()}
            >
              {busy ? t('loading') : t('uploadImage')}
            </button>
            {error && <span className="error-text">{error}</span>}
          </>
        }
      />
      <input
        ref={input}
        type="file"
        accept={IMAGE_ACCEPT}
        hidden
        data-testid="token-image-file"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void pick(file);
          e.target.value = '';
        }}
      />
      {source && (
        <CropDialog
          source={source}
          ring={ring}
          onClose={() => setSource(null)}
          upload={uploadAsset}
          onDone={(asset) => {
            onChange(asset.id);
            setSource(null);
          }}
        />
      )}
    </>
  );
}
