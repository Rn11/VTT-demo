import { hasRoomForRollForm } from '../lib/combatView';
import { useAllowed, useSpectator } from '../lib/rights';
import { useMemo, useRef, useState, type FormEvent } from 'react';
import {
  WHISPER_GM,
  characterQuickRolls,
  type Advantage,
  type Message,
  type RolledTerm,
  type ItemUse,
  type ActionCost,
  INITIATIVE_LABEL,
  percentSystem,
} from '@vtt/shared';
import {
  countsSuccesses,
  isPlainDice,
  naturalD20,
  targetOutcome,
  type RolledDiceTerm,
} from '@vtt/shared/dice';
import { api, asViewer } from '../lib/api';
import { downloadText, logToMarkdown, safeFileName } from '../lib/logExport';
import { sendRoll } from '../lib/rollMode';
import { assetUrl } from '../lib/api';
import { send } from '../lib/socket';
import { sendChatInput } from '../lib/chatSend';
import { languageNote, speakableLanguages, withLanguage } from '../lib/languages';
import { macroDragProps } from '../lib/macroDrag';
import { commandMacro } from '../lib/macros';
import { setSpeaker, speakerOptions, useSpeaker } from '../lib/speaker';
import { shownSceneId, useGame } from '../lib/store';
import { editionOf } from '../lib/edition';
import { describeDice, diceExpr, messageText, spokenName, t, type TextKey } from '../i18n';
import { DieIcon, RolledDie } from './DieIcon';
import { DiceHelp } from './DiceHelp';
import { Dice3DToggle } from './Dice3D';
import { rollDrama } from '../lib/rollDrama';
import { GmDiceToggle } from './HandDice';
import { Icon } from './Icon';
import { PopoutButton } from './PopoutButton';
import { HpButtons, hpTargets } from './HpQuick';
import { useShallow } from 'zustand/react/shallow';
import { AttackLog } from './AttackLog';
import { HealLog } from './HealLog';
import { DuelLevel, DuelOpen } from './DuelLog';
import { AidButtons } from './AidButtons';
import { ClassFeatures } from './ClassFeatures';
import { DeathSaveButton } from './DeathSaveButton';
import { StabilizeButtons } from './DeathClock';
import { logEntryId } from '../lib/alerts';
import { SaveLog } from './SaveLog';
import { HpLog } from './HpLog';
import { LuckReroll, LuckTag } from './LuckReroll';
import { MbActions } from './MbLog';
import { PercentActions, PercentTag, SUCCESS_LEVEL } from './PercentRoll';
import { MobItem } from './MobLog';
import { logRows } from '../lib/mob';
import { StatsDialog } from './StatsDialog';
import { CheckLog } from './CheckLog';
import { CheckRequest } from './CheckRequest';
import { OpportunityButton } from './OpportunityButton';
import { CounteredNote, ReactionOffers } from './ReactionOffers';
import { ChatInput, ChatText } from './ChatText';
import { NpcSwitch } from './NpcSwitch';
import { useStickToEnd } from '../lib/stickToEnd';
import { QuickRollButtons, type QuickAttack } from './QuickRollButtons';

const QUICK = [4, 6, 8, 10, 12, 20, 100];

const ADVANTAGE: { mode: Advantage; key: TextKey }[] = [
  { mode: 'normal', key: 'advNormal' },
  { mode: 'advantage', key: 'advAdvantage' },
  { mode: 'disadvantage', key: 'advDisadvantage' },
];

/** Denselben Wurf noch einmal: gleicher Ausdruck, gleiche Bezeichnung, gleiche Sichtbarkeit. */
function reroll(m: Message): void {
  const s = useGame.getState();
  const me = s.me;
  const char = speakerOptions(s.characters, s.tokens, shownSceneId(s), me?.role, me?.playerId).find(
    (c) => c.name === m.characterName,
  );
  send({
    type: 'dice.roll',
    expression: m.roll!.expression,
    label: m.text || undefined,
    hidden: m.hidden,
    as: char?.id ?? null,
    ...(m.target !== null ? { target: m.target } : {}),
  });
}

