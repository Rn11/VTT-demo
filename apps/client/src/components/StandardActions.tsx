import { useState } from 'react';
import {
  CUNNING_ACTIONS,
  MAX_TRIGGER,
  STANDARD_ACTIONS,
  hasCunningAction,
  percentSystem,
  slotSpent,
  type Combatant,
  type StandardAction,
  type MarkKind,
} from '@vtt/shared';
import { send } from '../lib/socket';
import { editionOf, editionText } from '../lib/edition';
import { useGame, type GameState } from '../lib/store';
import { t, type TextKey } from '../i18n';
import { shakeable } from '../lib/endings';
import { isOwn } from '../lib/ownTurn';
import { GrappleBadge, ManeuverButtons } from './Maneuvers';
import {
  combatantSheet,
  readiedPayload,
  readyChoices,
  releasable,
  releaseReadied,
} from '../lib/ready';

type Props = { c: Combatant };

const ICON: Record<StandardAction, string> = {
  disengage: '↩',
  dodge: '🛡',
  help: '🤝',
  hide: '🫥',
  ready: '⏳',
  aim: '🎯',
};
const LABEL: Record<StandardAction, TextKey> = {
  disengage: 'stdDisengage',
  dodge: 'stdDodge',
  help: 'stdHelp',
  hide: 'stdHide',
  ready: 'stdReady',
  aim: 'stdAim',
};
const HINT: Record<StandardAction, TextKey> = {
  disengage: 'stdDisengageHint',
  dodge: 'stdDodgeHint',
  help: 'stdHelpHint',
  hide: 'stdHideHint',
  ready: 'stdReadyHint',
  aim: 'stdAimHint',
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
  return hasCunningAction(sheet?.values) && slotSpent(c, 'action') && !slotSpent(c, 'bonus');
}

/** Knöpfe für Standardaktionen (D&D 5e) der Figur am Zug; SL und Besitzer. */
export function StandardActions({ c }: Props) {
  const allowed = useGame((s) => s.me?.role === 'gm' || isOwn(s, c));
  const target = useGame((s) => helpTarget(s, c));
  const canWake = useGame((s) => !!target && shakeable(s, s.tokens[target]));
  const edition = useGame(editionOf);
  const asBonus = useGame((s) => cunning(s, c));
  const sheet = useGame((s) => combatantSheet(s, c));
  const [readying, setReadying] = useState(false);
  const [trigger, setTrigger] = useState('');
  const [what, setWhat] = useState('');
  if (!allowed) return null;
  const percent = !!sheet && percentSystem(sheet.templateId) !== null;
  const choices = readyChoices(edition, sheet);
  const run = (
    action: StandardAction,
    extra: {
      targetId?: string;
      trigger?: string;
      readied?: ReturnType<typeof readiedPayload>;
    } = {},
  ) => {
    const bonus = asBonus && CUNNING_ACTIONS.includes(action);
    send({ type: 'combat.standard', action, ...extra, ...(bonus ? { bonus } : {}) });
  };
  const click = (action: StandardAction) => {
    if (action === 'ready') return setReadying((x) => !x);
    run(action, action === 'help' && target ? { targetId: target } : {});
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const readied = sheet && what ? readiedPayload(sheet, what) : undefined;
    run('ready', { trigger: trigger.trim(), ...(readied ? { readied } : {}) });
    setReadying(false);
    setTrigger('');
    setWhat('');
  };
  return (
    <span className="std-actions" data-testid="std-actions">
      {STANDARD_ACTIONS.filter((a) => a !== 'aim' || percent).map((a) => {
        const bonus = asBonus && CUNNING_ACTIONS.includes(a) ? ` (${t('econBonus')})` : '';
        const noTarget = a === 'help' && !target;
        return (
          <button
            key={a}
            type="button"
            className={`icon std ${a}`}
            aria-label={t(LABEL[a])}
            title={`${t(LABEL[a])}${bonus}: ${t(noTarget ? 'stdHelpPick' : editionText(HINT[a], edition))}`}
            aria-pressed={a === 'ready' ? readying : undefined}
            onClick={() => click(a)}
          >
            {ICON[a]}
          </button>
        );
      })}
      {target && canWake && (
        <button
          type="button"
          className="icon std shake"
          data-testid="std-shake"
          aria-label={t('shakeAwake')}
          title={`${t('shakeAwake')}: ${t('shakeHint')}`}
          onClick={() =>
            send({
              type: 'condition.shake',
              as: c.characterId ?? c.tokenId ?? '',
              targetId: target,
            })
          }
        >
          👋
        </button>
      )}
      <ManeuverButtons c={c} target={target} percent={percent} />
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
          {choices.length > 0 && (
            <select
              className="small"
              data-testid="ready-what"
              value={what}
              aria-label={t('stdReadyWhat')}
              title={t('stdReadyWhatHint')}
              onChange={(e) => setWhat(e.target.value)}
            >
              <option value="">{t('stdReadyFree')}</option>
              {choices.map((q) => (
                <option key={q.label} value={q.label}>
                  {q.label}
                  {q.use?.slot ? ' ✦' : ''}
                </option>
              ))}
            </select>
          )}
          <button type="submit" className="small">
            {t('stdReadyOk')}
          </button>
        </form>
      )}
    </span>
  );
}

