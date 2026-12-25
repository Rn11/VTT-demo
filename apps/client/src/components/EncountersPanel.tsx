import { useEffect, useMemo, useState } from 'react';
import {
  FORMATIONS,
  adventureSystem,
  type CompendiumEntry,
  MAX_ENCOUNTER_GROUPS,
  MAX_ENCOUNTER_MONSTERS,
  MAX_GROUP_COUNT,
  MAX_WAVE_ROUND,
  type Encounter,
  type EncounterGroup,
  type EncounterRating,
  type Formation,
} from '@vtt/shared';
import { send } from '../lib/socket';
import { shownSceneId, useGame } from '../lib/store';
import {
  SYSTEM_LABEL,
  entryAsset,
  entryName,
  filterEntries,
  findCompendiumEntry,
} from '../lib/compendium';
import { editionOf, editionText } from '../lib/edition';
import { changeGroups, encounterRating, partyLevels, withGroup } from '../lib/encounters';
import { lang, t, type TextKey } from '../i18n';
import { Section, confirmDelete } from './ui';
import { Icon } from './Icon';
import { NumField } from './NumField';
import { mapCenter, pageToMap } from './MapView';
import { sheetSitsOut } from '../lib/standIn';
import { RollHpToggle } from './RollHpToggle';
import { rollHpOption } from '../lib/rollHp';

const FORMATION_KEYS: Record<Formation, TextKey> = {
  cluster: 'formationCluster',
  line: 'formationLine',
  circle: 'formationCircle',
};
const DEFAULT_PARTY = { size: 4, level: 1 };
const MAX_PARTY = 10;
const START_COOLDOWN_MS = 1500;

/** Eindeutige Beschriftung in der Auswahl (gleichnamige Monster verschiedener Systeme). */
const monsterLabel = (m: CompendiumEntry): string =>
  `${entryName(m)} (${m.monster ? `${t('compCr')} ${m.monster.cr}` : SYSTEM_LABEL[m.system]})`;

const fmt = (n: number) => n.toLocaleString(lang === 'en' ? 'en' : 'de');

export function RatingBadge({ rating }: { rating: EncounterRating | null }) {
  const edition = useGame(editionOf);
  if (!rating) return <span className="badge">{t('encounterNoRating')}</span>;
  const [easy, medium, hard, deadly] = rating.thresholds.map(fmt);
  return (
    <span
      className={`badge diff-${rating.difficulty}`}
      data-testid="encounter-rating"
      title={t(editionText('encounterThresholds', edition), {
        easy: easy!,
        medium: medium!,
        hard: hard!,
        deadly: deadly ?? '',
      })}
    >
      {t(editionText(`difficulty_${rating.difficulty}` as TextKey, edition))} ·{' '}
      {t(editionText('encounterXp', edition), {
        xp: fmt(rating.xp),
        adjusted: fmt(rating.adjusted),
      })}
    </span>
  );
}

/** Auf die Karte tippen → Ankerpunkt; Escape bricht ab. */
function useMapPick(onPick: ((p: { x: number; y: number }) => void) | null): void {
  useEffect(() => {
    if (!onPick) return;
    const down = (e: PointerEvent) => {
      if (!(e.target instanceof Element) || !e.target.closest('.map-canvas')) return;
      const p = pageToMap(e.pageX, e.pageY);
      if (!p) return;
      e.preventDefault();
      e.stopPropagation();
      onPick({ x: Math.round(p.x), y: Math.round(p.y) });
    };
    window.addEventListener('pointerdown', down, true);
    return () => window.removeEventListener('pointerdown', down, true);
  }, [onPick]);
}