/** Ein Teil der Rechnung: Würfel mit Augen oder eine feste Zahl. */
function Term({ term, first }: { term: RolledTerm; first: boolean }) {
  const sign = term.sign === -1 ? '−' : first ? '' : '+';
  if (term.type === 'number') {
    return (
      <span className="term">
        {sign && <span className="op">{sign}</span>}
        <span className="num">{term.value}</span>
      </span>
    );
  }
  return (
    <span className="term" title={describeDice(term)}>
      {sign && <span className="op">{sign}</span>}
      {term.rolls.map((d, i) => (
        <RolledDie key={i} sides={term.sides} die={d} />
      ))}
      {term.factor !== undefined && <span className="op">× {term.factor}</span>}
    </span>
  );
}

function RollBody({ m }: { m: Message }) {
  const r = m.roll!;
  const dice = r.terms.filter((x): x is RolledDiceTerm => x.type === 'dice');
  const ruleNote = dice.filter((d) => !isPlainDice(d)).map(describeDice);
  const nat = naturalD20(r);
  const duel = m.attack?.duel;
  // Prozentangriff: Den Grad bestimmt das System (Delta Green zählt anders als Cthulhu).
  const outcome = !duel && m.target !== null ? targetOutcome(r, m.target) : null;
  const successes = countsSuccesses(r);
  // Ein einzelner Würfel ohne Rechnung: Symbol statt Aufzählung.
  const simple =
    r.terms.length === 1 &&
    dice[0]?.rolls.length === 1 &&
    dice[0].factor === undefined &&
    !successes;
  // Fester Wert ohne Würfel (Zauber „Heilung“): nur die Zahl.
  const fixed = r.terms.length === 1 && !dice.length;
  const drama = rollDrama(m);

  return (
    <div className={drama ? `roll roll-${drama}` : 'roll'}>
      <div className="roll-what">
        {t('rolls')} <strong>{(m.i18n ? messageText(m) : m.text) || diceExpr(r.expression)}</strong>
        {(m.text || m.i18n) && !fixed && <span className="expr"> · {diceExpr(r.expression)}</span>}
      </div>
      {ruleNote.length > 0 && <div className="roll-note">{ruleNote.join(' · ')}</div>}
      <div className="roll-line">
        {!simple && !fixed && (
          <span className="roll-terms">
            {r.terms.map((term, i) => (
              <Term key={i} term={term} first={i === 0} />
            ))}
            <span className="op">=</span>
          </span>
        )}
        {simple && <DieIcon sides={dice[0]!.sides} size={22} />}
        <span className="roll-total" data-testid="roll-total" title={t('total')}>
          {r.total}
        </span>
        {successes && <span className="muted">{t('rollSuccesses')}</span>}
        <LuckTag roll={r} />
        <PercentTag roll={r} />
      </div>
      {duel && (
        <div className="roll-outcome">
          {m.target !== null && <span className="muted">{t('against', { target: m.target })}</span>}{' '}
          <DuelLevel duel={duel} />
        </div>
      )}
      {(outcome || nat) && (
        <div className="roll-outcome">
          {outcome && (
            <>
              <span className="muted">{t('against', { target: m.target! })}</span>{' '}
              <span className={`outcome ${SUCCESS_LEVEL[outcome].cls}`} data-testid="roll-outcome">
                {t(SUCCESS_LEVEL[outcome].key)}
              </span>
            </>
          )}
          {nat === 20 && <span className="outcome success">{t('nat20')}</span>}
          {nat === 1 && <span className="outcome failure">{t('nat1')}</span>}
        </div>
      )}
    </div>
  );
}

/** Wurfsumme als Schaden/Heilung auf die ausgewählten Figuren (Spieler: nur eigene). */
function RollHp({ total }: { total: number }) {
  const ids = useGame(useShallow(hpTargets));
  if (!ids.length || total <= 0) return null;
  return (
    <div className="msg-hp" data-testid="roll-hp">
      <HpButtons ids={ids} amount={total} compact />
    </div>
  );
}

/** W20- und Prozentproben sind nie Schaden, ebenso feste Initiative (Cthulhu): keine LP-Knöpfe. */
const isCheckRoll = ({ text, roll }: Message): boolean =>
  text === INITIATIVE_LABEL ||
  roll!.terms.some((x) => x.type === 'dice' && (x.sides === 20 || x.sides === 100));

