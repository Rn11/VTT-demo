import {
  CHECK_MAX_TARGETS,
  checkFields,
  hasCheck,
  type Advantage,
  type Character,
  type CheckTarget,
  type SanityLoss,
  type StressKind,
} from '@vtt/shared';
import { send } from './socket';
import { actorId } from './rights';
import { sheetSitsOut } from './standIn';
import type { GameState } from './store';

/** Darf ich diese Probe würfeln? SL immer, Spieler für eigene Bögen. */
export function canRollCheck(s: GameState, target: CheckTarget): boolean {
  if (target.outcome !== 'pending') return false;
  if (s.me?.role === 'gm') return true;
  const c = s.characters[target.characterId];
  return !!c && !!actorId(s.me) && c.ownerPlayerId === actorId(s.me);
}

/** Bögen, für die Proben angefordert werden können (Vorlage mit Würfelfeldern), Spieler zuerst. */
export function checkSheets(s: GameState): Character[] {
  return Object.values(s.characters)
    .filter((c) => checkFields(c.templateId).length > 0)
    .sort(
      (a, b) => Number(!a.ownerPlayerId) - Number(!b.ownerPlayerId) || a.name.localeCompare(b.name),
    );
}

/** Vorauswahl einer Anforderung: alle Spielercharaktere, die sie würfeln können (Begleiter und heute Abwesende nicht). */
export const usualTargets = (
  s: Pick<GameState, 'players'>,
  sheets: readonly Character[],
  field: string,
): Character[] =>
  sheets.filter(
    (c) => c.ownerPlayerId && !c.companionOf && !sheetSitsOut(s, c) && hasCheck(c, field),
  );

export interface CheckRequestOptions {
  field: string;
  characterIds: string[];
  dc?: number;
  dcHidden?: boolean;
  blind?: boolean;
  group?: boolean;
  tens?: number;
  sanity?: SanityLoss;
  stress?: StressKind;
}

/** Probe bei der Spielleitung anfordern lassen. */
export function requestCheck(o: CheckRequestOptions): boolean {
  return send({
    type: 'check.request',
    field: o.field,
    characterIds: o.characterIds.slice(0, CHECK_MAX_TARGETS),
    ...(o.dc !== undefined ? { dc: o.dc } : {}),
    ...(o.dcHidden ? { dcHidden: true } : {}),
    ...(o.blind ? { blind: true } : {}),
    ...(o.group ? { group: true } : {}),
    ...(o.tens ? { tens: o.tens } : {}),
    ...(o.sanity ? { sanity: o.sanity } : {}),
    ...(o.stress ? { stress: o.stress } : {}),
  });
}

/** Offene Proben würfeln (Server rechnet den Wert vom Bogen). */
export function rollChecks(
  messageId: string,
  characterIds: string[],
  advantage?: Advantage,
): boolean {
  return send({
    type: 'check.roll',
    messageId,
    characterIds,
    ...(advantage && advantage !== 'normal' ? { advantage } : {}),
  });
}
