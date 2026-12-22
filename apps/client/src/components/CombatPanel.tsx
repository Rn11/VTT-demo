import { useState, type FormEvent } from 'react';
import { BUFFS, SUMMONS, isOnTurn, turnUnits, type Combatant, type Token } from '@vtt/shared';
import { CONDITION_ICONS } from './map/conditions';
import { send } from '../lib/socket';
import { setSpeaker, useSpeaker } from '../lib/speaker';
import { actorId } from '../lib/rights';
import { shownSceneId, useGame, type GameState } from '../lib/store';
import { t, type TextKey } from '../i18n';
import { Section } from './ui';
import { Icon } from './Icon';
import { TurnRolls } from './TurnRolls';
import { MoveBudget } from './MoveBudget';
import { StandardActions, StandardBadges } from './StandardActions';
import { ActionPips } from './ActionPips';
import { CombatSettings } from './CombatSettings';
import {
  GroupFocus,
  GroupTools,
  SurpriseBadge,
  SurpriseToggle,
  UngroupButton,
  unitName,
} from './CombatGroup';
import { TurnTimer } from './TurnTimer';
import { EncountersPanel } from './EncountersPanel';
import { RewardDialog } from './RewardDialog';
import { rewardDraft, type RewardDraft } from '../lib/rewards';

/** Gehört der Eintrag (über Charakter oder Figur) dem eigenen Spieler (und darf er handeln)? */
export function isOwn(s: GameState, c: Combatant): boolean {
  const me = actorId(s.me);
  if (!me) return false;
  const ch = c.characterId ? s.characters[c.characterId] : undefined;
  const tok = c.tokenId ? s.tokens[c.tokenId] : undefined;
  return ch?.ownerPlayerId === me || tok?.ownerPlayerId === me;
}

const MAX_EFFECT_ROUNDS = 100;

function EffectForm({ id, onDone }: { id: string; onDone: () => void }) {
  const [name, setName] = useState('');
  const [rounds, setRounds] = useState(1);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    send({ type: 'combat.effect.add', id, name: name.trim(), rounds });
    onDone();
  };
  return (
    <form className="effect-form" onSubmit={submit}>
      <div className="effect-fields">
        <label className="field grow">
          <span>{t('effectName')}</span>
          <input
            value={name}
            maxLength={40}
            autoFocus
            placeholder={t('effectNamePlaceholder')}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label className="field">
          <span>{t('effectDuration')}</span>
          <span className="with-unit">
            <input
              type="number"
              min={1}
              max={MAX_EFFECT_ROUNDS}
              value={rounds}
              className="num"
              onChange={(e) =>
                setRounds(Math.max(1, Math.min(MAX_EFFECT_ROUNDS, Number(e.target.value) || 1)))
              }
            />
            {t('effectRounds')}
          </span>
        </label>
      </div>
      <p className="hint">{t('effectHelp')}</p>
      <div className="row">
        <button type="submit" className="small" disabled={!name.trim()}>
          {t('combatAdd')}
        </button>
        <button type="button" className="small secondary" onClick={onDone}>
          {t('cancel')}
        </button>
      </div>
    </form>
  );
}

