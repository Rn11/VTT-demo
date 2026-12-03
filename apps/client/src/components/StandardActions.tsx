import { useState } from 'react';
import {
  CUNNING_ACTIONS,
  MAX_TRIGGER,
  STANDARD_ACTIONS,
  hasCunningAction,
  slotSpent,
  type Combatant,
  type StandardAction,
} from '@vtt/shared';
import { send } from '../lib/socket';
import { useGame, type GameState } from '../lib/store';
import { t, type TextKey } from '../i18n';
import { isOwn } from './CombatPanel';

type Props = { c: Combatant };

const ICON: Record<StandardAction, string> = {
  disengage: '↩',
  dodge: '🛡',
  help: '🤝',
  hide: '🫥',
  ready: '⏳',
};
const LABEL: Record<StandardAction, TextKey> = {
  disengage: 'stdDisengage',
  dodge: 'stdDodge',
  help: 'stdHelp',
  hide: 'stdHide',
  ready: 'stdReady',
};
const HINT: Record<StandardAction, TextKey> = {
  disengage: 'stdDisengageHint',
  dodge: 'stdDodgeHint',
  help: 'stdHelpHint',
  hide: 'stdHideHint',
  ready: 'stdReadyHint',
};

/** Erstes ausgewähltes Ziel, das nicht zum Teilnehmer gehört. */
function helpTarget(s: GameState, c: Combatant): string | null {
  return (
    s.selectedTokenIds.find((id) => {
      const tok = s.tokens[id];
      return !!tok && tok.id !== c.tokenId && (!c.characterId || tok.characterId !== c.characterId);
    }) ?? null
  );
}

/** Raffinierte Aktion: Rückzug/Verstecken als Bonusaktion, wenn die Aktion schon verbraucht ist. */
function cunning(s: GameState, c: Combatant): boolean {
  const tok = c.tokenId ? s.tokens[c.tokenId] : undefined;
  const charId = c.characterId ?? tok?.characterId;
  const sheet = charId ? s.characters[charId] : undefined;
  return hasCunningAction(sheet?.values) && slotSpent(c, 'action') && !c.bonus;
}

/** Knöpfe für Standardaktionen (D&D 5e) der Figur am Zug; SL und Besitzer. */
export function StandardActions({ c }: Props) {
  const allowed = useGame((s) => s.me?.role === 'gm' || isOwn(s, c));
  const target = useGame((s) => helpTarget(s, c));
  const asBonus = useGame((s) => cunning(s, c));
  const [readying, setReadying] = useState(false);
  const [trigger, setTrigger] = useState('');
  if (!allowed) return null;
  const run = (action: StandardAction, extra: { targetId?: string; trigger?: string } = {}) => {
    const bonus = asBonus && CUNNING_ACTIONS.includes(action);
    send({ type: 'combat.standard', action, ...extra, ...(bonus ? { bonus } : {}) });
  };
  const click = (action: StandardAction) => {
    if (action === 'ready') return setReadying((x) => !x);
    run(action, action === 'help' && target ? { targetId: target } : {});
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    run('ready', { trigger: trigger.trim() });
    setReadying(false);
    setTrigger('');
  };
  return (
    <span className="std-actions" data-testid="std-actions">
      {STANDARD_ACTIONS.map((a) => {
        const bonus = asBonus && CUNNING_ACTIONS.includes(a) ? ` (${t('econBonus')})` : '';
        const noTarget = a === 'help' && !target;
        return (
          <button
            key={a}
            type="button"
            className={`icon std ${a}`}
            aria-label={t(LABEL[a])}
            title={`${t(LABEL[a])}${bonus}: ${t(noTarget ? 'stdHelpPick' : HINT[a])}`}
            aria-pressed={a === 'ready' ? readying : undefined}
            onClick={() => click(a)}
          >
            {ICON[a]}
          </button>
        );
      })}
      {readying && (
        <form className="std-ready" onSubmit={submit}>
          <input
            autoFocus
            value={trigger}
            maxLength={MAX_TRIGGER}
            placeholder={t('stdReadyTrigger')}
            aria-label={t('stdReadyTrigger')}
            onChange={(e) => setTrigger(e.target.value)}
          />
          <button type="submit" className="small">
            {t('stdReadyOk')}
          </button>
        </form>
      )}
    </span>
  );
}

const BADGES: { key: 'disengage' | 'dodge' | 'help' | 'ready'; icon: string; label: TextKey }[] = [
  { key: 'disengage', icon: '↩', label: 'stdDisengageOn' },
  { key: 'dodge', icon: '🛡', label: 'stdDodgeOn' },
  { key: 'help', icon: '🤝', label: 'stdHelpOn' },
  { key: 'ready', icon: '⏳', label: 'stdReadyOn' },
];

/** Laufende Wirkungen der Standardaktionen als kleine Symbole. */
export function StandardBadges({ c }: Props) {
  const on = BADGES.filter((b) => !!c[b.key]);
  if (!on.length) return null;
  return (
    <span className="std-badges" data-testid="std-badges">
      {on.map((b) => (
        <span
          key={b.key}
          className={`std-badge ${b.key}`}
          title={t(b.label)}
          aria-label={t(b.label)}
        >
          {b.icon}
        </span>
      ))}
    </span>
  );
}
