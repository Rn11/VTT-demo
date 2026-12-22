import {
  ECONOMY_SLOTS,
  attacksLeft,
  attacksPerAction,
  slotSpent,
  type Combatant,
  type EconomySlot,
} from '@vtt/shared';
import { send } from '../lib/socket';
import { useGame, type GameState } from '../lib/store';
import { t, type TextKey } from '../i18n';
import { isOwn } from '../lib/ownTurn';

type Props = { c: Combatant };

const LABEL: Record<EconomySlot, TextKey> = {
  action: 'econAction',
  bonus: 'econBonus',
  reaction: 'econReaction',
};

/** Angriffe je Aktion aus dem (sichtbaren) D&D-Bogen; null = kein D&D-5e-Bogen sichtbar. */
function perAction(s: GameState, c: Combatant): number | null {
  const tok = c.tokenId ? s.tokens[c.tokenId] : undefined;
  const charId = c.characterId ?? tok?.characterId;
  const sheet = charId ? s.characters[charId] : undefined;
  return sheet?.templateId === 'dnd5e' ? attacksPerAction(sheet.values) : null;
}

/**
 * Aktion, Bonusaktion, Reaktion als drei Punkte (voll = frei). SL schaltet per Klick um,
 * Besitzer markieren als verbraucht.
 */
export function ActionPips({ c }: Props) {
  const per = useGame((s) => perAction(s, c));
  const isGm = useGame((s) => s.me?.role === 'gm');
  const own = useGame((s) => isOwn(s, c));
  if (per === null) return null;
  const extra = attacksLeft(c, per);
  return (
    <span className="action-pips" data-testid="action-pips">
      {ECONOMY_SLOTS.map((slot) => {
        const spent = slotSpent(c, slot, per);
        // Überrascht: nichts umzuschalten, bis der erste Zug endet.
        const mayToggle = !c.surprised && (isGm || (own && !spent));
        const name = t(LABEL[slot]);
        const state = t(spent ? 'econSpent' : 'econFree');
        const more =
          slot === 'action' && extra > 0 ? ` · ${t('econAttacksLeft', { n: extra })}` : '';
        return (
          <button
            key={slot}
            type="button"
            className={`pip ${slot}${spent ? ' spent' : ''}${more ? ' partial' : ''}`}
            data-testid={`pip-${slot}`}
            data-spent={spent}
            disabled={!mayToggle}
            title={`${name}: ${state}${more}`}
            aria-label={`${name}: ${state}${more}`}
            onClick={() => send({ type: 'combat.economy', id: c.id, slot, used: !spent })}
          />
        );
      })}
    </span>
  );
}
