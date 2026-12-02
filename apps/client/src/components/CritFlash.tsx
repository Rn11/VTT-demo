import { useEffect, useState } from 'react';
import { useGame } from '../lib/store';
import { useMotion } from '../lib/motion';
import { rollDrama, type RollDrama } from '../lib/rollDrama';
import { t } from '../i18n';
import { useDice3D } from './Dice3D';

/** Wartezeit, bis die 3D-Würfel liegen (ms). */
const AFTER_DICE_MS = 1300;
/** So lange ist der Effekt zu sehen (ms, passend zur CSS-Animation). */
const SHOW_MS = 1800;

/** Kurzer goldener bzw. roter Effekt über der Karte bei kritischen Erfolgen und Patzern. */
export function CritFlash() {
  const [flash, setFlash] = useState<{ kind: RollDrama; n: number } | null>(null);

  useEffect(() => {
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const later = (fn: () => void, ms: number) => {
      const id = setTimeout(() => {
        timers.delete(id);
        fn();
      }, ms);
      timers.add(id);
    };
    const unsub = useGame.subscribe((s, prev) => {
      const m = s.messages[s.messages.length - 1];
      const appended =
        prev.messages[prev.messages.length - 1] === s.messages[s.messages.length - 2];
      if (!m || !appended || useMotion.getState().reduced) return;
      const kind = rollDrama(m);
      if (!kind) return;
      const n = Date.now();
      later(() => setFlash({ kind, n }), useDice3D.getState().on ? AFTER_DICE_MS : 0);
      later(() => setFlash((f) => (f?.n === n ? null : f)), SHOW_MS + AFTER_DICE_MS);
    });
    return () => {
      unsub();
      for (const id of timers) clearTimeout(id);
    };
  }, []);

  if (!flash) return null;
  return (
    <div key={flash.n} className={`crit-flash crit-flash-${flash.kind}`} aria-hidden="true">
      <span className="crit-flash-text">
        {t(flash.kind === 'crit' ? 'critBanner' : 'fumbleBanner')}
      </span>
    </div>
  );
}
