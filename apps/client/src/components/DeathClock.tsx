import { STABILIZE_DC, deathTimer, sdDying, type Character } from '@vtt/shared';
import { useShallow } from 'zustand/react/shallow';
import { send } from '../lib/socket';
import { useGame, type GameState } from '../lib/store';
import { t } from '../i18n';
import { RollButtons } from './RollButtons';

const inCombat = (s: GameState, sheet: Character): boolean =>
  s.combat.active &&
  s.combat.combatants.some(
    (c) =>
      c.characterId === sheet.id || (!!c.tokenId && s.tokens[c.tokenId]?.characterId === sheet.id),
  );

/** Shadowdark: Sterbeuhr der eigenen Figur; außerhalb des Kampfs per Knopf eine Runde weiter. */
export function DeathClock({ sheet }: { sheet: Character }) {
  const auto = useGame((s) => inCombat(s, sheet));
  if (!sdDying(sheet)) return null;
  const left = deathTimer(sheet);
  return (
    <div className="death-save" data-testid="death-clock">
      <strong>
        ☠{' '}
        {left === null
          ? t('sdTimerOpen')
          : left === 1
            ? t('sdTimerOne')
            : t('sdTimer', { n: left })}
      </strong>{' '}
      {auto ? (
        <span className="muted small">{t('sdTimerAuto')}</span>
      ) : (
        <button
          type="button"
          className="small danger"
          onClick={() => send({ type: 'death.save', as: sheet.id })}
        >
          {t(left === null ? 'sdTimerRoll' : 'sdTimerPass')}
        </button>
      )}
    </div>
  );
}

const DOWN = ['unconscious', 'dying', 'dead', 'paralyzed', 'stunned'] as const;

/** Sterbende Figuren auf der Karte, die dieser Bogen stabilisieren könnte. */
const dyingIds = (s: GameState, sheet: Character): string[] =>
  sheet.templateId !== 'shadowdark' || DOWN.some((x) => sheet.conditions.includes(x))
    ? []
    : Object.values(s.tokens)
        .filter((x) => x.conditions.includes('dying') && x.characterId !== sheet.id)
        .map((x) => x.id);

/** Shadowdark: Knopf „Stabilisieren“ je sterbender Figur (Intelligenz gegen SG 15). */
export function StabilizeButtons({ sheet }: { sheet: Character }) {
  const ids = useGame(useShallow((s) => dyingIds(s, sheet)));
  const tokens = useGame((s) => s.tokens);
  if (!ids.length) return null;
  return (
    <div className="death-save" data-testid="stabilize">
      {ids.map((id) => (
        <div key={id} title={t('sdStabilizeHint', { dc: STABILIZE_DC })}>
          <RollButtons
            label={t('sdStabilize', { name: tokens[id]?.name || '?' })}
            testId="stabilize-roll"
            onRoll={(advantage) =>
              send({
                type: 'death.stabilize',
                as: sheet.id,
                targetId: id,
                ...(advantage ? { advantage } : {}),
              })
            }
          />
        </div>
      ))}
    </div>
  );
}
