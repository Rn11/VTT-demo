import { useShallow } from 'zustand/react/shallow';
import { characterQuickRolls, type ActionCost, type ItemUse } from '@vtt/shared';
import { withMeta } from '../lib/metamagic';
import { send } from '../lib/socket';
import { useAllowed } from '../lib/rights';
import { useGame, type GameState } from '../lib/store';
import { attackTargets, targetNames } from '../lib/attack';
import { editionOf } from '../lib/edition';
import { t } from '../i18n';
import { isOwn } from '../lib/ownTurn';
import { AidButtons } from './AidButtons';
import { ClassFeatures, hasClassFeatures } from './ClassFeatures';
import { StabilizeButtons } from './DeathClock';
import { DeathSaveButton, isDying } from './DeathSaveButton';
import { QuickRollButtons, hasTargetedRolls, type QuickAttack } from './QuickRollButtons';

/** Bogen der Figur am Zug, wenn ich für sie würfeln darf (SL immer, Spieler nur eigene). */
function turnSheet(s: GameState) {
  if (!s.combat.active) return null;
  const c = s.combat.combatants.find((x) => x.id === s.combat.currentId);
  if (!c || (s.me?.role !== 'gm' && !isOwn(s, c))) return null;
  const sheet = c.characterId ? s.characters[c.characterId] : undefined;
  // Spieler nur mit eigenem Bogen (Server lehnt fremde Sprecher ohnehin ab).
  if (!sheet || (s.me?.role !== 'gm' && sheet.ownerPlayerId !== s.me?.playerId)) return null;
  return { name: c.name, sheet, hidden: s.me?.role === 'gm' && c.hidden };
}

/**
 * Kampf-Reiter: Angriffe, Zauber und Würfe der Figur am Zug, direkt aus Bogen und Inventar
 * (auch frisch aus dem Kompendium gezogene Waffen/Zauber).
 */
export function TurnRolls() {
  const turn = useGame(useShallow(turnSheet));
  const speaker = turn?.sheet.id ?? null;
  const targets = useGame(useShallow((s) => (speaker ? attackTargets(s, speaker) : [])));
  const names = useGame((s) => targetNames(s, targets));
  const edition = useGame(editionOf);
  const mayRoll = useAllowed('dice');
  if (!turn) return null;
  // Ohne Recht „Frei würfeln“ bleibt nur der Todesrettungswurf.
  const rolls = mayRoll ? characterQuickRolls(turn.sheet, edition) : [];
  const dying = isDying(turn.sheet);
  if (!rolls.length && !dying && !hasClassFeatures(edition, turn.sheet)) return null;
  const roll = (
    expression: string,
    label: string,
    attack: QuickAttack,
    use?: ItemUse,
    concentration?: boolean,
    cost?: ActionCost,
  ) => {
    if (!expression.trim()) return;
    send(
      withMeta({
        type: 'dice.roll' as const,
        expression,
        label,
        hidden: turn.hidden,
        as: speaker,
        attack,
        use,
        concentration,
        cost,
      }),
    );
  };
  return (
    <div
      className="turn-rolls"
      data-testid="turn-rolls"
      aria-label={t('turnRolls', { name: turn.name })}
    >
      <div className="muted small">{t('turnRolls', { name: turn.name })}</div>
      {dying && <DeathSaveButton sheet={turn.sheet} />}
      <StabilizeButtons sheet={turn.sheet} />
      <AidButtons sheet={turn.sheet} />
      <ClassFeatures c={turn.sheet} />
      <div className="quick-rolls">
        <QuickRollButtons
          rolls={rolls}
          speaker={speaker}
          hidden={turn.hidden}
          values={turn.sheet.values}
          onRoll={roll}
        />
      </div>
      {hasTargetedRolls(rolls) && (
        <div className="attack-target muted">
          {targets.length ? <>🎯 {t('attackTarget', { names })}</> : t('attackPick')}
        </div>
      )}
    </div>
  );
}
