import { applyAdvantage, type ClientMessage } from '@vtt/shared';
import { withMeta } from './metamagic';
import { send } from './socket';
import { useGame } from './store';

/**
 * Wurf mit dem gewählten Vorteil/Nachteil abschicken (Würfelfeld und Makros teilen sich die Wahl).
 * Sie gilt für den nächsten W20: Erst ein Wurf, der sie nutzt, stellt sie auf „Normal“ zurück
 * (Schaden oder W100 dazwischen verbrauchen sie nicht).
 */
export function sendRoll(msg: Extract<ClientMessage, { type: 'dice.roll' }>): boolean {
  const { rollMode, setRollMode } = useGame.getState();
  const expression = applyAdvantage(msg.expression, rollMode);
  if (!send(withMeta({ ...msg, expression }))) return false;
  if (expression !== msg.expression) setRollMode('normal');
  return true;
}
