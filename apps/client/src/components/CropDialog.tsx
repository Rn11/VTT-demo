import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  CROP_MAX_ZOOM,
  clampCrop,
  initialCrop,
  minZoom,
  outputSize,
  panCrop,
  placeImage,
  zoomCrop,
  type Crop,
  type Size,
} from '../lib/crop';
import { useGame } from '../lib/store';
import type { Ring } from '../lib/tokenRing';
import { t } from '../i18n';
import { Modal } from './ui';

export interface CropSource {
  /** Datei oder Adresse eines vorhandenen Bildes. */
  data: Blob | string;
  name: string;
}

interface Props<T> {
  source: CropSource;
  ring: Ring;
  onClose: () => void;
  /** Ausschnitt hochladen; Ergebnis geht an `onDone`. */
  upload: (adventureId: string, file: File) => Promise<T>;
  onDone: (result: T) => void;
}

/** Zeichenfläche der Vorschau in Pixeln (angezeigt kleiner, daher scharf). */
const PREVIEW = 640;
const RING_WIDTH = 26;
const KEY_STEP = 0.04;
const ZOOM_STEP = 1.1;
const WEBP_QUALITY = 0.92;

const sizeOf = (img: HTMLImageElement): Size => ({ w: img.naturalWidth, h: img.naturalHeight });

function drawImage(ctx: CanvasRenderingContext2D, img: HTMLImageElement, crop: Crop, out: number) {
  const p = placeImage(sizeOf(img), crop, out);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, p.x, p.y, p.w, p.h);
}

/** Vorschau: Bild, außerhalb des Kreises abgedunkelt, darüber der Ring. */
function drawPreview(canvas: HTMLCanvasElement, img: HTMLImageElement, crop: Crop, ring: string) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const mid = PREVIEW / 2;
  ctx.clearRect(0, 0, PREVIEW, PREVIEW);
  drawImage(ctx, img, crop, PREVIEW);
  ctx.beginPath();
  ctx.rect(0, 0, PREVIEW, PREVIEW);
  ctx.arc(mid, mid, mid - RING_WIDTH, 0, Math.PI * 2, true);
  ctx.fillStyle = 'rgba(10, 8, 6, 0.72)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(mid, mid, mid - RING_WIDTH / 2, 0, Math.PI * 2);
  ctx.lineWidth = RING_WIDTH;
  ctx.strokeStyle = ring;
  ctx.stroke();
}

/** Ausschnitt als Datei (WebP; Browser ohne WebP-Ausgabe liefern PNG). */
async function renderCrop(img: HTMLImageElement, crop: Crop, name: string): Promise<File> {
  const canvas = document.createElement('canvas');
  const out = outputSize(sizeOf(img), crop);
  canvas.width = out;
  canvas.height = out;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error(t('cropFailed'));
  drawImage(ctx, img, crop, out);
  const blob = await new Promise<Blob | null>((done) =>
    canvas.toBlob(done, 'image/webp', WEBP_QUALITY),
  );
  if (!blob) throw new Error(t('cropFailed'));
  return new File([blob], `${name}.${blob.type.split('/')[1]}`, { type: blob.type });
}

/** Quelle laden; `null`, solange sie lädt. */
function useSourceImage(data: Blob | string, onError: () => void): HTMLImageElement | null {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const failed = useRef(onError);
  failed.current = onError;
  useEffect(() => {
    let live = true;
    const url = typeof data === 'string' ? data : URL.createObjectURL(data);
    const el = new Image();
    el.onload = () => {
      if (!live) return;
      // SVG ohne feste Maße hat keine Pixelgröße.
      if (el.naturalWidth > 0 && el.naturalHeight > 0) setImg(el);
      else failed.current();
    };
    el.onerror = () => live && failed.current();
    el.src = url;
    return () => {
      live = false;
      if (typeof data !== 'string') URL.revokeObjectURL(url);
    };
  }, [data]);
  return img;
}

