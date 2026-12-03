import { TOKEN_HP_MAX, TOKEN_HP_MIN } from './protocol';

/** Art der Änderung: Schaden, halber Schaden (abgerundet, z. B. gelungener Rettungswurf) oder Heilung. */
export type HpChange = 'damage' | 'half' | 'heal';

/** Vorzeichenbehaftete LP-Änderung aus Wurfsumme/Betrag. */
export function hpDelta(amount: number, change: HpChange): number {
  const n = Math.abs(Math.trunc(amount));
  if (change === 'heal') return n;
  return -(change === 'half' ? Math.floor(n / 2) : n);
}

/**
 * Neue LP nach Schaden (`delta` < 0) oder Heilung (`delta` > 0).
 * Schaden endet bei 0 (lag der Wert schon darunter, bleibt er), Heilung bei `hpMax`
 * (lag der Wert schon darüber, bleibt er). Figuren ganz ohne LP bleiben unverändert (null).
 */
export function applyHpDelta(
  hp: number | null,
  hpMax: number | null,
  delta: number,
): number | null {
  if (hp === null && hpMax === null) return null;
  const base = hp ?? hpMax ?? 0;
  let next = base + delta;
  if (delta < 0) next = Math.max(Math.min(base, 0), next);
  else if (hpMax !== null) next = Math.max(base, Math.min(hpMax, next));
  return Math.max(TOKEN_HP_MIN, Math.min(TOKEN_HP_MAX, next));
}

/** Lebenspunkte samt temporären LP. */
export interface HpState {
  hp: number | null;
  hpMax: number | null;
  /** Temporäre LP; null = keine. */
  hpTemp: number | null;
}

/**
 * Wie `applyHpDelta`, aber Schaden zieht zuerst temporäre LP ab (D&D 5e).
 * Heilung lässt temporäre LP unverändert. Verbrauchte temporäre LP werden null.
 */
export function applyHpChange(
  s: HpState,
  delta: number,
): { hp: number | null; hpTemp: number | null } {
  const temp = s.hpTemp ?? 0;
  if (delta >= 0 || temp <= 0) {
    return { hp: applyHpDelta(s.hp, s.hpMax, delta), hpTemp: s.hpTemp };
  }
  const absorbed = Math.min(temp, -delta);
  const left = temp - absorbed;
  const rest = delta + absorbed;
  return {
    hp: rest === 0 ? s.hp : applyHpDelta(s.hp, s.hpMax, rest),
    hpTemp: left > 0 ? left : null,
  };
}
