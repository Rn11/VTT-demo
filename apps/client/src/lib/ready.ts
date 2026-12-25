import {
  addDice,
  canRelease,
  characterQuickRolls,
  saveEffectOf,
  type Character,
  type Combatant,
  type QuickRoll,
  withSpentScrolls,
  type Edition,
} from '@vtt/shared';
import { editionOf } from './edition';
import { send } from './socket';
import { allowed } from './rights';
import type { GameState } from './store';
import { attackTargets, quickAttack } from './attack';
import { sleepTargets } from './endings';
import { castSpell, quickSave, saveTargets } from './save';
import { slotChoice, upcastAttack } from '../components/QuickRollButtons';

/**
 * Bereithalten (D&D 5e): Angriff/Zauber aus den Schnellwürfen merken und später per Reaktion
 * auslösen. Zauber verbrauchen den Platz beim Bereithalten (niedrigster freier Grad).
 */

/** Bogen eines Kampfteilnehmers (direkt oder über die Figur). */
export function combatantSheet(s: GameState, c: Combatant): Character | undefined {
  const tok = c.tokenId ? s.tokens[c.tokenId] : undefined;
  const id = c.characterId ?? tok?.characterId;
  return id ? s.characters[id] : undefined;
}

/** Bereithaltbare Schnellwürfe: Angriffe (W20) und Zauber, ohne leere Vorräte. */
export function readyChoices(edition: Edition, sheet: Character | undefined): QuickRoll[] {
  if (!sheet) return [];
  return characterQuickRolls(sheet, edition).filter((q, i, all) => {
    if (q.usable === false) return false;
    const slot = slotChoice(q, sheet.values);
    if (slot && slot.free.length === 0) return false;
    return !!quickSave(q) || quickAttack(all, i, ['x']) !== undefined;
  });
}

/** Nachrichtenteil `readied` für `combat.standard` (Zauber: Platz-Grad, Konzentration). */
export function readiedPayload(sheet: Character, label: string) {
  const q = characterQuickRolls(sheet).find((x) => x.label === label);
  if (!q) return undefined;
  const slot = slotChoice(q, sheet.values);
  const use = q.use?.slot && slot?.level ? { ...q.use, slot: slot.level } : undefined;
  return {
    label,
    ...(use ? { use } : {}),
    ...(use && q.concentration ? { concentration: true } : {}),
  };
}

/** Darf ich die bereitgehaltene Aktion auslösen? (SL oder Besitzer mit Würfelrecht, Reaktion frei.) */
export function releasable(s: GameState, c: Combatant, own: boolean): boolean {
  return canRelease(c) && (s.me?.role === 'gm' || (own && allowed(s, 'dice')));
}

/** Bereitgehaltene Aktion gegen die ausgewählten Ziele auslösen (kostet die Reaktion). */
export function releaseReadied(s: GameState, c: Combatant, hidden: boolean): boolean {
  const sheet = combatantSheet(s, c);
  const r = c.readied;
  if (!sheet || !r?.label) return false;
  const rolls = characterQuickRolls(r.spell ? withSpentScrolls(sheet) : sheet, editionOf(s));
  const i = rolls.findIndex((q) => q.label === r.label);
  const q = rolls[i];
  if (!q) return false;
  const extra = r.slot && q.use?.slot ? r.slot - q.use.slot : 0;
  const save = quickSave(q);
  if (save?.dc)
    return castSpell({
      label: q.label,
      as: sheet.id,
      ability: save.ability,
      dc: save.dc,
      half: save.half,
      ...saveEffectOf(save),
      damage: extra ? addDice(q.expression, q.scale, extra) : q.expression,
      damageType: q.damageType,
      targetIds: saveTargets(s, sheet.id),
      hidden,
      // Ohne Grad (Zaubertrick aus einem Gegenstand) kostet erst das Auslösen.
      ...(q.use && !r.spell ? { use: q.use } : {}),
      cost: 'reaction',
      readied: true,
    });
  const attack = upcastAttack(
    quickAttack(rolls, i, attackTargets(s, sheet.id), s.attackCover),
    rolls[i + 1],
    r.slot ? { level: r.slot } : null,
    q,
  );
  return send({
    type: 'dice.roll',
    expression: q.expression,
    label: q.label,
    hidden,
    as: sheet.id,
    attack,
    // Munition o. Ä. erst beim Auslösen; Zauberplatz ist schon weg.
    ...(q.use && !r.spell ? { use: q.use } : {}),
    cost: 'reaction',
    readied: true,
    ...(q.sleep ? sleepTargets(s, sheet.id) : {}),
    ...(q.percent ? { target: q.percent.value } : {}),
  });
}
