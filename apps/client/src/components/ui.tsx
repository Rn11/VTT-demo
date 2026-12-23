import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { animationFormat, isPdfAsset, PDF_MIME, type Asset, type AssetKind } from '@vtt/shared';
import { assetUrl, uploadAsset } from '../lib/api';
import { useGame } from '../lib/store';
import { switchLang, t } from '../i18n';

export function useAssets(kind: AssetKind): Asset[] {
  const assets = useGame((s) => s.assets);
  return Object.values(assets).filter((a) => a.kind === kind);
}

/** Kartenbilder und Figuren: auch bewegte (WebM/MP4, animiertes WebP/GIF). */
export const IMAGE_ACCEPT = 'image/*,video/webm,video/mp4';

/** Handouts und Bühne: zusätzlich PDF. */
export const HANDOUT_ACCEPT = `${IMAGE_ACCEPT},${PDF_MIME},.pdf`;

/** Knopf, der einen Dateiauswahl-Dialog öffnet und hochlädt. */
export function UploadButton({
  accept,
  label,
  onUploaded,
}: {
  accept: string;
  label: string;
  onUploaded?: (asset: Asset) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const adventureId = useGame((s) => s.adventure?.id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onChange = async (files: FileList | null) => {
    if (!files || !adventureId) return;
    setBusy(true);
    setError(null);
    try {
      for (const f of Array.from(files)) {
        const asset = await uploadAsset(adventureId, f);
        onUploaded?.(asset);
      }
    } catch (e) {
      setError((e as Error).message);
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
        onClick={() => input.current?.click()}
      >
        {busy ? t('loading') : label}
      </button>
      <input
        ref={input}
        type="file"
        accept={accept}
        multiple
        hidden
        onChange={(e) => void onChange(e.target.files)}
      />
      {error && <span className="error-text">{error}</span>}
    </span>
  );
}

/** Auswahl eines Bildes aus der Bibliothek (oder neu hochladen). */
export function ImagePicker({
  value,
  onChange,
  label,
  actions,
  pdf = false,
}: {
  value: string | null;
  onChange: (id: string | null) => void;
  /** Name für Screenreader, wenn kein umgebendes <label> da ist. */
  label?: string;
  /** Ersetzt den Hochladen-Knopf (z. B. mit Zuschnitt). */
  actions?: ReactNode;
  /** Auch PDFs anbieten (Handouts, Bühne). */
  pdf?: boolean;
}) {
  const images = useAssets('image');
  const pdfs = useAssets('pdf');
  return (
    <div className="image-picker">
      <select
        value={value ?? ''}
        aria-label={label}
        onChange={(e) => onChange(e.target.value || null)}
      >
        <option value="">{t('none')}</option>
        {(pdf ? [...images, ...pdfs] : images).map((a) => (
          <option key={a.id} value={a.id}>
            {a.kind === 'pdf' ? `${a.name} (PDF)` : a.name}
          </option>
        ))}
      </select>
      {value && <img src={assetUrl(value, true)} alt="" className="thumb-small" />}
      {actions ?? (
        <UploadButton
          accept={pdf ? HANDOUT_ACCEPT : IMAGE_ACCEPT}
          label={pdf ? t('uploadImageOrPdf') : t('uploadImage')}
          onUploaded={(a) => onChange(a.id)}
        />
      )}
    </div>
  );
}

/** Kennzeichen an der Vorschau einer bewegten Datei oder PDF. */
export function AnimatedBadge({ id }: { id: string }) {
  if (isPdfAsset(id)) return <span className="animated-badge">PDF</span>;
  return animationFormat(id) ? <span className="animated-badge">{t('animated')}</span> : null;
}

export function Section({
  title,
  children,
  actions,
}: {
  title: string;
  children: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <section className="panel-section">
      <header>
        <h2>{title}</h2>
        {actions}
      </header>
      {children}
    </section>
  );
}

export function confirmDelete(name: string): boolean {
  return window.confirm(t('confirmDelete', { name }));
}

/** Offene Dialoge, oberster zuletzt: nur er hört auf Esc und Tab (z. B. Zuschnitt über dem Bogen). */
const openModals: symbol[] = [];

export function Modal({
  onClose,
  children,
  title,
  actions,
}: {
  onClose: () => void;
  children: ReactNode;
  title: string;
  /** Knöpfe in der Kopfzeile vor „Schließen“. */
  actions?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const initial = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  // Beim ersten Rendern merken: danach hat ein Feld mit `autoFocus` den Fokus schon übernommen.
  const [opener] = useState(() =>
    document.activeElement instanceof HTMLElement ? document.activeElement : null,
  );
  useEffect(() => {
    const active = document.activeElement;
    // Gemerkt, weil StrictMode den Effekt doppelt ausführt und der Fokus dazwischen zurückspringt.
    initial.current ??=
      active instanceof HTMLElement && ref.current?.contains(active) ? active : ref.current;
    initial.current?.focus();
    const self = Symbol('modal');
    openModals.push(self);
    const onKey = (e: KeyboardEvent) => {
      if (openModals.at(-1) !== self) return;
      if (e.key === 'Escape') closeRef.current();
      else if (e.key === 'Tab' && ref.current) trapTab(e, ref.current);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      openModals.splice(openModals.indexOf(self), 1);
      // Die Seite bleibt, wo sie ist (am Handy rollt ein Kartenwerkzeug gerade zur Karte).
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [opener]);
  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div
        ref={ref}
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <header>
          <h2 id={titleId}>{title}</h2>
          {actions}
          <button type="button" className="icon" aria-label={t('close')} onClick={onClose}>
            ✕
          </button>
        </header>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Tab-Fokus innerhalb eines Dialogs halten. */
function trapTab(e: KeyboardEvent, box: HTMLElement) {
  const items = Array.from(box.querySelectorAll<HTMLElement>(FOCUSABLE));
  const first = items[0];
  const last = items[items.length - 1];
  if (!first || !last) {
    e.preventDefault();
    return;
  }
  const active = document.activeElement;
  if (e.shiftKey && (active === first || active === box || !box.contains(active))) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && (active === last || !box.contains(active))) {
    e.preventDefault();
    first.focus();
  }
}

/** Umschalter Deutsch/Englisch (zeigt die jeweils andere Sprache). */
export function LanguageToggle({ className = 'secondary small' }: { className?: string }) {
  return (
    <button type="button" className={className} onClick={switchLang} data-testid="lang-toggle">
      {t('language')}
    </button>
  );
}