const MARK_ICON: Readonly<Record<MarkKind, string>> = {
  sap: '💧',
  vex: '👁',
  slow: '🐌',
  hamstring: '🦵',
  shaken: '💫',
  staggered: '🥴',
  offGuard: '🫥',
  sundered: '🔨',
  dazed: '😵',
};

const BADGES: {
  key: 'disengage' | 'dodge' | 'help' | 'ready' | 'reckless';
  icon: string;
  label: TextKey;
}[] = [
  { key: 'disengage', icon: '↩', label: 'stdDisengageOn' },
  { key: 'dodge', icon: '🛡', label: 'stdDodgeOn' },
  { key: 'help', icon: '🤝', label: 'stdHelpOn' },
  { key: 'ready', icon: '⏳', label: 'stdReadyOn' },
  { key: 'reckless', icon: '💢', label: 'recklessOn' },
];

/** Laufende Wirkungen der Standardaktionen als kleine Symbole (plus Auslösen-Knopf). */
export function StandardBadges({ c }: Props) {
  const own = useGame((s) => isOwn(s, c));
  const canRelease = useGame((s) => releasable(s, c, own));
  const hidden = useGame((s) => s.me?.role === 'gm' && c.hidden);
  // Zauber ohne Konzentration: verloren.
  const lost = useGame(
    (s) => !!c.readied?.spell && !combatantSheet(s, c)?.conditions.includes('concentrating'),
  );
  const on = BADGES.filter((b) => !!c[b.key]);
  // Call of Cthulhu, Delta Green: zielt, in Deckung, kein Angriff in diesem Zug.
  const state: { key: string; icon: string; label: TextKey }[] = [
    ...(c.aim ? [{ key: 'aim', icon: '🎯', label: 'stdAimOn' as const }] : []),
    ...(c.dive ? [{ key: 'dive', icon: '🧱', label: 'diveOn' as const }] : []),
    ...(c.dove ? [{ key: 'dove', icon: '🚫', label: 'doveOn' as const }] : []),
  ];
  const marks = [...new Set((c.marks ?? []).map((m) => m.kind))];
  if (!on.length && !state.length && !marks.length && !c.grapples?.length) return null;
  const what = c.readied?.label;
  return (
    <span className="std-badges" data-testid="std-badges">
      {on.map((b) => {
        const label = b.key === 'ready' && what ? `${t(b.label)}: ${what}` : t(b.label);
        return (
          <span key={b.key} className={`std-badge ${b.key}`} title={label} aria-label={label}>
            {b.icon}
          </span>
        );
      })}
      {state.map((b) => (
        <span
          key={b.key}
          className={`std-badge ${b.key}`}
          data-testid={`badge-${b.key}`}
          title={t(b.label)}
          aria-label={t(b.label)}
        >
          {b.icon}
        </span>
      ))}
      {marks.map((kind) => (
        <span
          key={kind}
          className="std-badge"
          data-testid={`mark-${kind}`}
          title={t(`mark_${kind}`)}
          aria-label={t(`mark_${kind}`)}
        >
          {MARK_ICON[kind]}
        </span>
      ))}
      <GrappleBadge c={c} own={own} />
      {canRelease && (
        <button
          type="button"
          className="small ready-release"
          data-testid="ready-release"
          disabled={lost}
          title={lost ? t('stdReadyLost') : t('stdReadyReleaseHint', { what: what ?? '' })}
          onClick={() => releaseReadied(useGame.getState(), c, hidden)}
        >
          ⏳ {t('stdReadyRelease', { what: what ?? '' })}
        </button>
      )}
    </span>
  );
}
