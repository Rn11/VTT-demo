import { baseName, combatTurnKey, type Combat, type Combatant } from '@vtt/shared';
import type { CombatCtx } from './combat';
import { newId } from './db';
import { getOne, toCharacter, toToken } from './repo';

/** Gruppeninitiative (gleichartige NSC) und Zug-Timer; Zugreihenfolge siehe shared/turnOrder.ts. */

/** Woran gleichartige NSC erkannt werden (Name ohne Nummer + Haltung); null = nie gruppieren. */
function alikeKey(ctx: CombatCtx, c: Combatant): string | null {
  // Begleiter und Beschworene handeln mit ihrem Charakter.
  if (c.follows || c.lair) return null;
  const advId = ctx.adv.id;
  const tok = c.tokenId ? getOne(ctx.db, 'tokens', toToken, c.tokenId, advId) : undefined;
  const charId = c.characterId ?? tok?.characterId;
  const sheet = charId ? getOne(ctx.db, 'characters', toCharacter, charId, advId) : undefined;
  if (tok?.ownerPlayerId || tok?.summon || sheet?.ownerPlayerId || sheet?.companionOf) return null;
  return JSON.stringify([baseName(c.name).toLowerCase(), tok?.stance ?? null]);
}

/** Alle Mitglieder einer Gruppe übernehmen den ersten vorhandenen Initiativewert. */
function shareInitiative(list: readonly Combatant[]): Combatant[] {
  const values = new Map<string, number>();
  for (const c of list)
    if (c.group && c.initiative !== null && !values.has(c.group)) values.set(c.group, c.initiative);
  return list.map((c) => (c.group ? { ...c, initiative: values.get(c.group) ?? c.initiative } : c));
}

/** Teilnehmer `ids` zu Gleichartigen gruppieren; auch Einzelne, damit Nachzügler dazustoßen. */
export function groupAlike(
  ctx: CombatCtx,
  list: readonly Combatant[],
  ids: ReadonlySet<string>,
): Combatant[] {
  const groups = new Map<string, string>();
  for (const c of list) {
    const key = c.group ? alikeKey(ctx, c) : null;
    if (c.group && key && !groups.has(key)) groups.set(key, c.group);
  }
  const grouped = list.map((c) => {
    const key = !c.group && ids.has(c.id) ? alikeKey(ctx, c) : null;
    if (!key) return c;
    const group = groups.get(key) ?? newId();
    groups.set(key, group);
    return { ...c, group };
  });
  return shareInitiative(grouped);
}

const ungrouped = ({ group: _g, ...c }: Combatant): Combatant => c;

/** Alle Gruppen auflösen; Initiativewerte bleiben. */
export const ungroupAll = (list: readonly Combatant[]): Combatant[] => list.map(ungrouped);

/** Einen Teilnehmer aus seiner Gruppe lösen. */
export const ungroupOne = (list: readonly Combatant[], id: string): Combatant[] =>
  list.map((c) => (c.id === id ? ungrouped(c) : c));

/**
 * Neuer Zug: eigene Kennung und, mit Zug-Timer, sein Beginn. Ohne Kampf keins von beiden.
 */
export function stampTurn(before: Combat, next: Combat, now = Date.now()): Combat {
  const { turnStartedAt: _t, turnId: _i, ...bare } = next;
  if (!next.active) return bare;
  const running = before.active && combatTurnKey(before) === combatTurnKey(next);
  const rest = { ...bare, turnId: (running ? before.turnId : undefined) ?? newId() };
  if (!next.turnSeconds) return rest;
  return { ...rest, turnStartedAt: (running ? before.turnStartedAt : undefined) ?? now };
}

/** Einstellungen, die das Kampfende überdauern. */
export const keptSettings = (
  c: Combat,
): Pick<Combat, 'groupNpcs' | 'turnSeconds' | 'delayTurns'> => ({
  ...(c.groupNpcs ? { groupNpcs: true } : {}),
  ...(c.turnSeconds ? { turnSeconds: c.turnSeconds } : {}),
  ...(c.delayTurns ? { delayTurns: true } : {}),
});