/** Übernommenes Tabellenergebnis: Ereigniskarte ohne Werfenden und ohne Würfel. */
function EventItem({ m }: { m: Message }) {
  const table = String(m.i18n?.params.table ?? '');
  const result = String(m.i18n?.params.result ?? m.text);
  return (
    <li className={`msg msg-event${m.hidden ? ' msg-hidden' : ''}`} data-testid="log-event">
      {table && <div className="event-title">{table}</div>}
      <div className="msg-text">{result}</div>
      {m.image && (
        <a href={assetUrl(m.image)} target="_blank" rel="noreferrer">
          <img className="event-image" src={assetUrl(m.image)} alt={result} />
        </a>
      )}
      {m.hidden && (
        <div className="hidden-note">
          <Icon name="lock" /> {t('hiddenEventInfo')}
        </div>
      )}
    </li>
  );
}

function MessageItem({ m, color }: { m: Message; color: string | undefined }) {
  const time = new Date(m.createdAt).toLocaleTimeString(t('timeLocale'), {
    hour: '2-digit',
    minute: '2-digit',
  });
  const author = m.authorId === 'gm' ? t('asGm') : m.authorName;
  const mine = useGame((s) =>
    s.me?.role === 'gm' ? m.authorId === 'gm' : m.authorId === s.me?.playerId,
  );
  const mayRoll = useAllowed('dice');
  return (
    <li
      id={logEntryId(m.id)}
      className={`msg msg-${m.kind}${m.hidden ? ' msg-hidden' : ''}${m.whisperTo ? ' msg-whisper' : ''}`}
      data-testid="log-entry"
    >
      <div className="msg-head">
        <span className="speaker" data-testid="log-speaker">
          {m.characterName ? (
            <>
              <strong className="char-name">{m.characterName}</strong>{' '}
              <span className="player-name" style={{ color }}>
                ({author})
              </span>
            </>
          ) : (
            <strong style={{ color }}>{author}</strong>
          )}
        </span>
        <time>{time}</time>
        {mine &&
          mayRoll &&
          m.kind === 'roll' &&
          m.roll &&
          !m.attack?.duel &&
          !m.attack?.mb &&
          !m.heal?.pool && (
            <button
              type="button"
              className="icon reroll"
              title={t('reroll')}
              aria-label={t('reroll')}
              onClick={() => reroll(m)}
            >
              ↻
            </button>
          )}
      </div>
      {m.kind === 'roll' && m.roll ? (
        <>
          <RollBody m={m} />
          {m.attack ? (
            <AttackLog messageId={m.id} attack={m.attack} />
          ) : m.heal ? (
            <HealLog m={m} />
          ) : m.save || countsSuccesses(m.roll) || isCheckRoll(m) ? null : (
            <RollHp total={m.roll.total} />
          )}
        </>
      ) : m.attack?.duel || m.attack?.mb ? (
        <DuelOpen m={m} />
      ) : m.check ? (
        <CheckLog messageId={m.id} check={m.check} label={m.text} />
      ) : m.hp ? (
        <HpLog messageId={m.id} hp={m.hp} />
      ) : (
        <div className={`msg-text${m.language?.unknown ? ' msg-foreign' : ''}`}>
          {m.kind === 'chat' && !m.i18n && !m.language?.unknown ? (
            <ChatText text={m.text} />
          ) : (
            messageText(m)
          )}
          {m.i18n?.key === 'logOpportunity' && (
            <>
              {' '}
              <OpportunityButton m={m} />
            </>
          )}
        </div>
      )}
      <CounteredNote m={m} />
      {m.save && !m.reactions?.countered?.ok && (
        <SaveLog messageId={m.id} save={m.save} damage={m.roll?.total ?? null} />
      )}
      {!m.reactions?.countered?.ok && <LuckReroll m={m} />}
      {m.attack?.mb && <MbActions m={m} />}
      <PercentActions m={m} />
      <ReactionOffers m={m} />
      {m.language && !m.language.unknown && <LanguageNote m={m} />}
      {m.whisperTo && <WhisperNote to={m.whisperTo} />}
      {m.hidden && (
        <div className="hidden-note">
          <Icon name="lock" /> {t('hiddenRollInfo')}
        </div>
      )}
    </li>
  );
}

