import { BUFFS, burnLabel, carrierOf, exhaustionLevel, type Scene, type Token } from '@vtt/shared';
import type { CSSProperties, DragEvent, PointerEvent } from 'react';
import { t, type TextKey } from '../../i18n';
import { assetUrl } from '../../lib/api';
import { heightLabel } from '../../lib/floors';
import { useSpeechShown } from '../../lib/speech';
import { realOwner } from '../../lib/standIn';
import { useGame } from '../../lib/store';
import { tokenRing } from '../../lib/tokenRing';
import { usePatterns } from '../../lib/readability';
import { Icon } from '../Icon';
import { CONDITION_ICONS } from '../map/conditions';
import { isFallen } from '../map/FallenMark';
import { HEALTH_SHARE, hpColor, hpPatternColor } from '../map/tokenArt';
import { healthText } from '../TokenKnowledge';

const css = (color: number): string => `#${color.toString(16).padStart(6, '0')}`;

interface Mark {
  key: string;
  icon: string;
  label: string;
}

/** Zustände, Dauerwirkungen und Effekte als Symbole mit Namen. */
function marksOf(tok: Token, exhaustion: number): Mark[] {
  return [
    ...(exhaustion > 0
      ? [
          {
            key: 'tired',
            icon: `😩${exhaustion}`,
            label: t('exhaustion', { level: String(exhaustion) }),
          },
        ]
      : []),
    ...tok.conditions.map((c) => ({
      key: c,
      icon: CONDITION_ICONS[c],
      label: t(`cond_${c}` as TextKey),
    })),
    ...(tok.buffs ?? []).map((b) => ({
      key: `buff-${b.key}`,
      icon: BUFFS[b.key].icon,
      label: t(`buffName_${b.key}` as TextKey),
    })),
    ...(tok.effects ?? []).map((e) => ({ key: `fx-${e.id}`, icon: e.icon, label: e.name })),
    ...(tok.locked ? [{ key: 'locked', icon: '🔒', label: t('tokenLocked') }] : []),
  ].filter((m, i, all) => all.findIndex((x) => x.icon === m.icon && x.label === m.label) === i);
}

/** Bekannter Stand der Trefferpunkte: Zahlen oder nur die freigegebene Stufe. */
function hpOf(tok: Token): { share: number; text: string } | null {
  if (tok.hp !== null && tok.hpMax)
    return {
      share: Math.min(1, Math.max(0, tok.hp / tok.hpMax)),
      text: `${tok.hp}/${tok.hpMax}${tok.hpTemp ? ` +${tok.hpTemp}` : ''}`,
    };
  return tok.health ? { share: HEALTH_SHARE[tok.health], text: healthText(tok.health) } : null;
}

interface Props {
  token: Token;
  scene: Scene;
  onTurn: boolean;
  draggable: boolean;
  onPick: (additive: boolean) => void;
  onDown: (e: PointerEvent) => void;
  onMenuKey: (el: HTMLElement) => void;
  onDragStart: (e: DragEvent) => void;
  onDragEnd: () => void;
}

/** Figur als Karte: Bild, Name, Trefferpunkte, Zustände. Antippen wählt sie (als Ziel oder zum Bewegen). */
export function ZoneCard(props: Props) {
  const { token: tok, scene, onTurn, draggable } = props;
  const selected = useGame((s) => s.selectedTokenIds.includes(tok.id));
  const ownerColor = useGame((s) => s.players[realOwner(tok) ?? '']?.color ?? null);
  const exhaustion = useGame((s) =>
    tok.characterId ? exhaustionLevel(s.characters[tok.characterId]?.values) : 0,
  );
  const carrier = useGame((s) => carrierOf(tok, (id) => s.tokens[id])?.name);
  const bubble = useGame((s) => s.speech.bubbles[tok.id]?.text);
  const speech = useSpeechShown((s) => s.on);
  const patterns = usePatterns((s) => s.on);
  const ring = tokenRing(tok, ownerColor);
  const hp = hpOf(tok);
  const marks = marksOf(tok, exhaustion);
  const extra = [heightLabel(tok, scene), burnLabel(tok)].filter(Boolean).join(' · ');
  const name = tok.name || '?';
  const state = [
    onTurn ? 'on-turn' : '',
    tok.hidden ? 'is-hidden' : '',
    isFallen(tok) ? 'is-fallen' : '',
    selected ? 'selected' : '',
  ];
  return (
    <li className="zone-slot">
      <button
        type="button"
        className={['zone-card', ...state].filter(Boolean).join(' ')}
        style={{ '--ring': ring.color } as CSSProperties}
        data-token={tok.id}
        aria-pressed={selected}
        draggable={draggable}
        onClick={(e) => props.onPick(e.shiftKey)}
        onPointerDown={props.onDown}
        onKeyDown={(e) => {
          if (e.key !== 'ContextMenu' && !(e.key === 'F10' && e.shiftKey)) return;
          e.preventDefault();
          props.onMenuKey(e.currentTarget);
        }}
        onDragStart={props.onDragStart}
        onDragEnd={props.onDragEnd}
      >
        <span className="zone-face" aria-hidden>
          {tok.assetId ? (
            <img src={assetUrl(tok.assetId, true)} alt="" draggable={false} />
          ) : (
            <span style={{ background: tok.color }}>{Array.from(name)[0]}</span>
          )}
        </span>
        <span className="zone-facts">
          <span className="zone-name">
            {tok.hidden && (
              <span title={t('hiddenToken')}>
                <Icon name="eyeOff" size={13} />
                <span className="sr-only">{t('hiddenToken')}</span>
              </span>
            )}{' '}
            {name}
            {onTurn && <span className="sr-only"> ({t('zoneOnTurn')})</span>}
          </span>
          {hp && (
            <span className="zone-hp">
              <span className="zone-hp-bar" aria-hidden>
                <span
                  style={{
                    width: `${hp.share * 100}%`,
                    background: css((patterns ? hpPatternColor : hpColor)(hp.share)),
                  }}
                />
              </span>
              <span className="zone-hp-text">{hp.text}</span>
            </span>
          )}
          {marks.length > 0 && (
            <span className="zone-marks">
              {marks.map((m) => (
                <span key={m.key} title={m.label}>
                  <span aria-hidden>{m.icon}</span>
                  <span className="sr-only">{m.label}</span>
                </span>
              ))}
            </span>
          )}
          {(carrier || extra) && (
            <span className="zone-extra">
              {[carrier && t('tokenCarriedBy', { name: carrier }), extra]
                .filter(Boolean)
                .join(' · ')}
            </span>
          )}
        </span>
      </button>
      {speech && bubble && <p className="zone-bubble">{bubble}</p>}
    </li>
  );
}
