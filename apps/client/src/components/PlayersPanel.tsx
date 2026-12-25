import { useEffect, useState } from 'react';
import { DEFAULT_RIGHTS, PLAYER_RIGHTS, type Player, type PlayerRight } from '@vtt/shared';
import { api, copyText, inviteUrl, isLocalHost } from '../lib/api';
import { send, socket } from '../lib/socket';
import { shownSceneId, useGame } from '../lib/store';
import { AutoHpSection } from './AutoHp';
import { FoeKnowledgeSection } from './TokenKnowledge';
import { t, type TextKey } from '../i18n';
import { Section } from './ui';
import { Icon } from './Icon';
import { CoGmSection } from './CoGmSection';
import { BoundariesSection } from './Safety';
import { StandInField } from './StandIn';

function useCopied(): [boolean, () => void] {
  const [copied, setCopied] = useState(false);
  return [
    copied,
    () => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    },
  ];
}

/** Gruppe aufteilen: Spieler in eine andere Szene schicken oder zur Gruppe zurückholen. */
function PlayerScene({ p }: { p: Player }) {
  const scenes = Object.values(useGame((s) => s.scenes)).sort((a, b) => a.sort - b.sort);
  const activeId = useGame((s) => s.adventure?.activeSceneId ?? null);
  if (scenes.length < 2) return null;
  const own = p.sceneId ?? null;
  return (
    <div className="assign">
      <span className="assign-label">{t('playerScene')}</span>
      <select
        aria-label={`${t('playerScene')}: ${p.name}`}
        data-testid="player-scene"
        value={own ?? ''}
        onChange={(e) => send({ type: 'player.scene', id: p.id, sceneId: e.target.value || null })}
      >
        <option value="">{t('playerSceneGroup')}</option>
        {scenes
          .filter((s) => s.id !== activeId)
          .map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
      </select>
      {own && <span className="badge">{t('playerSceneSplit')}</span>}
    </div>
  );
}

const RIGHT_LABELS: Record<PlayerRight, TextKey> = {
  draw: 'rightDraw',
  ruler: 'rightRuler',
  ping: 'rightPing',
  journal: 'rightJournal',
  dice: 'rightDice',
  ownDice: 'rightOwnDice',
};

/** Was Spieler dürfen: gilt für alle Spieler ohne eigene Ausnahme. */
function RightsSection() {
  const rights = useGame((s) => s.adventure?.rights) ?? DEFAULT_RIGHTS;
  return (
    <Section title={t('rightsTitle')}>
      <p className="muted small">{t('rightsHint')}</p>
      <div className="stack" role="group" aria-label={t('rightsTitle')}>
        {PLAYER_RIGHTS.map((r) => (
          <label key={r} className="check">
            <input
              type="checkbox"
              checked={rights[r]}
              onChange={(e) => send({ type: 'rights.update', rights: { [r]: e.target.checked } })}
            />{' '}
            {t(RIGHT_LABELS[r])}
          </label>
        ))}
      </div>
    </Section>
  );
}

/** Ausnahmen für einen Spieler: je Recht wie Gruppe, erlaubt oder gesperrt. */
function OwnRightsEditor({ p }: { p: Player }) {
  const group = useGame((s) => s.adventure?.rights) ?? DEFAULT_RIGHTS;
  const count = Object.keys(p.rights ?? {}).length;
  // Zuschauer dürfen ohnehin nichts.
  if (p.spectator) return null;
  return (
    <details className="own-rights" data-testid="own-rights">
      <summary>
        {t('ownRights')} {count > 0 && <span className="badge">{count}</span>}
      </summary>
      {PLAYER_RIGHTS.map((r) => {
        const own = p.rights?.[r];
        return (
          <label key={r}>
            <span>{t(RIGHT_LABELS[r])}</span>
            <select
              aria-label={`${t(RIGHT_LABELS[r])}: ${p.name}`}
              value={own === undefined ? '' : own ? 'on' : 'off'}
              onChange={(e) =>
                send({
                  type: 'rights.player',
                  id: p.id,
                  rights: { [r]: e.target.value === '' ? null : e.target.value === 'on' },
                })
              }
            >
              <option value="">{t(group[r] ? 'rightGroupOn' : 'rightGroupOff')}</option>
              <option value="on">{t('rightOn')}</option>
              <option value="off">{t('rightOff')}</option>
            </select>
          </label>
        );
      })}
    </details>
  );
}

function PlayerCard({ p }: { p: Player }) {
  const online = useGame((s) => s.online.includes(p.id));
  const coGm = useGame((s) => s.me?.coGm === true);
  const offline = useGame((s) => s.status !== 'online');
  const adventureId = useGame((s) => s.adventure?.id);
  const characters = Object.values(useGame((s) => s.characters));
  const sceneId = useGame(shownSceneId);
  const tokens = Object.values(useGame((s) => s.tokens)).filter((x) => x.sceneId === sceneId);
  const [name, setName] = useState(p.name);
  const [copied, markCopied] = useCopied();
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setName(p.name), [p.name]);

  const own = characters.filter((c) => c.ownerPlayerId === p.id);
  const free = characters.filter((c) => c.ownerPlayerId !== p.id);
  const ownTokens = tokens.filter((x) => x.ownerPlayerId === p.id);
  const otherTokens = tokens.filter((x) => x.ownerPlayerId !== p.id);

  const rename = () => {
    const n = name.trim();
    if (n && n !== p.name) send({ type: 'player.update', id: p.id, name: n });
    else setName(p.name);
  };

  const personalLink = async () => {
    if (!adventureId) return;
    setError(null);
    try {
      const r = await api.post<{ path: string }>(
        `/api/adventures/${adventureId}/players/${p.id}/link`,
      );
      await copyText(`${location.origin}${r.path}`);
      markCopied();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <li className="card player-card" data-testid="player-card">
      <div className="row player-head">
        <span
          className={`dot${online ? ' on' : ''}`}
          style={{ background: p.color }}
          title={online ? t('online') : t('offlineShort')}
        />
        <input
          className="title-input grow"
          aria-label={t('playerName')}
          value={name}
          maxLength={40}
          onChange={(e) => setName(e.target.value)}
          onBlur={rename}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        />
        <input
          type="color"
          aria-label={t('playerColor')}
          value={p.color}
          onChange={(e) => send({ type: 'player.update', id: p.id, color: e.target.value })}
        />
      </div>

      <label className="check" title={t('spectatorHint')}>
        <input
          type="checkbox"
          aria-label={`${t('spectator')}: ${p.name}`}
          checked={p.spectator === true}
          onChange={(e) => send({ type: 'player.update', id: p.id, spectator: e.target.checked })}
        />{' '}
        {t('spectator')}
      </label>

      <StandInField p={p} />

      <OwnRightsEditor p={p} />

      <PlayerScene p={p} />

      <div className="assign">
        <span className="assign-label">{t('characters')}</span>
        <span className="chips">
          {own.length === 0 && <span className="muted">{t('nothingAssigned')}</span>}
          {own.map((c) => (
            <span key={c.id} className="chip">
              {c.name}
              <button
                type="button"
                className="icon"
                aria-label={`${t('unassign')}: ${c.name}`}
                onClick={() => send({ type: 'character.update', id: c.id, ownerPlayerId: null })}
              >
                ✕
              </button>
            </span>
          ))}
        </span>
        {free.length > 0 && (
          <select
            aria-label={t('assignCharacter')}
            value=""
            onChange={(e) =>
              e.target.value &&
              send({ type: 'character.update', id: e.target.value, ownerPlayerId: p.id })
            }
          >
            <option value="">{t('assignCharacter')}</option>
            {free.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="assign">
        <span className="assign-label">{t('tokensOfPlayer')}</span>
        <span className="chips">
          {ownTokens.length === 0 && <span className="muted">{t('nothingAssigned')}</span>}
          {ownTokens.map((x) => (
            <span key={x.id} className="chip">
              {x.name || '?'}
              <button
                type="button"
                className="icon"
                aria-label={`${t('unassign')}: ${x.name}`}
                onClick={() => send({ type: 'token.update', id: x.id, ownerPlayerId: null })}
              >
                ✕
              </button>
            </span>
          ))}
        </span>
        {otherTokens.length > 0 && (
          <select
            aria-label={t('assignToken')}
            value=""
            onChange={(e) =>
              e.target.value &&
              send({ type: 'token.update', id: e.target.value, ownerPlayerId: p.id })
            }
          >
            <option value="">{t('assignToken')}</option>
            {otherTokens.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name || '?'}
                {x.hidden ? ' (versteckt)' : ''}
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="row end">
        <button
          type="button"
          className="secondary small"
          title={t('previewHint')}
          aria-label={`${t('previewStart')}: ${p.name}`}
          disabled={offline}
          onClick={() => socket.viewAs(p.id)}
        >
          <Icon name="eye" /> {t('previewStart')}
        </button>
        {!coGm && (
          <button
            type="button"
            className="secondary small"
            onClick={() => void personalLink()}
            title={t('personalLinkHint')}
          >
            <Icon name="link" /> {copied ? t('copied') : t('personalLink')}
          </button>
        )}
        <button
          type="button"
          className="secondary small danger"
          onClick={() =>
            window.confirm(t('removePlayerConfirm', { name: p.name })) &&
            send({ type: 'player.remove', id: p.id })
          }
        >
          {t('removePlayer')}
        </button>
      </div>
      {error && <p className="error-text">{error}</p>}
    </li>
  );
}

export function PlayersPanel() {
  const players = Object.values(useGame((s) => s.players));
  const invite = useGame((s) => s.adventure?.inviteToken);
  const coGm = useGame((s) => s.me?.coGm === true);
  const [copied, markCopied] = useCopied();
  return (
    <div className="panel">
      {invite && (
        <Section title={t('invitePlayers')}>
          <p className="muted small">{t('inviteHint')}</p>
          {isLocalHost(location.hostname) && (
            <p className="small invite-local">{t('inviteLocal')}</p>
          )}
          <div className="row">
            <code className="invite-url grow">{inviteUrl(invite)}</code>
            <button
              type="button"
              className="small"
              onClick={() => {
                void copyText(inviteUrl(invite));
                markCopied();
              }}
            >
              {copied ? t('copied') : t('copyInvite')}
            </button>
          </div>
        </Section>
      )}
      {!coGm && <CoGmSection />}
      <BoundariesSection />
      <RightsSection />
      <AutoHpSection />
      <FoeKnowledgeSection />
      <Section title={t('playersTitle')}>
        {players.length === 0 && <p className="empty">{t(coGm ? 'coGmNoPlayers' : 'noPlayers')}</p>}
        <ul className="cards">
          {players.map((p) => (
            <PlayerCard key={p.id} p={p} />
          ))}
        </ul>
      </Section>
    </div>
  );
}
