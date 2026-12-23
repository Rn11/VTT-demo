import {
  CRAWL_MAX_EVERY,
  CRAWL_MAX_MEMBERS,
  CRAWL_MAX_MINUTES,
  type ClientMessage,
  type Crawl,
  type CrawlMember,
} from '@vtt/shared';
import { crawlCandidates, crawlEncounterTable, movedOrder, shownCrawlRules } from '../lib/crawl';
import { addTokensToCombat } from '../lib/combatEntries';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { useShallow } from 'zustand/react/shallow';
import { t } from '../i18n';
import { Icon } from './Icon';
import { NumField } from './NumField';
import { TableResult } from './TableResult';
import { Section } from './ui';

type Patch = Omit<Extract<ClientMessage, { type: 'crawl.update' }>, 'type' | 'sceneId'>;

const setOrder = (ids: string[]) =>
  send({ type: 'crawl.set', ids: ids.slice(0, CRAWL_MAX_MEMBERS) });

function MemberRow({ crawl, m, at }: { crawl: Crawl; m: CrawlMember; at: number }) {
  const move = (by: -1 | 1) => setOrder(movedOrder(crawl, m.tokenId, by));
  const remove = () =>
    setOrder(crawl.members.map((x) => x.tokenId).filter((id) => id !== m.tokenId));
  const current = m.tokenId === crawl.currentId;
  const last = crawl.members.length - 1;
  return (
    <li className={`combatant${current ? ' current' : ''}`}>
      <div className="combatant-main">
        <div className="combatant-name">
          <strong>{m.name}</strong>
          {current && <span className="turn-tag">{t('combatOnTurn')}</span>}
          {m.done && <span className="muted small">✓ {t('crawlDone')}</span>}
        </div>
        <div className="combatant-tools">
          <button
            type="button"
            className="icon"
            // Nicht `disabled`: Der Tastaturfokus bliebe sonst am Listenrand hängen.
            aria-disabled={at === 0}
            aria-label={t('crawlUp', { name: m.name })}
            onClick={() => move(-1)}
          >
            ▲
          </button>
          <button
            type="button"
            className="icon"
            aria-disabled={at === last}
            aria-label={t('crawlDown', { name: m.name })}
            onClick={() => move(1)}
          >
            ▼
          </button>
          <button
            type="button"
            className="icon"
            // Die letzte Figur geht nur mit „Beenden“.
            disabled={last === 0}
            aria-label={t('crawlRemove', { name: m.name })}
            onClick={remove}
          >
            ✕
          </button>
        </div>
      </div>
    </li>
  );
}

/** Laufende Runde: Zugfolge ändern, weiter, zurück, in den Kampf wechseln. */
function Running({ crawl }: { crawl: Crawl }) {
  const fresh = useGame(useShallow((s) => crawlCandidates(s).map((x) => x.id)));
  const ids = crawl.members.map((m) => m.tokenId);
  const missing = useGame((s) =>
    ids.some((id) => !s.combat.combatants.some((c) => c.tokenId === id)),
  );
  return (
    <>
      <div className="row">
        <button type="button" className="secondary" onClick={() => send({ type: 'crawl.back' })}>
          ◀ {t('combatPrev')}
        </button>
        <button
          type="button"
          onClick={() => send({ type: 'crawl.next', round: crawl.round, from: crawl.currentId })}
        >
          {t('combatNext')} ▶
        </button>
        <button
          type="button"
          className="secondary"
          disabled={!missing}
          onClick={() => addTokensToCombat(useGame.getState(), ids)}
        >
          <Icon name="swords" /> {t('crawlFight')}
        </button>
      </div>
      <div className="row">
        <button type="button" className="secondary" onClick={() => send({ type: 'crawl.roll' })}>
          <Icon name="dice" /> {t('crawlRoll')}
        </button>
        {fresh.length > 0 && (
          <button type="button" className="secondary" onClick={() => setOrder([...ids, ...fresh])}>
            {t('crawlAdd', { n: fresh.length })}
          </button>
        )}
      </div>
      <ol className="combatants">
        {crawl.members.map((m, i) => (
          <MemberRow key={m.tokenId} crawl={crawl} m={m} at={i} />
        ))}
      </ol>
    </>
  );
}

/** Dauer und Begegnungen der gezeigten Szene. */
function Rules() {
  const shown = useGame(useShallow((s) => shownCrawlRules(s) ?? { sceneId: null, rules: null }));
  const tables = useGame((s) => s.rollTables);
  const { sceneId, rules } = shown;
  if (!sceneId || !rules) return null;
  const save = (patch: Patch) => send({ type: 'crawl.update', sceneId, ...patch });
  const { tableId } = rules;
  const list = Object.values(tables);
  return (
    <details>
      <summary>{t('crawlRules')}</summary>
      <label className="travel-field">
        {t('crawlMinutes')}
        <NumField
          value={rules.minutes}
          min={1}
          max={CRAWL_MAX_MINUTES}
          onCommit={(v) => v !== null && v !== rules.minutes && save({ minutes: v })}
        />
      </label>
      {list.length === 0 ? (
        <p className="hint">{t('travelNoTables')}</p>
      ) : (
        <label className="travel-field">
          {t('crawlTable')}
          <select
            value={tableId && tables[tableId] ? tableId : ''}
            onChange={(e) => save({ tableId: e.target.value || null })}
          >
            <option value="">{t('none')}</option>
            {list.map((table) => (
              <option key={table.id} value={table.id}>
                {table.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="travel-field">
        {t('crawlChance')}
        <NumField
          value={rules.chance}
          min={0}
          max={100}
          onCommit={(v) => v !== null && v !== rules.chance && save({ chance: v })}
        />
      </label>
      <label className="travel-field">
        {t('crawlEvery')}
        <NumField
          value={rules.every}
          min={1}
          max={CRAWL_MAX_EVERY}
          onCommit={(v) => v !== null && v !== rules.every && save({ every: v })}
        />
      </label>
    </details>
  );
}

/** Gewürfelte Begegnung, gleich hier zum Übernehmen. */
function Encounter() {
  const table = useGame(crawlEncounterTable);
  if (!table) return null;
  const reroll = (hidden: boolean) => send({ type: 'table.roll', id: table.id, hidden });
  return <TableResult table={table} onReroll={reroll} />;
}

/** SL: Erkundungsrunden im Reiter Kampf. */
export function CrawlPanel() {
  const crawl = useGame((s) => s.crawl);
  const fighting = useGame((s) => s.combat.active);
  const fresh = useGame(useShallow((s) => crawlCandidates(s).map((x) => x.id)));
  const actions = crawl ? (
    <button type="button" className="secondary" onClick={() => send({ type: 'crawl.stop' })}>
      {t('crawlStop')}
    </button>
  ) : (
    <button type="button" disabled={!fresh.length || fighting} onClick={() => setOrder(fresh)}>
      <Icon name="play" /> {t('crawlStart')}
    </button>
  );
  return (
    <Section title={crawl ? t('crawlRound', { n: crawl.round }) : t('crawl')} actions={actions}>
      {!crawl && <p className="hint">{fresh.length ? t('crawlHelp') : t('crawlNobody')}</p>}
      {crawl && fighting && <p className="hint">{t('crawlPaused')}</p>}
      {crawl && !fighting && <Encounter />}
      {crawl && !fighting && <Running crawl={crawl} />}
      <Rules />
    </Section>
  );
}
