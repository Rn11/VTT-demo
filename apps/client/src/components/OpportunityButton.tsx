import { characterQuickRolls, type Character, type Message } from '@vtt/shared';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { quickAttack } from '../lib/attack';
import { t } from '../i18n';

type Props = { m: Message };

/** Erster Nahkampfangriff aus dem Bogen gegen das Ziel; undefined = keiner. */
function opportunity(sheet: Character | undefined, targetId: string) {
  if (!sheet) return undefined;
  const rolls = characterQuickRolls(sheet);
  for (let i = 0; i < rolls.length; i++) {
    const attack = quickAttack(rolls, i, [targetId]);
    if (attack && (!attack.range || attack.range.melee !== undefined))
      return { roll: rolls[i]!, attack, speaker: sheet.id };
  }
  return undefined;
}

/** Hinweis „Gelegenheitsangriff möglich“: SL (bzw. Besitzer des Angreifers) führt ihn per Knopf aus. */
export function OpportunityButton({ m }: Props) {
  const p = m.i18n?.params ?? {};
  const attackerId = String(p['attackerId'] ?? '');
  const targetId = String(p['targetId'] ?? '');
  const allowed = useGame((s) => {
    if (s.me?.role === 'gm') return true;
    const tok = s.tokens[attackerId];
    const owner = tok?.characterId ? s.characters[tok.characterId]?.ownerPlayerId : null;
    return !!s.me?.playerId && (tok?.ownerPlayerId === s.me.playerId || owner === s.me.playerId);
  });
  // Stabile Auswahl (Bogen-Objekt); Angriff erst beim Rendern bestimmen.
  const sheet = useGame((s) => {
    const charId = s.tokens[attackerId]?.characterId;
    return charId ? s.characters[charId] : undefined;
  });
  const found = opportunity(sheet, targetId);
  if (!allowed || !attackerId || !targetId) return null;
  const run = () => {
    if (!found) return;
    send({
      type: 'dice.roll',
      expression: found.roll.expression,
      label: `${found.roll.label} · ${t('opportunityAttack')}`,
      hidden: m.hidden,
      as: found.speaker,
      attack: found.attack,
      cost: 'reaction',
    });
  };
  return (
    <button
      type="button"
      className="small"
      data-testid="opportunity-attack"
      disabled={!found}
      title={found ? found.roll.label : t('opportunityNoWeapon')}
      onClick={run}
    >
      ⚔ {t('opportunityAttack')}
    </button>
  );
}