function AddMonster({ enc }: { enc: Encounter }) {
  const compendium = useGame((s) => s.compendium);
  const characters = useGame((s) => s.characters);
  const edition = useGame(editionOf);
  const [query, setQuery] = useState('');
  const monsters = useMemo(
    () =>
      filterEntries(Object.values(compendium), 'monster', '', {
        prefer: adventureSystem(Object.values(characters)) ?? 'dnd5e',
        edition,
      }),
    [compendium, characters, edition],
  );
  const total = enc.groups.reduce((n, g) => n + g.count, 0);
  const full = enc.groups.length >= MAX_ENCOUNTER_GROUPS || total >= MAX_ENCOUNTER_MONSTERS;
  const add = async () => {
    const q = query.trim().toLowerCase();
    // Genaue Beschriftung, dann genauer Name, dann Teilwort (bevorzugtes System zuerst).
    const entry =
      monsters.find((m) => monsterLabel(m).toLowerCase() === q) ??
      monsters.find((m) => entryName(m).toLowerCase() === q) ??
      monsters.find((m) => m.aliases?.some((a) => a.toLowerCase() === q)) ??
      monsters.find((m) => entryName(m).toLowerCase().includes(q));
    if (!q || !entry) return;
    setQuery('');
    const scene = useGame.getState().scenes[enc.sceneId];
    const c = mapCenter() ?? { x: (scene?.mapWidth ?? 0) / 2, y: (scene?.mapHeight ?? 0) / 2 };
    const assetId = await entryAsset(entry);
    const group = {
      entryId: entry.id,
      count: 1,
      x: Math.round(c.x),
      y: Math.round(c.y),
      formation: 'cluster' as const,
      hidden: true,
      assetId,
    };
    // Frisch lesen: zwischenzeitliche Änderungen nicht überschreiben.
    changeGroups(enc.id, (now) => [...now.groups, group]);
  };
  const listId = `encounter-monsters-${enc.id}`;
  return (
    <form
      className="row"
      onSubmit={(e) => {
        e.preventDefault();
        void add();
      }}
    >
      <input
        className="grow"
        list={listId}
        value={query}
        disabled={full}
        aria-label={t('encounterAddMonster')}
        placeholder={t('encounterAddMonster')}
        onChange={(e) => setQuery(e.target.value)}
      />
      <datalist id={listId}>
        {monsters.map((m) => (
          <option key={m.id} value={monsterLabel(m)} />
        ))}
      </datalist>
      <button type="submit" className="small" disabled={full || !query.trim()}>
        {t('combatAdd')}
      </button>
    </form>
  );
}

