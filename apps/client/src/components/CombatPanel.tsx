import { useState, type FormEvent } from 'react';
import type { Combatant } from '@vtt/shared';
import { send } from '../lib/socket';
import { shownSceneId, useGame, type GameState } from '../lib/store';
import { t } from '../i18n';
import { Section } from './ui';

/** Gehört der Eintrag (über Charakter oder Figur) dem eigenen Spieler? */
function isOwn(s: GameState, c: Combatant): boolean {
  const me = s.me?.playerId;
  if (!me) return false;
  const ch = c.characterId ? s.characters[c.characterId] : undefined;
  const tok = c.tokenId ? s.tokens[c.tokenId] : undefined;
  return ch?.ownerPlayerId === me || tok?.ownerPlayerId === me;
}

function EffectForm({ id }: { id: string }) {
  const [name, setName] = useState('');
  const [rounds, setRounds] = useState(1);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    send({ type: 'combat.effect.add', id, name: name.trim(), rounds });
    setName('');
  };
  return (
    <form className="row effect-form" onSubmit={submit}>
      <input
        value={name}
        maxLength={40}
        placeholder={t('effectName')}
        aria-label={t('effectName')}
        onChange={(e) => setName(e.target.value)}
      />
      <input
        type="number"
        min={1}
        max={100}
        value={rounds}
        aria-label={t('effectRounds')}
        className="num"
        onChange={(e) => setRounds(Math.max(1, Math.min(100, Number(e.target.value) || 1)))}
      />
      <button type="submit" className="small">
        {t('effectAdd')}
      </button>
    </form>
  );
}

