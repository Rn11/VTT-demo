import {
  characterQuickRolls,
  combatTurnKey,
  opportunityAttack,
  opportunityAttacks,
  type Character,
  type Combatant,
  type Message,
  type Edition,
} from '@vtt/shared';
import { editionOf } from '../lib/edition';
import { send } from '../lib/socket';
import { actorId, useAllowed } from '../lib/rights';
import { useGame } from '../lib/store';
import { quickAttack } from '../lib/attack';
import { t } from '../i18n';

type Props = { m: Message };

/**
 * Erster Nahkampfangriff aus dem Bogen, dessen Reichweite das Ziel verlassen hat; undefined = keiner.
 * Bögen ohne bekannte Reichweite: erster Angriffswurf.
 */
function opportunity(
  edition: Edition,
  sheet: Character | undefined,
  targetId: string,
  left: string | undefined,
) {
  if (!sheet) return undefined;
  const rolls = characterQuickRolls(sheet, edition);
  const known = opportunityAttacks(sheet).length > 0;
  const label = opportunityAttack(sheet, left);
  for (let i = 0; i < rolls.length; i++) {
    const attack = quickAttack(rolls, i, [targetId]);
    if (attack && (known ? rolls[i]!.label === label : !attack.range))
      return { roll: rolls[i]!, attack, speaker: sheet.id };
  }
  return undefined;
}

/** Kampfteilnehmer des Angreifers (über Figur oder Bogen). */
function attackerCombatant(
  list: readonly Combatant[],
  tokenId: string,
  characterId: string | null | undefined,
): Combatant | undefined {
  return list.find((c) =>
    c.tokenId ? c.tokenId === tokenId : !!characterId && c.characterId === characterId,
  );
}

/** Hinweis „Gelegenheitsangriff möglich“: SL (bzw. Besitzer des Angreifers) führt ihn per Knopf aus. */
export function OpportunityButton({ m }: Props) {
  const p = m.i18n?.params ?? {};
  const attackerId = String(p['attackerId'] ?? '');
  const targetId = String(p['targetId'] ?? '');
  const combatant = useGame((s) =>
    attackerCombatant(s.combat.combatants, attackerId, s.tokens[attackerId]?.characterId),
  );
  const mayRoll = useAllowed('dice');
  const allowed = useGame((s) => {
    if (s.me?.role === 'gm') return true;
    const tok = s.tokens[attackerId];
    const charId = tok?.characterId ?? combatant?.characterId;
    const owner = charId ? s.characters[charId]?.ownerPlayerId : null;
    const me = actorId(s.me);
    return !!me && (tok?.ownerPlayerId === me || owner === me);
  });
  // Stabile Auswahl (Bogen-Objekt); Angriff erst beim Rendern bestimmen.
  const sheet = useGame((s) => {
    // Bogen an der Figur, sonst der des Kampfteilnehmers.
    const charId = s.tokens[attackerId]?.characterId ?? combatant?.characterId;
    return charId ? s.characters[charId] : undefined;
  });
  // Hinweis gilt nur im Zug der Bewegung (alte Hinweise ohne Zug: weiter erlaubt).
  const expired = useGame((s) => {
    const turn = p['turn'];
    return turn !== undefined && (!s.combat.active || combatTurnKey(s.combat) !== String(turn));
  });
  const edition = useGame(editionOf);
  const left = p['reaches'];
  const found = opportunity(
    edition,
    sheet,
    targetId,
    left === undefined ? undefined : String(left),
  );
  if (!allowed || !mayRoll || !attackerId || !targetId) return null;
  const blocked = expired
    ? t('opportunityExpired')
    : combatant?.reaction
      ? t('opportunityReactionUsed')
      : combatant?.surprised
        ? t('surprisedHint')
        : !found
          ? t('opportunityNoWeapon')
          : null;
  const run = () => {
    if (!found || blocked) return;
    // Ausgelöst beim Verlassen der Reichweite: Ziel steht schon weiter weg, Reichweite nicht prüfen.
    const { range: _range, ...attack } = found.attack;
    send({
      type: 'dice.roll',
      expression: found.roll.expression,
      label: `${found.roll.label} · ${t('opportunityAttack')}`,
      hidden: m.hidden,
      as: found.speaker,
      attack,
      cost: 'reaction',
    });
  };
  return (
    <button
      type="button"
      className="small"
      data-testid="opportunity-attack"
      disabled={blocked !== null}
      title={blocked ?? found?.roll.label}
      onClick={run}
    >
      ⚔ {t('opportunityAttack')}
    </button>
  );
}