function EncounterCard({ enc, levels }: { enc: Encounter; levels: number[] }) {
  const edition = useGame(editionOf);
  const [picking, setPicking] = useState<number | null>(null);
  const [starting, setStarting] = useState(false);
  // Zeilen verschieben sich beim Entfernen: Auswahl dann aufgeben statt falsche Gruppe zu setzen.
  const groupCount = enc.groups.length;
  useEffect(() => setPicking(null), [groupCount]);
  useEffect(() => {
    if (!starting) return;
    const id = window.setTimeout(() => setStarting(false), START_COOLDOWN_MS);
    return () => window.clearTimeout(id);
  }, [starting]);
  const onPick = useMemo(
    () =>
      picking === null
        ? null
        : (p: { x: number; y: number }) => {
            changeGroups(enc.id, (now) => withGroup(now, picking, p));
            setPicking(null);
          },
    [picking, enc.id],
  );
  useMapPick(onPick);
  useEffect(() => {
    if (picking === null) return;
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setPicking(null);
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [picking]);

  const patch = (i: number, p: Partial<EncounterGroup>) =>
    changeGroups(enc.id, (now) => withGroup(now, i, p));
  const rating = encounterRating(edition, enc, levels);
  return (
    <li className="encounter" data-testid="encounter">
      <div className="row">
        <input
          className="grow"
          defaultValue={enc.name}
          key={enc.name}
          maxLength={80}
          aria-label={t('encounterName')}
          onBlur={(e) => {
            const name = e.target.value.trim();
            if (name && name !== enc.name) send({ type: 'encounter.update', id: enc.id, name });
          }}
        />
        <button
          type="button"
          className="small"
          disabled={enc.groups.length === 0 || starting}
          onClick={() => {
            // Doppelklick würde die Monster zweimal setzen.
            setStarting(true);
            send({ type: 'encounter.start', id: enc.id, lang, ...rollHpOption() });
          }}
        >
          <Icon name="swords" /> {t('encounterStart')}
        </button>
        <button
          type="button"
          className="icon"
          title={t('delete')}
          aria-label={t('delete')}
          onClick={() => confirmDelete(enc.name) && send({ type: 'encounter.delete', id: enc.id })}
        >
          <Icon name="trash" />
        </button>
      </div>
      <RatingBadge rating={rating} />
      <ul className="encounter-groups">
        {enc.groups.map((g, i) => {
          const entry = findCompendiumEntry(g.entryId);
          const label = entry ? entryName(entry) : t('encounterMissing');
          return (
            <li key={i} className="row">
              <span className="grow">
                {label}
                {entry?.monster && (
                  <small>
                    {' '}
                    · {t('compCr')} {entry.monster.cr}
                  </small>
                )}
              </span>
              <NumField
                className="num"
                value={g.count}
                min={1}
                max={MAX_GROUP_COUNT}
                aria-label={t('encounterCount')}
                onCommit={(v) => v !== null && patch(i, { count: v })}
              />
              <select
                value={g.formation}
                aria-label={t('encounterFormation')}
                onChange={(e) => patch(i, { formation: e.target.value as Formation })}
              >
                {FORMATIONS.map((f) => (
                  <option key={f} value={f}>
                    {t(FORMATION_KEYS[f])}
                  </option>
                ))}
              </select>
              <label className="wave" title={t('encounterFromRoundHint')}>
                <span>{t('encounterFromRound')}</span>
                <NumField
                  className="num"
                  value={g.fromRound ?? 1}
                  min={1}
                  max={MAX_WAVE_ROUND}
                  aria-label={t('encounterFromRound')}
                  onCommit={(v) => v !== null && patch(i, { fromRound: v })}
                />
              </label>
              <label className="check" title={t('encounterHiddenHint')}>
                <input
                  type="checkbox"
                  checked={g.hidden}
                  onChange={(e) => patch(i, { hidden: e.target.checked })}
                />
                <Icon name="eye" />
                <span className="sr-only">{t('encounterHidden')}</span>
              </label>
              <button
                type="button"
                className={picking === i ? 'icon active' : 'icon'}
                title={t('encounterPlace')}
                aria-label={t('encounterPlace')}
                aria-pressed={picking === i}
                onClick={() => setPicking(picking === i ? null : i)}
              >
                <Icon name="map" />
              </button>
              <button
                type="button"
                className="icon"
                title={t('delete')}
                aria-label={t('delete')}
                onClick={() => changeGroups(enc.id, (now) => now.groups.filter((_, j) => j !== i))}
              >
                ✕
              </button>
            </li>
          );
        })}
      </ul>
      {picking !== null && <p className="hint">{t('encounterPickHint')}</p>}
      <AddMonster enc={enc} />
    </li>
  );
}

/** SL: vorbereitete Begegnungen der angezeigten Szene. */
export function EncountersPanel() {
  const sceneId = useGame(shownSceneId);
  const all = useGame((s) => s.encounters);
  const characters = useGame((s) => s.characters);
  // Bewertung hängt an eigenen Monstern (HG): bei Änderungen neu zeichnen.
  useGame((s) => s.compendium);
  const [party, setParty] = useState(DEFAULT_PARTY);
  const list = Object.values(all).filter((e) => e.sceneId === sceneId);
  const players = useGame((s) => s.players);
  const detected = useMemo(
    () => partyLevels(Object.values(characters).filter((c) => !sheetSitsOut({ players }, c))),
    [characters, players],
  );
  const levels = detected.length ? detected : Array.from({ length: party.size }, () => party.level);

  const create = () => {
    if (!sceneId) return;
    send({
      type: 'encounter.create',
      sceneId,
      name: t('encounterDefaultName', { n: list.length + 1 }),
    });
  };
  return (
    <Section
      title={t('encounters')}
      actions={
        <button type="button" className="secondary" disabled={!sceneId} onClick={create}>
          + {t('encounterNew')}
        </button>
      }
    >
      <RollHpToggle />
      {detected.length > 0 ? (
        <p className="hint">
          {t('encounterParty', { n: detected.length, levels: detected.join(', ') })}
        </p>
      ) : (
        <div className="row">
          <span className="hint">{t('encounterPartyManual')}</span>
          <NumField
            className="num"
            value={party.size}
            min={1}
            max={MAX_PARTY}
            aria-label={t('encounterPartySize')}
            onCommit={(v) => v !== null && setParty((p) => ({ ...p, size: v }))}
          />
          <span>{t('encounterPartyLevel')}</span>
          <NumField
            className="num"
            value={party.level}
            min={1}
            max={20}
            aria-label={t('encounterPartyLevel')}
            onCommit={(v) => v !== null && setParty((p) => ({ ...p, level: v }))}
          />
        </div>
      )}
      {list.length === 0 && <p className="empty">{t('encounterEmpty')}</p>}
      <ul className="encounters">
        {list.map((e) => (
          <EncounterCard key={e.id} enc={e} levels={levels} />
        ))}
      </ul>
    </Section>
  );
}