function CombatantRow({ c, current }: { c: Combatant; current: boolean }) {
  const isGm = useGame((s) => s.me?.role === 'gm');
  const own = useGame((s) => isOwn(s, c));
  const [init, setInit] = useState<string | null>(null);
  const saveInit = () => {
    if (init === null) return;
    const n = init.trim() === '' ? null : Math.trunc(Number(init));
    if (n === null || Number.isFinite(n)) send({ type: 'combat.update', id: c.id, initiative: n });
    setInit(null);
  };
  return (
    <li className={`card combatant${current ? ' current' : ''}${c.hidden ? ' hidden' : ''}`}>
      <div className="row">
        {isGm ? (
          <input
            className="num"
            type="number"
            aria-label={`${t('combatInitiative')}: ${c.name}`}
            value={init ?? c.initiative ?? ''}
            onChange={(e) => setInit(e.target.value)}
            onBlur={saveInit}
            onKeyDown={(e) => e.key === 'Enter' && saveInit()}
          />
        ) : (
          <span className="init">{c.initiative ?? '–'}</span>
        )}
        <strong className="grow">{c.name}</strong>
        {(isGm || (own && c.initiative === null)) && (
          <button
            type="button"
            className="icon"
            title={t('combatRoll')}
            aria-label={`${t('combatRoll')}: ${c.name}`}
            onClick={() => send({ type: 'combat.roll', ids: [c.id] })}
          >
            🎲
          </button>
        )}
        {isGm && (
          <>
            <button
              type="button"
              className="icon"
              title={c.hidden ? t('combatShow') : t('combatHide')}
              aria-label={`${c.hidden ? t('combatShow') : t('combatHide')}: ${c.name}`}
              onClick={() => send({ type: 'combat.update', id: c.id, hidden: !c.hidden })}
            >
              {c.hidden ? '🙈' : '👁️'}
            </button>
            <button
              type="button"
              className="icon"
              title={t('combatRemove')}
              aria-label={`${t('combatRemove')}: ${c.name}`}
              onClick={() => send({ type: 'combat.remove', id: c.id })}
            >
              ✕
            </button>
          </>
        )}
      </div>
      {c.effects.length > 0 && (
        <ul className="effects">
          {c.effects.map((e) => (
            <li key={e.id} className="badge">
              {e.name} · {t('effectLeft', { n: e.rounds })}
              {isGm && (
                <button
                  type="button"
                  className="link"
                  aria-label={`${t('effectRemove')}: ${e.name}`}
                  onClick={() => send({ type: 'combat.effect.remove', id: c.id, effectId: e.id })}
                >
                  ✕
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {isGm && <EffectForm id={c.id} />}
    </li>
  );
}

function AddForm() {
  const [name, setName] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    send({
      type: 'combat.add',
      entries: [{ name: name.trim(), tokenId: null, characterId: null, hidden: false }],
    });
    setName('');
  };
  return (
    <form className="row" onSubmit={submit}>
      <input
        className="grow"
        value={name}
        maxLength={60}
        placeholder={t('combatAddName')}
        aria-label={t('combatAddName')}
        onChange={(e) => setName(e.target.value)}
      />
      <button type="submit">{t('combatAdd')}</button>
    </form>
  );
}

function addSceneTokens(s: GameState): void {
  const sceneId = shownSceneId(s);
  const inCombat = new Set(s.combat.combatants.map((c) => c.tokenId));
  const chars = Object.values(s.characters);
  const entries = Object.values(s.tokens)
    .filter((tok) => tok.sceneId === sceneId && !inCombat.has(tok.id))
    .map((tok) => ({
      name: (tok.name || '?').slice(0, 60),
      tokenId: tok.id,
      characterId:
        chars.find((c) => c.name === tok.name && c.ownerPlayerId === tok.ownerPlayerId)?.id ?? null,
      hidden: tok.hidden,
    }))
    .slice(0, 50);
  if (entries.length > 0) send({ type: 'combat.add', entries });
}

export function CombatPanel() {
  const combat = useGame((s) => s.combat);
  const isGm = useGame((s) => s.me?.role === 'gm');
  const ownTurn = useGame((s) => {
    const cur = s.combat.combatants.find((c) => c.id === s.combat.currentId);
    return Boolean(cur && isOwn(s, cur));
  });
  const missing = combat.combatants.filter((c) => c.initiative === null).map((c) => c.id);

  const actions = isGm ? (
    combat.active ? (
      <button
        type="button"
        className="secondary"
        onClick={() => window.confirm(t('combatEndConfirm')) && send({ type: 'combat.end' })}
      >
        {t('combatEnd')}
      </button>
    ) : (
      <button
        type="button"
        disabled={combat.combatants.length === 0}
        onClick={() => send({ type: 'combat.start' })}
      >
        ⚔️ {t('combatStart')}
      </button>
    )
  ) : null;

  return (
    <div className="panel">
      <Section
        title={combat.active ? t('combatRound', { n: combat.round }) : t('tabCombat')}
        actions={actions}
      >
        {combat.active && (
          <div className="row">
            {isGm && (
              <button
                type="button"
                className="secondary"
                onClick={() => send({ type: 'combat.prev' })}
              >
                ◀ {t('combatPrev')}
              </button>
            )}
            {(isGm || ownTurn) && (
              <button type="button" onClick={() => send({ type: 'combat.next' })}>
                {isGm ? t('combatNext') : t('combatPass')} ▶
              </button>
            )}
            {!isGm && ownTurn && <span className="badge">{t('combatYourTurn')}</span>}
          </div>
        )}
        {isGm && (
          <div className="row">
            <button
              type="button"
              className="secondary"
              onClick={() => addSceneTokens(useGame.getState())}
            >
              {t('combatAddScene')}
            </button>
            {missing.length > 0 && (
              <button
                type="button"
                className="secondary"
                onClick={() => send({ type: 'combat.roll', ids: missing })}
              >
                🎲 {t('combatRollAll')}
              </button>
            )}
          </div>
        )}
        {isGm && <AddForm />}
        {combat.combatants.length === 0 && (
          <p className="empty">{isGm ? t('combatEmpty') : t('combatIdle')}</p>
        )}
        <ol className="cards combatants">
          {combat.combatants.map((c) => (
            <CombatantRow key={c.id} c={c} current={combat.active && c.id === combat.currentId} />
          ))}
        </ol>
      </Section>
    </div>
  );
}

/** Schmale Leiste über der Karte: Reihenfolge, aktueller Zug, Runde. */
export function InitiativeBar() {
  const combat = useGame((s) => s.combat);
  const isGm = useGame((s) => s.me?.role === 'gm');
  const ownTurn = useGame((s) => {
    const cur = s.combat.combatants.find((c) => c.id === s.combat.currentId);
    return Boolean(cur && isOwn(s, cur));
  });
  if (!combat.active || combat.combatants.length === 0) return null;
  return (
    <ol className="initiative-bar" aria-label={t('combatRound', { n: combat.round })}>
      <li className="round">{t('combatRound', { n: combat.round })}</li>
      {combat.currentId === null && <li className="current">{t('combatHiddenTurn')}</li>}
      {combat.combatants.map((c) => (
        <li
          key={c.id}
          className={`${c.id === combat.currentId ? 'current' : ''}${c.hidden ? ' hidden' : ''}`}
          title={c.effects.map((e) => `${e.name} (${t('effectLeft', { n: e.rounds })})`).join(', ')}
        >
          {c.name}
          {c.effects.length > 0 && <span className="fx"> ✦{c.effects.length}</span>}
        </li>
      ))}
      {(isGm || ownTurn) && (
        <li className="next">
          <button
            type="button"
            className={ownTurn && !isGm ? 'small attention' : 'small'}
            onClick={() => send({ type: 'combat.next' })}
          >
            {isGm ? t('combatNext') : t('combatPass')} ▶
          </button>
        </li>
      )}
    </ol>
  );
}