/** Initiative als runde Plakette; die Spielleitung kann sie direkt ändern. */
function InitiativeBadge({
  c,
  editable,
  name = c.name,
}: {
  c: Combatant;
  editable: boolean;
  name?: string;
}) {
  const [init, setInit] = useState<string | null>(null);
  const save = () => {
    if (init === null) return;
    const n = init.trim() === '' ? null : Math.trunc(Number(init));
    if (n === null || Number.isFinite(n)) send({ type: 'combat.update', id: c.id, initiative: n });
    setInit(null);
  };
  if (!editable) return <span className="init-badge">{c.initiative ?? '–'}</span>;
  return (
    <input
      className="init-badge"
      type="number"
      title={t('combatInitiative')}
      aria-label={`${t('combatInitiative')}: ${name}`}
      placeholder="–"
      value={init ?? c.initiative ?? ''}
      onChange={(e) => setInit(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => e.key === 'Enter' && save()}
    />
  );
}

/** Spielleitung: Würfe und Nachrichten im Protokoll laufen ab jetzt unter dieser Figur. */
function ActAsButton({ c }: { c: Combatant }) {
  const adventureId = useGame((s) => s.adventure?.id);
  const speaker = useSpeaker();
  const npc = useGame((s) => {
    const tok = c.tokenId ? s.tokens[c.tokenId] : undefined;
    return tok && tok.ownerPlayerId === null ? tok.id : null;
  });
  const speakerId = c.characterId ?? npc;
  if (!adventureId || !speakerId) return null;
  const active = speaker === speakerId;
  return (
    <button
      type="button"
      className={`icon${active ? ' active' : ''}`}
      title={t('combatActAs', { name: c.name })}
      aria-label={t('combatActAs', { name: c.name })}
      aria-pressed={active}
      onClick={() => setSpeaker(adventureId, active ? null : speakerId)}
    >
      <Icon name="speak" />
    </button>
  );
}

type RowProps = { c: Combatant; current: boolean; grouped?: boolean };

function CombatantRow({ c, current, grouped = false }: RowProps) {
  const isGm = useGame((s) => s.me?.role === 'gm');
  const own = useGame((s) => isOwn(s, c));
  const [addingEffect, setAddingEffect] = useState(false);
  return (
    <li className={`combatant${current ? ' current' : ''}${c.hidden ? ' hidden' : ''}`}>
      <div className="combatant-main">
        {!grouped && <InitiativeBadge c={c} editable={isGm} />}
        <div className="combatant-name">
          <strong>{c.name}</strong>
          {current && <span className="turn-tag">{t('combatOnTurn')}</span>}
          <SurpriseBadge c={c} />
          <ActionPips c={c} />
          <StandardBadges c={c} />
          {current && <MoveBudget c={c} />}
          {current && <StandardActions c={c} />}
        </div>
        <div className="combatant-tools">
          {!grouped && (isGm || (own && c.initiative === null)) && (
            <button
              type="button"
              className="icon"
              title={t('combatRoll')}
              aria-label={`${t('combatRoll')}: ${c.name}`}
              onClick={() => send({ type: 'combat.roll', ids: [c.id] })}
            >
              <Icon name="dice" />
            </button>
          )}
          {isGm && (
            <>
              <ActAsButton c={c} />
              <SurpriseToggle list={[c]} name={c.name} />
              {grouped && <UngroupButton c={c} />}
              <button
                type="button"
                className="icon"
                title={c.hidden ? t('combatShow') : t('combatHide')}
                aria-label={`${c.hidden ? t('combatShow') : t('combatHide')}: ${c.name}`}
                onClick={() => send({ type: 'combat.update', id: c.id, hidden: !c.hidden })}
              >
                {c.hidden ? <Icon name="eyeOff" /> : <Icon name="eye" />}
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
      </div>
      {(c.effects.length > 0 || (isGm && !addingEffect)) && (
        <ul className="effects">
          {c.effects.map((e) => (
            <li
              key={e.id}
              className="effect-chip"
              title={e.save ? t('effectSaveHint', { dc: e.save.dc }) : t('effectHelp')}
              data-testid="effect-chip"
            >
              {e.condition ? CONDITION_ICONS[e.condition] : <Icon name="sparkle" />} {e.name}
              {e.condition && ` (${t(`cond_${e.condition}` as TextKey)})`}
              {e.save && ` 🛡${e.save.dc}`}{' '}
              <span className="left">{t('effectLeft', { n: e.rounds })}</span>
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
          {isGm && !addingEffect && (
            <li>
              <button
                type="button"
                className="link add-effect"
                onClick={() => setAddingEffect(true)}
              >
                {t('effectAdd')}
              </button>
            </li>
          )}
        </ul>
      )}
      {isGm && addingEffect && <EffectForm id={c.id} onDone={() => setAddingEffect(false)} />}
    </li>
  );
}

/** Gruppe gleichartiger NSC: Kopf mit gemeinsamer Initiative, darunter die Mitglieder. */
function GroupRow({ unit }: { unit: readonly Combatant[] }) {
  const isGm = useGame((s) => s.me?.role === 'gm');
  const combat = useGame((s) => s.combat);
  const onTurn = combat.active && isOnTurn(combat, unit[0]!);
  const name = unitName(unit);
  return (
    <li className={`combatant group${onTurn ? ' current' : ''}`} data-testid="combat-group">
      <div className="combatant-main">
        <InitiativeBadge c={unit[0]!} editable={isGm} name={name} />
        <div className="combatant-name">
          <strong>{name}</strong>
          {onTurn && <span className="turn-tag">{t('combatOnTurn')}</span>}
        </div>
        {isGm && <GroupTools unit={unit} />}
      </div>
      <ol className="combatants">
        {unit.map((c) => (
          <CombatantRow
            key={c.id}
            c={c}
            grouped
            current={combat.active && c.id === combat.currentId}
          />
        ))}
      </ol>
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

/** Figuren der Szene, die noch nicht im Kampf sind; mit Auswahl nur die ausgewählten. */
function newCombatTokens(s: GameState): Token[] {
  const sceneId = shownSceneId(s);
  const inCombat = new Set(s.combat.combatants.map((c) => c.tokenId));
  const selected = new Set(s.selectedTokenIds);
  return Object.values(s.tokens).filter(
    (tok) =>
      tok.sceneId === sceneId && !inCombat.has(tok.id) && (!selected.size || selected.has(tok.id)),
  );
}

function addSceneTokens(s: GameState): void {
  const chars = Object.values(s.characters);
  const entries = newCombatTokens(s)
    .map((tok) => ({
      name: (tok.name || '?').slice(0, 60),
      tokenId: tok.id,
      characterId:
        tok.characterId ??
        chars.find((c) => c.name === tok.name && c.ownerPlayerId === tok.ownerPlayerId)?.id ??
        null,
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
  // Mit Auswahl auf der Karte: nur die ausgewählten Figuren hinzufügen.
  const selectedNew = useGame((s) =>
    s.selectedTokenIds.length ? newCombatTokens(s).length : null,
  );
  const missing = combat.combatants.filter((c) => c.initiative === null).map((c) => c.id);
  const [reward, setReward] = useState<RewardDraft | null>(null);

  const actions = isGm ? (
    combat.active ? (
      <button
        type="button"
        className="secondary"
        onClick={() => {
          if (!window.confirm(t('combatEndConfirm'))) return;
          // Vorschlag vor dem Ende festhalten: danach ist die Liste leer.
          const draft = rewardDraft(useGame.getState());
          send({ type: 'combat.end' });
          if (draft.participants.length > 0 || draft.xp > 0) setReward(draft);
        }}
      >
        {t('combatEnd')}
      </button>
    ) : (
      <button
        type="button"
        disabled={combat.combatants.length === 0}
        onClick={() => send({ type: 'combat.start' })}
      >
        <Icon name="swords" /> {t('combatStart')}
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
            <TurnTimer />
            {!isGm && ownTurn && <span className="badge">{t('combatYourTurn')}</span>}
          </div>
        )}
        <GroupFocus />
        <TurnRolls />
        {isGm && (
          <div className="row">
            <button
              type="button"
              className="secondary"
              disabled={selectedNew === 0}
              onClick={() => addSceneTokens(useGame.getState())}
            >
              {selectedNew === null
                ? t('combatAddScene')
                : t('combatAddSelected', { n: selectedNew })}
            </button>
            {missing.length > 0 && (
              <button
                type="button"
                className="secondary"
                onClick={() => send({ type: 'combat.roll', ids: missing })}
              >
                <Icon name="dice" /> {t('combatRollAll')}
              </button>
            )}
          </div>
        )}
        {isGm && <AddForm />}
        {isGm && <CombatSettings />}
        {isGm && (
          <div className="row">
            <button
              type="button"
              className="secondary small"
              onClick={() => setReward(rewardDraft(useGame.getState()))}
            >
              <Icon name="chest" /> {t('rewardOpen')}
            </button>
          </div>
        )}
        {reward && <RewardDialog draft={reward} onClose={() => setReward(null)} />}
        {isGm && <p className="hint">{t('combatHelpGm')}</p>}
        {combat.combatants.length === 0 && (
          <p className="empty">{isGm ? t('combatEmpty') : t('combatIdle')}</p>
        )}
        <ol className="combatants">
          {turnUnits(combat.combatants).map((unit) => {
            const c = unit[0]!;
            if (unit.length > 1) return <GroupRow key={c.group} unit={unit} />;
            const current = combat.active && c.id === combat.currentId;
            return <CombatantRow key={c.id} c={c} current={current} />;
          })}
        </ol>
      </Section>
      {isGm && <EncountersPanel />}
    </div>
  );
}

/** Dauerwirkungen an der Figur des Teilnehmers mit verbleibenden Runden (Segnen ✨7). */
function BuffChips({ c }: { c: Combatant }) {
  const buffs = useGame((s) => (c.tokenId ? s.tokens[c.tokenId]?.buffs : undefined));
  const summon = useGame((s) => (c.tokenId ? s.tokens[c.tokenId]?.summon : undefined));
  if (!buffs?.length && !summon) return null;
  return (
    <>
      {summon && (
        <span className="fx buff" title={t(`summonEffect_${summon.key}` as TextKey)}>
          {' '}
          {SUMMONS[summon.key].icon}
          {summon.rounds ?? ''}
        </span>
      )}
      {(buffs ?? []).map((b, i) => (
        <span
          key={`${b.key}-${i}`}
          className="fx buff"
          title={`${t(`buffName_${b.key}` as TextKey)}: ${t(`buffEffect_${b.key}` as TextKey)} (${t('effectLeft', { n: b.rounds })})`}
        >
          {' '}
          {BUFFS[b.key].icon}
          {b.rounds}
        </span>
      ))}
    </>
  );
}

/** Marken eines Teilnehmers in der Leiste: Überraschung, Aktionen, Wirkungen, Effekte. */
function BarMarks({ c }: { c: Combatant }) {
  return (
    <>
      <SurpriseBadge c={c} />
      <StandardBadges c={c} />
      <BuffChips c={c} />
      {c.effects.length > 0 && (
        <span className="fx">
          {' '}
          <Icon name="sparkle" />
          {c.effects.length}
        </span>
      )}
    </>
  );
}

/** Eintrag der Leiste: ein Teilnehmer oder eine Gruppe („Goblin ×3“). */
function BarUnit({ unit }: { unit: readonly Combatant[] }) {
  const currentId = useGame((s) => s.combat.currentId);
  const current = unit.find((c) => c.id === currentId);
  const effects = unit.flatMap((c) =>
    c.effects.map((e) => {
      const text = `${e.name} (${t('effectLeft', { n: e.rounds })})`;
      return unit.length > 1 ? `${c.name}: ${text}` : text;
    }),
  );
  const hidden = unit.every((c) => c.hidden);
  return (
    <li
      className={`${current ? 'current' : ''}${hidden ? ' hidden' : ''}`}
      title={effects.join(', ')}
    >
      {unitName(unit)}
      {current && (
        <>
          {' '}
          <ActionPips c={current} />
          <MoveBudget c={current} />
          <StandardActions c={current} />
        </>
      )}
      {unit.map((c) => (
        <BarMarks key={c.id} c={c} />
      ))}
    </li>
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
      <li className="round">
        {t('combatRound', { n: combat.round })} <TurnTimer />
      </li>
      {combat.currentId === null && <li className="current">{t('combatHiddenTurn')}</li>}
      {turnUnits(combat.combatants).map((unit) => (
        <BarUnit key={unit[0]!.group ?? unit[0]!.id} unit={unit} />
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
