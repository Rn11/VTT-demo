import { z } from 'zod';
import { targetParts } from './reaction-features';
import { targetDamage } from './save';
import type { DamagePart } from './class-features';
import type { Message } from './types';

/**
 * Schaden und Heilung von selbst buchen (`adventures.auto_hp`): `foes` = nur an Gegnern, bei
 * Spielerfiguren und Verbündeten entscheidet die SL; `all` = an allen.
 */
export const AUTO_HP_MODES = ['off', 'foes', 'all'] as const;
export type AutoHpMode = (typeof AUTO_HP_MODES)[number];

/** Gespeicherter Wert; Fehlendes oder Fremdes = aus. */
export const normalizeAutoHp = (raw: unknown): AutoHpMode =>
  AUTO_HP_MODES.find((m) => m === raw) ?? 'off';

export const autoHpMessage = z.object({
  type: z.literal('autoHp.set'),
  mode: z.enum(AUTO_HP_MODES),
});

/**
 * Was diese Nachricht jedem Ziel an Schaden zufügt, vor dessen Abwehr. Nur, was feststeht: offene
 * Rettungswürfe, Ziele ohne bekannte Rüstungsklasse und tödliche Treffer (Delta Green, dort wählt die
 * SL zwischen Schaden und Tod) fehlen.
 */
export function settledDamage(
  m: Pick<Message, 'attack' | 'save' | 'roll'>,
): Map<string, DamagePart[]> {
  const rows = (list: readonly { tokenId: string; parts: DamagePart[] }[]) =>
    new Map(list.filter((x) => x.parts.length > 0).map((x) => [x.tokenId, x.parts]));
  const { attack, save, roll } = m;
  if (attack) {
    const { damage, graze, targets, duel } = attack;
    if (duel?.lethality?.kill) return new Map();
    if (graze) {
      const { amount, damageType } = graze;
      const part = { amount, ...(damageType ? { damageType } : {}) };
      return rows(targets.map(({ tokenId }) => ({ tokenId, parts: amount > 0 ? [part] : [] })));
    }
    if (!damage) return new Map();
    return rows(
      targets
        .filter((x) => x.outcome === 'hit' || x.outcome === 'crit')
        .map((x) => ({
          tokenId: x.tokenId,
          parts: targetParts(attack, x, Math.max(0, damage.total - (x.armor ?? 0))),
        })),
    );
  }
  // Zauberflächen und Fallen ziehen ihren Schaden schon selbst ab.
  if (!save || save.auto || !roll) return new Map();
  const { damageType } = save;
  return rows(
    save.targets.map((x) => {
      const amount = x.outcome === 'pending' ? 0 : (targetDamage(roll.total, save, x) ?? 0);
      const part = { amount, ...(damageType ? { damageType } : {}) };
      return { tokenId: x.tokenId, parts: amount > 0 ? [part] : [] };
    }),
  );
}
