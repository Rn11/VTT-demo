import { useState } from 'react';
import { APP_VERSION } from '@vtt/shared';
import { lang, pick, t } from '../i18n';
import { RELEASES } from '../i18n/changelog';
import { Modal } from './ui';

const day = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString(lang, { dateStyle: 'long', timeZone: 'UTC' });

/** Änderungsliste aller Ausgaben, neueste zuerst. */
export function ReleaseNotes({ onClose }: { onClose: () => void }) {
  return (
    <Modal title={t('releaseTitle')} onClose={onClose}>
      <div className="release-notes" data-testid="release-notes">
        {RELEASES.map((r) => (
          <section key={r.version}>
            <h3>
              {t('version', { version: r.version })}{' '}
              <span className="muted small nowrap">{day(r.date)}</span>
            </h3>
            <p>{pick(r.intro)}</p>
            {r.sections.map((s) => (
              <div key={s.title[0]}>
                <h4>{pick(s.title)}</h4>
                <ul>
                  {s.items.map((item) => (
                    <li key={item[0]}>{pick(item)}</li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
        ))}
      </div>
    </Modal>
  );
}

/** Versionsnummer als Knopf zur Änderungsliste. */
export function VersionButton({ onOpen }: { onOpen: () => void }) {
  return (
    <button type="button" className="link small" data-testid="version" onClick={onOpen}>
      {t('versionNews', { version: APP_VERSION })}
    </button>
  );
}

/** Versionsnummer samt eigenem Dialog, für Seiten ohne Menü. */
export function VersionLine() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <p className="muted small">
        <VersionButton onOpen={() => setOpen(true)} />
      </p>
      {open && <ReleaseNotes onClose={() => setOpen(false)} />}
    </>
  );
}
