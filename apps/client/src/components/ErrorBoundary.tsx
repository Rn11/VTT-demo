import { Component, type ReactNode } from 'react';
import { t } from '../i18n';

interface State {
  failed: boolean;
}

/**
 * Fängt Darstellungsfehler ab (auch fehlgeschlagenes Nachladen nach einem Update),
 * statt eine leere Seite zu zeigen. React kennt dafür nur Klassenkomponenten.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  override state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  override componentDidCatch(error: unknown) {
    console.error(error);
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="center-msg stack" role="alert">
        <p>{t('crashed')}</p>
        <button type="button" onClick={() => window.location.reload()}>
          {t('reload')}
        </button>
      </div>
    );
  }
}