/** Zuschnitt-Dialog: Bild im Kreis verschieben und vergrößern, dann hochladen. */
export function CropDialog<T>({ source, ring, onClose, upload, onDone }: Props<T>) {
  const adventureId = useGame((s) => s.adventure?.id);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<Crop | null>(null);
  const img = useSourceImage(source.data, () => setError(t('cropFailed')));
  const crop = img && (picked ?? initialCrop(sizeOf(img)));

  useEffect(() => {
    if (canvas.current && img && crop) drawPreview(canvas.current, img, crop, ring.color);
  }, [img, crop, ring.color]);

  // React meldet Mausrad-Ereignisse passiv an; hier darf die Seite nicht mitscrollen.
  useEffect(() => {
    const el = canvas.current;
    if (!el || !img) return;
    const size = sizeOf(img);
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP;
      setPicked((c) => zoomCrop(size, c ?? initialCrop(size), factor));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [img]);

  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const change = (fn: (size: Size, crop: Crop) => Crop) => {
    if (!img) return;
    const size = sizeOf(img);
    setPicked((c) => fn(size, c ?? initialCrop(size)));
  };

  const onPointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    const from = drag.current;
    if (!from || from.id !== e.pointerId) return;
    const width = e.currentTarget.getBoundingClientRect().width;
    const dx = (e.clientX - from.x) / width;
    const dy = (e.clientY - from.y) / width;
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    change((size, c) => panCrop(size, c, dx, dy));
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [KEY_STEP, 0],
      ArrowRight: [-KEY_STEP, 0],
      ArrowUp: [0, KEY_STEP],
      ArrowDown: [0, -KEY_STEP],
    };
    const move = moves[e.key];
    if (move) change((size, c) => panCrop(size, c, ...move));
    else if (e.key === '+') change((size, c) => zoomCrop(size, c, ZOOM_STEP));
    else if (e.key === '-') change((size, c) => zoomCrop(size, c, 1 / ZOOM_STEP));
    else return;
    // Karte nicht mitbewegen (Tastenkürzel am Fenster).
    e.preventDefault();
    e.stopPropagation();
  };

  const apply = async () => {
    if (!img || !crop || !adventureId) return;
    setBusy(true);
    setError(null);
    try {
      const result = await upload(adventureId, await renderCrop(img, crop, source.name));
      // Währenddessen abgebrochen: Auswahl nicht mehr ändern.
      if (mounted.current) onDone(result);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  // Portal: im Formular würden <label> und Eingabetaste auf den Dialog durchschlagen.
  return createPortal(
    <Modal title={t('cropTitle')} onClose={onClose}>
      <div className="stack crop-dialog">
        <canvas
          ref={canvas}
          width={PREVIEW}
          height={PREVIEW}
          tabIndex={0}
          role="application"
          aria-label={t('cropArea')}
          aria-describedby="crop-hint"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
          }}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
          onPointerMove={onPointerMove}
          onKeyDown={onKeyDown}
        />
        <p id="crop-hint" className="muted small">
          {t('cropHint')}
        </p>
        <label>
          {t('cropZoom')}
          <input
            type="range"
            min={Math.log(img ? minZoom(sizeOf(img)) : 1)}
            max={Math.log(CROP_MAX_ZOOM)}
            step={0.01}
            value={Math.log(crop?.zoom ?? 1)}
            disabled={!img}
            onChange={(e) => {
              const zoom = Math.exp(Number(e.target.value));
              change((size, c) => clampCrop(size, { ...c, zoom }));
            }}
          />
        </label>
        {error && (
          <p className="error-text" role="alert">
            {error}
          </p>
        )}
        <div className="row end">
          <button type="button" className="secondary" onClick={onClose}>
            {t('cancel')}
          </button>
          <button type="button" disabled={!img || busy} onClick={() => void apply()}>
            {busy ? t('loading') : t('cropApply')}
          </button>
        </div>
      </div>
    </Modal>,
    document.body,
  );
}
