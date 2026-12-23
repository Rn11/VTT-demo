import { useEffect } from 'react';
import { useGame } from '../lib/store';

/** Fehlermeldungen unten im Fenster, verschwinden von selbst. */
export function Errors() {
  const errors = useGame((s) => s.errors);
  const dismiss = useGame((s) => s.dismissError);
  useEffect(() => {
    if (errors.length === 0) return;
    const id = errors[0]!.id;
    const timer = setTimeout(() => dismiss(id), 5000);
    return () => clearTimeout(timer);
  }, [errors, dismiss]);
  return (
    <div className="toasts">
      {errors.map((e) => (
        <div key={e.id} className="toast error" role="alert" onClick={() => dismiss(e.id)}>
          {e.text}
        </div>
      ))}
    </div>
  );
}
