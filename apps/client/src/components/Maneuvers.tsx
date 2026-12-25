import type { Combatant, Maneuver, PercentManeuver, ShoveMode } from '@vtt/shared';
import { useMapless } from '../lib/zones';
import { send } from '../lib/socket';
import { editionOf, editionText } from '../lib/edition';
import { useGame, type GameState } from '../lib/store';
import { t, type TextKey } from '../i18n';

type Props = { c: Combatant; target: string | null };

interface Button {
  maneuver: Maneuver;
  mode?: ShoveMode;
  icon: string;
  label: TextKey;
  hint: TextKey;
}

const BUTTONS: Button[] = [
  { maneuver: 'grapple', icon: '🤼', label: 'manGrapple', hint: 'manGrappleHint' },
  { maneuver: 'shove', mode: 'prone', icon: '⤵', label: 'manShove', hint: 'manShoveHint' },
  { maneuver: 'shove', mode: 'push', icon: '⇥', label: 'manPush', hint: 'manPushHint' },
];

/** Call of Cthulhu, Delta Green: vergleichende Nahkampfprobe. */
const PERCENT_BUTTONS: {
  maneuver: PercentManeuver;
  icon: string;
  label: TextKey;
  hint: TextKey;
}[] = [
  { maneuver: 'prone', icon: '⤵', label: 'logPmProne', hint: 'pmProneHint' },
  { maneuver: 'disarm', icon: '🫳', label: 'logPmDisarm', hint: 'pmDisarmHint' },
  { maneuver: 'hold', icon: '🤼', label: 'logPmHold', hint: 'pmHoldHint' },
];

function PercentManeuverButtons({ target, held }: { target: string | null; held: boolean }) {
  return (
    <>
      {PERCENT_BUTTONS.map((b) => (
        <button
          key={b.maneuver}
          type="button"
          className={`icon std maneuver ${b.maneuver}`}
          data-testid={`pm-${b.maneuver}`}
          aria-label={t(b.label)}
          title={`${t(b.label)}: ${t(target ? b.hint : 'manPick')}`}
          onClick={() =>
            target
              ? send({ type: 'percent.maneuver', maneuver: b.maneuver, targetId: target })
              : useGame.getState().pushError(`${t(b.label)}: ${t('manPick')}`)
          }
        >
          {b.icon}
        </button>
      ))}
      {held && (
        <button
          type="button"
          className="icon std maneuver escape"
          data-testid="pm-escape"
          aria-label={t('logPmEscape')}
          title={`${t('logPmEscape')}: ${t('pmEscapeHint')}`}
          onClick={() => send({ type: 'percent.maneuver', maneuver: 'escape' })}
        >
          🔓
        </button>
      )}
    </>
  );
}

/** Ist eine Figur des Teilnehmers gepackt? */
function grappled(s: GameState, c: Combatant): boolean {
  return Object.values(s.tokens).some(
    (tok) =>
      (tok.id === c.tokenId || (!!c.characterId && tok.characterId === c.characterId)) &&
      tok.conditions.includes('grappled'),
  );
}

/** Packen, Stoßen, Befreien (D&D 5e) bzw. Manöver nach Prozentwerten für die Figur am Zug. */
export function ManeuverButtons({ c, target, percent }: Props & { percent: boolean }) {
  const edition = useGame(editionOf);
  const held = useGame((s) => grappled(s, c));
  const mapless = useMapless();
  if (percent) return <PercentManeuverButtons target={target} held={held} />;
  return (
    <>
      {BUTTONS.filter((b) => !mapless || b.mode !== 'push').map((b) => (
        <button
          key={b.label}
          type="button"
          className={`icon std maneuver ${b.maneuver}`}
          data-testid={`man-${b.mode ?? b.maneuver}`}
          aria-label={t(b.label)}
          title={`${t(b.label)}: ${t(target ? editionText(b.hint, edition) : 'manPick')}`}
          onClick={() =>
            target &&
            send({
              type: 'combat.maneuver',
              maneuver: b.maneuver,
              targetId: target,
              ...(b.mode ? { mode: b.mode } : {}),
            })
          }
        >
          {b.icon}
        </button>
      ))}
      {held && (
        <button
          type="button"
          className="icon std maneuver escape"
          data-testid="man-escape"
          aria-label={t('manEscape')}
          title={`${t('manEscape')}: ${t(editionText('manEscapeHint', edition))}`}
          onClick={() => send({ type: 'combat.maneuver', maneuver: 'escape' })}
        >
          🔓
        </button>
      )}
    </>
  );
}

/** Gepackte Figuren mit Loslassen-Knopf (Besitzer und SL). */
export function GrappleBadge({ c, own }: { c: Combatant; own: boolean }) {
  // Stabiler Selektor (String), sonst rendert Zustand endlos neu.
  const joined = useGame((s) =>
    (c.grapples ?? []).map((id) => `${id}\u0000${s.tokens[id]?.name ?? '?'}`).join('\u0001'),
  );
  const names = joined
    ? joined.split('\u0001').map((x) => {
        const [id = '', name = '?'] = x.split('\u0000');
        return { id, name };
      })
    : [];
  const canRelease = useGame((s) => own || s.me?.role === 'gm');
  if (!names.length) return null;
  const list = names.map((n) => n.name).join(', ');
  return (
    <span
      className="std-badge grapple"
      title={t('manHolding', { list })}
      data-testid="grapple-badge"
    >
      🤼
      {canRelease &&
        names.map((n) => (
          <button
            key={n.id}
            type="button"
            className="small grapple-release"
            title={t('manRelease', { name: n.name })}
            aria-label={t('manRelease', { name: n.name })}
            onClick={() => send({ type: 'combat.maneuver', maneuver: 'release', targetId: n.id })}
          >
            ✋
          </button>
        ))}
    </span>
  );
}
