import { useState } from 'react';
import {
  MAX_ENCOUNTER_MONSTERS,
  MAX_GROUP_COUNT,
  encounterMonsterCount,
  rateEncounter,
  type CompendiumEntry,
} from '@vtt/shared';
import { ITEM_MAX_GROUPS, type LayoutEncounter } from '@vtt/shared/mapgen';
import { entryName, findCompendiumEntry } from '../../lib/compendium';
import { rollMonsters, withGroups } from '../../lib/dungeon';
import { editionOf, editionText } from '../../lib/edition';
import { encounterCrs } from '../../lib/encounters';
import { useGame } from '../../lib/store';
import { t, type TextKey } from '../../i18n';
import { NumField } from '../NumField';
import { CompendiumFind } from './CompendiumFind';
import { focusForm, type ItemEdit } from './itemEdit';
import { newSeed } from './seed';

type Groups = LayoutEncounter['groups'];

/** Schwierigkeit für die Gruppe am Tisch (nur D&D 5e). */
function Rating({ groups, party }: { groups: Groups; party: ItemEdit<unknown>['party'] }) {
  const edition = useGame(editionOf);
  const crs = party.system === 'dnd5e' ? encounterCrs(groups) : null;
  const levels = new Array<number>(party.size).fill(party.level);
  const rating = crs && rateEncounter(edition, crs, levels);
  if (!rating) return null;
  return (
    <span className={`badge diff-${rating.difficulty}`} data-testid="builder-rating">
      {t(editionText(`difficulty_${rating.difficulty}` as TextKey, edition))}
    </span>
  );
}

/** Monster einer Begegnung: aus dem Kompendium oder passend zu Gruppe und Platz gewürfelt. */
export function EncounterItemFields({
  item,
  party,
  space,
  onChange,
}: ItemEdit<LayoutEncounter> & {
  /** Freies Quadrat um das Feld (Seite in Feldern). */
  space: number;
}) {
  const [noFit, setNoFit] = useState(false);
  const { groups } = item;
  const spare = MAX_ENCOUNTER_MONSTERS - encounterMonsterCount(groups);
  const set = (next: Groups) => onChange(withGroups(item, next));
  const setCount = (id: string, count: number) =>
    set(groups.map((g) => (g.entryId === id ? { ...g, count } : g)));
  const add = ({ id }: CompendiumEntry) => {
    const known = groups.find((g) => g.entryId === id);
    if (known) setCount(id, Math.min(MAX_GROUP_COUNT, known.count + Math.min(1, spare)));
    else set([...groups, { entryId: id, count: 1 }]);
  };
  const roll = (boss: boolean) => {
    const found = rollMonsters({ space, boss }, newSeed(), party);
    setNoFit(!found);
    if (found) set(found);
  };
  return (
    <>
      {groups.length === 0 && <p className="builder-hint">{t('builderNoMonsters')}</p>}
      {groups.map((g) => {
        const entry = findCompendiumEntry(g.entryId);
        const name = entry ? entryName(entry) : '?';
        const cr = entry?.monster?.cr;
        return (
          <div key={g.entryId} className="row">
            <label className="row grow">
              <span className="grow">
                {name}
                {cr && ` (${t('compCr')} ${cr})`}
              </span>
              <NumField
                className="narrow"
                value={g.count}
                min={1}
                max={Math.min(MAX_GROUP_COUNT, g.count + spare)}
                onCommit={(v) => v !== null && setCount(g.entryId, v)}
              />
            </label>
            <button
              type="button"
              className="icon-btn"
              aria-label={`${t('delete')}: ${name}`}
              title={t('delete')}
              onClick={(e) => {
                focusForm(e);
                set(groups.filter((x) => x !== g));
              }}
            >
              ×
            </button>
          </div>
        );
      })}
      <Rating groups={groups} party={party} />
      {groups.length < ITEM_MAX_GROUPS && spare > 0 && (
        <CompendiumFind
          kind="monster"
          label={t('builderFindMonster')}
          system={party.system}
          onPick={add}
        />
      )}
      <div className="builder-roll" role="group" aria-label={t('builderRollMonsters')}>
        <span>🎲 {t('builderRollMonsters')}</span>
        <button type="button" className="small secondary" onClick={() => roll(false)}>
          {t('builderFight_normal')}
        </button>
        <button type="button" className="small secondary" onClick={() => roll(true)}>
          {t('builderFight_boss')}
        </button>
      </div>
      {noFit && (
        <p className="builder-hint" role="status">
          {t('builderNoFit')}
        </p>
      )}
    </>
  );
}
