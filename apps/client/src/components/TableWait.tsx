import { t, type TextKey } from '../i18n';

/** Hinweis, solange der Tisch nicht offen ist. Eine abgemeldete Spielleitung kommt von hier zur Anmeldung. */
export function TableWait({ reason }: { reason: TextKey }) {
  return (
    <div className="center-msg">
      <div>
        {t(reason)}
        {reason === 'noAccess' && (
          <p>
            <a href="/">{t('noAccessLogin')}</a>
          </p>
        )}
      </div>
    </div>
  );
}
