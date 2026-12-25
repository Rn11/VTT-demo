import { useState } from 'react';
import { createPortal } from 'react-dom';
import { imageAlt, type TextImage } from '@vtt/shared';
import { useGame } from '../lib/store';
import { t } from '../i18n';
import { AssetImage } from './MovingImage';
import { ImagePicker, Modal } from './ui';

/** Bild `![…](bild:ID)` im Text; Klick öffnet es groß. Fehlt es, steht dort die Beschreibung. */
export function TextImageView({ image: { id, alt } }: { image: TextImage }) {
  const isGm = useGame((s) => s.me?.role === 'gm');
  // Nur die SL kennt die Bibliothek; Spielern sagt der Server, ob sie das Bild bekommen.
  const missing = useGame((s) => s.me?.role === 'gm' && s.assets[id]?.kind !== 'image');
  const [failedId, setFailedId] = useState<string | null>(null);
  if (missing || failedId === id)
    return isGm ? (
      <span className="ref-missing" title={t('textImageMissing')}>
        {alt || t('textImage')}
      </span>
    ) : (
      alt
    );
  return (
    // Klick gilt dem Bild, nicht der Fläche darunter (Bühne schließt bei Klick).
    <span className="md-image" data-testid="text-image" onClick={(e) => e.stopPropagation()}>
      <AssetImage assetId={id} alt={alt || t('textImage')} link onError={() => setFailedId(id)} />
    </span>
  );
}

/** Bild aus der Bibliothek wählen oder hochladen und beschreiben (nur SL). */
export function TextImageDialog({
  onInsert,
  onClose,
}: {
  /** false = passt nicht mehr in den Text. */
  onInsert: (id: string, alt: string) => boolean;
  onClose: () => void;
}) {
  const assets = useGame((s) => s.assets);
  const [id, setId] = useState<string | null>(null);
  /** null = noch nichts getippt: Name der Datei. */
  const [typed, setTyped] = useState<string | null>(null);
  const alt = typed ?? imageAlt((id && assets[id]?.name) || '');
  const [full, setFull] = useState(false);
  const insert = () => {
    if (id) setFull(!onInsert(id, alt));
  };
  // Außerhalb des Formulars, in dem das Textfeld steht (Handout, Personen und Orte).
  return createPortal(
    <Modal title={t('textImageInsert')} onClose={onClose}>
      <div className="stack" data-testid="text-image-dialog">
        <ImagePicker value={id} onChange={setId} label={t('textImage')} />
        <label>
          {t('textImageAlt')}
          <input
            value={alt}
            maxLength={120}
            onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              e.preventDefault();
              insert();
            }}
          />
          <span className="muted small">{t('textImageAltHint')}</span>
        </label>
        {full && (
          <p className="error" role="alert">
            {t('textImageFull')}
          </p>
        )}
        <div className="row end">
          <button type="button" className="secondary" onClick={onClose}>
            {t('cancel')}
          </button>
          <button type="button" disabled={!id} onClick={insert}>
            {t('textImageInsert')}
          </button>
        </div>
      </div>
    </Modal>,
    document.body,
  );
}
