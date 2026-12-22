import { useState, type FormEvent } from 'react';
import { isStandalone } from '../lib/install';
import { navigate } from '../lib/router';
import { tableLinkPath } from '../lib/tableLink';
import { t } from '../i18n';

/**
 * Als App vom Startbildschirm gibt es keine Adresszeile, und iPhones teilen die Anmeldung nicht
 * mit Safari: Einladungslink hier einfügen.
 */
export function OpenLink() {
  const [link, setLink] = useState('');
  const [invalid, setInvalid] = useState(false);
  if (!isStandalone()) return null;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const path = tableLinkPath(link, location.origin);
    if (path) navigate(path);
    else setInvalid(true);
  };
  return (
    <form className="card stack" onSubmit={submit}>
      <label>
        {t('openLinkLabel')}
        <input
          type="url"
          value={link}
          onChange={(e) => {
            setLink(e.target.value);
            setInvalid(false);
          }}
          required
        />
      </label>
      {invalid && (
        <p className="error-text" role="alert">
          {t('openLinkInvalid')}
        </p>
      )}
      <button type="submit">{t('openLinkSubmit')}</button>
    </form>
  );
}
