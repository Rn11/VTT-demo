import { useRef, useState } from 'react';
import { assetUrl } from '../lib/api';
import { useGame } from '../lib/store';
import type { Ring } from '../lib/tokenRing';
import { t } from '../i18n';
import { CropDialog, type CropSource } from './CropDialog';
import { ImagePicker } from './ui';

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
  const [source, setSource] = useState<CropSource | null>(null);

  return (
    <>
      <ImagePicker
        value={value}
        onChange={onChange}
        actions={
          <>
            {value && current && (
              <button
                type="button"
                className="secondary"
                onClick={() => setSource({ data: assetUrl(value), name: current.name })}
              >
                {t('cropAction')}
              </button>
            )}
            <button type="button" className="secondary" onClick={() => input.current?.click()}>
              {t('uploadImage')}
            </button>
          </>
        }
      />
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        data-testid="token-image-file"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) setSource({ data: file, name: file.name.replace(/\.[^.]+$/, '') });
          e.target.value = '';
        }}
      />
      {source && (
        <CropDialog
          source={source}
          ring={ring}
          onClose={() => setSource(null)}
          onDone={(asset) => {
            onChange(asset.id);
            setSource(null);
          }}
        />
      )}
    </>
  );
}