function SpeakerSelect() {
  const adventureId = useGame((s) => s.adventure?.id);
  const characters = useGame((s) => s.characters);
  const tokens = useGame((s) => s.tokens);
  const sceneId = useGame(shownSceneId);
  const me = useGame((s) => s.me);
  const current = useSpeaker();
  const options = speakerOptions(characters, tokens, sceneId, me?.role, me?.playerId);
  const chars = options.filter((o) => o.kind === 'character');
  const figures = options.filter((o) => o.kind === 'token');
  if (!adventureId || !me) return null;
  return (
    <label className="inline speaker-select">
      {t('speakingAs')}
      <select
        aria-label={t('speakingAs')}
        value={current ?? ''}
        onChange={(e) => setSpeaker(adventureId, e.target.value || null)}
      >
        <option value="">{me.role === 'gm' ? t('asGm') : t('asMyself', { name: me.name })}</option>
        {chars.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
        {figures.length > 0 && (
          <optgroup label={t('speakerFigures')}>
            {figures.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </optgroup>
        )}
      </select>
    </label>
  );
}

/** Empfänger fürs Flüstern: alle, Spielleitung oder ein Spieler (nicht man selbst). */
function WhisperSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const players = useGame((s) => s.players);
  const me = useGame((s) => s.me);
  const others = Object.values(players).filter((p) => me?.role === 'gm' || p.id !== me?.playerId);
  return (
    <select
      className="whisper-select"
      aria-label={t('whisperTo')}
      title={t('whisperHint')}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">{t('whisperAll')}</option>
      {me?.role !== 'gm' && <option value={WHISPER_GM}>{t('whisperGm')}</option>}
      {others.map((p) => (
        <option key={p.id} value={p.id}>
          {t('whisperToName', { name: p.name })}
        </option>
      ))}
    </select>
  );
}

/** Sprache fürs Sprechen; erscheint nur, wenn der Sprecher laut Bogen eine kann. */
function LanguageSelect({
  value,
  choices,
  onChange,
}: {
  value: string;
  choices: string[];
  onChange: (v: string) => void;
}) {
  if (!choices.length) return null;
  return (
    <select
      className="whisper-select"
      aria-label={t('languageSpoken')}
      title={t('languageHint')}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">{t('languageNone')}</option>
      {choices.map((l) => (
        <option key={l} value={l}>
          {spokenName(l)}
        </option>
      ))}
    </select>
  );
}

function LanguageNote({ m }: { m: Message }) {
  const players = useGame((s) => s.players);
  return (
    <div className="hidden-note" data-testid="language-note">
      🗣 {languageNote(m, players)}
    </div>
  );
}

function WhisperNote({ to }: { to: string[] }) {
  const players = useGame((s) => s.players);
  const names = to.map((id) => (id === WHISPER_GM ? t('asGm') : (players[id]?.name ?? '?')));
  return (
    <div className="hidden-note">
      <Icon name="whisper" /> {t('whisperedTo', { names: names.join(', ') })}
    </div>
  );
}

/** Würfelstatistik öffnen; Protokoll vom Server holen und als Markdown speichern. */
function LogTools({ windowed }: { windowed: boolean }) {
  const adventure = useGame((s) => s.adventure);
  const players = useGame((s) => s.players);
  const [busy, setBusy] = useState(false);
  const [stats, setStats] = useState(false);
  if (!adventure) return null;
  const save = async () => {
    setBusy(true);
    try {
      const { messages, truncated } = await api.get<{ messages: Message[]; truncated?: boolean }>(
        asViewer(`/api/adventures/${adventure.id}/log`),
      );
      downloadText(
        `${safeFileName(adventure.name)}.md`,
        logToMarkdown(adventure.name, messages, players, new Date(), truncated === true),
      );
    } catch (e) {
      useGame.getState().pushError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="log-tools">
      <button type="button" className="secondary small" onClick={() => setStats(true)}>
        📊 {t('statsOpen')}
      </button>
      {stats && <StatsDialog adventureId={adventure.id} onClose={() => setStats(false)} />}
      <button
        type="button"
        className="secondary small"
        title={t('logDownloadHint')}
        disabled={busy}
        onClick={() => void save()}
      >
        ⬇ {t('logDownload')}
      </button>
      {!windowed && <PopoutButton target={{ kind: 'log' }} />}
    </div>
  );
}

const chatPlaceholder = (whisper: string, language: string): string => {
  if (language) return t('languagePlaceholder', { language: spokenName(language) });
  return whisper ? t('whisperPlaceholder') : t('chatPlaceholder');
};

/** `windowed`: steht schon in einem eigenen Fenster. */
export function LogPanel({ windowed = false }: { windowed?: boolean }) {
  const messages = useGame((s) => s.messages);
  const players = useGame((s) => s.players);
  const speaker = useSpeaker();
  const [expr, setExpr] = useState('');
  const [label, setLabel] = useState('');
  const [hidden, setHidden] = useState(false);
  const isGm = useGame((s) => s.me?.role === 'gm');
  const [asking, setAsking] = useState(false);
  const advantage = useGame((s) => s.rollMode);
  const setAdvantage = useGame((s) => s.setRollMode);
  // Schnellwürfe samt Waffenangriffen aus dem Inventar.
  const sheet = useGame((s) => (speaker ? s.characters[speaker] : undefined));
  // Prozentsysteme kennen Bonus- und Strafwürfel am Wurf selbst, keinen Vorteil auf den W20.
  const percent = sheet !== undefined && percentSystem(sheet.templateId) !== null;
  const edition = useGame(editionOf);
  const quickRolls = sheet ? characterQuickRolls(sheet, edition) : undefined;
  const [chat, setChat] = useState('');
  const [whisper, setWhisper] = useState('');
  const [big, setBig] = useState(false);
  const [chosenLanguage, setLanguage] = useState('');
  const languages = useGame(useShallow((s) => speakableLanguages(s, speaker)));
  // Anderer Sprecher oder geänderter Bogen: Was er nicht kann, gilt nicht weiter.
  const language = languages.includes(chosenLanguage) ? chosenLanguage : '';
  const list = useRef<HTMLOListElement>(null);
  const spectator = useSpectator();
  const mayRoll = useAllowed('dice');
  const [more, setMore] = useState(hasRoomForRollForm);
  // Was den nächsten Wurf verändert, bleibt sichtbar.
  const mustShowMore = hidden || label !== '' || expr !== '';
  const showMore = more || mustShowMore;

  const last = messages.at(-1);
  const author = useGame((s) => (s.me?.role === 'gm' ? 'gm' : s.me?.playerId));
  const rows = useMemo(() => logRows(messages), [messages]);
  // Nach Zeilen, nicht Nachrichten: Schaden einer Gruppe steht oben in ihrer Zeile, nicht am Ende.
  const lines = useMemo(() => rows.map((r) => ({ id: r.kind === 'mob' ? r.id : r.m.id })), [rows]);
  useStickToEnd(list, lines, last?.authorId === author);

  const roll = (
    expression: string,
    fixedLabel?: string,
    attack?: QuickAttack,
    use?: ItemUse,
    concentration?: boolean,
    cost?: ActionCost,
  ) => {
    if (!expression.trim()) return;
    const sent = sendRoll({
      type: 'dice.roll',
      expression,
      label: fixedLabel ?? (label.trim() || undefined),
      hidden,
      as: speaker,
      attack,
      use,
      concentration,
      cost,
    });
    if (!sent) return;
    setLabel('');
  };

  const onRoll = (e: FormEvent) => {
    e.preventDefault();
    roll(expr);
  };

  const onChat = (e: FormEvent) => {
    e.preventDefault();
    if (!chat.trim()) return;
    // Ohne Verbindung bleibt der Text stehen, damit nichts verloren geht.
    if (sendChatInput(chat, speaker, whisper, false, language, big)) setChat('');
  };

  const entry = (m: Message) =>
    m.kind === 'event' ? (
      <EventItem key={m.id} m={m} />
    ) : (
      <MessageItem
        key={m.id}
        m={m}
        color={m.authorId === 'gm' ? 'var(--gm-ink)' : players[m.authorId]?.color}
      />
    );

  return (
    <div className="log-panel">
      <LogTools windowed={windowed} />
      {/* Scrollbereich per Tastatur erreichbar (WCAG scrollable-region-focusable). */}
      <ol className="log" ref={list} tabIndex={0} aria-label={t('tabLog')}>
        {messages.length === 0 && <li className="empty">{t('emptyLog')}</li>}
        {rows.map((row) =>
          row.kind === 'mob' ? <MobItem key={row.id} row={row} render={entry} /> : entry(row.m),
        )}
      </ol>
      {!spectator && (
        <div className="dice-box">
          {isGm &&
            (asking ? (
              <CheckRequest onDone={() => setAsking(false)} />
            ) : (
              <button
                type="button"
                className="small secondary check-open"
                data-testid="check-open"
                onClick={() => setAsking(true)}
              >
                🎯 {t('checkRequest')}
              </button>
            ))}
          <div className="row speaker-row">
            <SpeakerSelect />
            <LanguageSelect value={language} choices={languages} onChange={setLanguage} />
          </div>
          {isGm && <NpcSwitch speaker={speaker} big={big && speaker !== null} onBig={setBig} />}
          {sheet && <DeathSaveButton sheet={sheet} />}
          {sheet && <StabilizeButtons sheet={sheet} />}
          {sheet && <AidButtons sheet={sheet} />}
          {mayRoll ? (
            <>
              {sheet && <ClassFeatures c={sheet} />}
              {quickRolls && quickRolls.length > 0 && (
                <div className="quick-rolls" data-testid="quick-rolls">
                  <QuickRollButtons
                    rolls={quickRolls}
                    speaker={speaker}
                    hidden={hidden}
                    values={sheet?.values}
                    onRoll={roll}
                  />
                </div>
              )}
              <div className="advantage" role="group" title={t('advHint')}>
                {(!percent || advantage !== 'normal') &&
                  ADVANTAGE.map((a) => (
                    <button
                      key={a.mode}
                      type="button"
                      className={`small ${advantage === a.mode ? '' : 'secondary'}`}
                      aria-pressed={advantage === a.mode}
                      onClick={() => setAdvantage(a.mode)}
                    >
                      {t(a.key)}
                    </button>
                  ))}
                <button
                  type="button"
                  className="small secondary roll-more"
                  aria-expanded={showMore}
                  disabled={mustShowMore}
                  title={t('rollMoreHint')}
                  onClick={() => setMore(!showMore)}
                >
                  {t('rollMore')} {showMore ? '▴' : '▾'}
                </button>
              </div>
              <div className="quick-dice">
                {QUICK.map((s) => (
                  <button
                    key={s}
                    type="button"
                    className="die-btn"
                    onClick={() => roll(`d${s}`)}
                    title={`${t('diceLetter')}${s}`}
                    aria-label={`${t('diceLetter')}${s}`}
                  >
                    <DieIcon sides={s} size={20} />
                    <span>
                      {t('diceLetter')}
                      {s}
                    </span>
                  </button>
                ))}
              </div>
              {showMore && (
                <>
                  <form className="row" onSubmit={onRoll}>
                    <input
                      aria-label={t('roll')}
                      placeholder={t('rollPlaceholder')}
                      value={expr}
                      onChange={(e) => setExpr(e.target.value)}
                    />
                    <button type="submit">{t('roll')}</button>
                  </form>
                  <DiceHelp onPick={setExpr} />
                  <div className="row">
                    <input
                      aria-label={t('rollLabel')}
                      placeholder={t('rollLabel')}
                      value={label}
                      onChange={(e) => setLabel(e.target.value)}
                    />
                    <label className="check" title={t('hiddenRollHint')}>
                      <input
                        type="checkbox"
                        checked={hidden}
                        onChange={(e) => setHidden(e.target.checked)}
                      />{' '}
                      {t('hiddenRoll')}
                    </label>
                    <Dice3DToggle />
                  </div>
                  <GmDiceToggle />
                </>
              )}
            </>
          ) : (
            <p className="muted small">{t('diceOff')}</p>
          )}
          <form className="row chat-row" onSubmit={onChat}>
            <WhisperSelect value={whisper} onChange={setWhisper} />
            <ChatInput
              value={chat}
              onChange={setChat}
              placeholder={chatPlaceholder(whisper, language)}
            />
            <button
              type="submit"
              className="secondary"
              title={t('macroDragChat')}
              {...macroDragProps(() => commandMacro(withLanguage(chat, language), whisper))}
            >
              {t('send')}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
