import { useMemo, useState } from 'react';
import {
  MAX_ENCOUNTER_MONSTERS,
  encounterMonsterCount,
  findEncounter,
  isOverland,
  rateEncounter,
  type FoundEncounter,
  type FoundMonster,
  type TableProposal,
} from '@vtt/shared';
import { t } from '../i18n';
import { entryName, findCompendiumEntry } from '../lib/compendium';
import { editionOf } from '../lib/edition';
import { encounterCrs, partyLevels } from '../lib/encounters';
import { send } from '../lib/socket';
import { sheetSitsOut } from '../lib/standIn';
import { shownSceneId, useGame } from '../lib/store';
import { fightScenes, placeEncounter, roundNames } from '../lib/tableEncounter';
import { RatingBadge } from './EncountersPanel';
import { Icon } from './Icon';
import { NumField } from './NumField';

interface Props {
  result: TableProposal;
  onDone: () => void;
}

const nameOf = (entryId: string): string => {
  const entry = findCompendiumEntry(entryId);
  return entry ? entryName(entry) : t('encounterMissing');
};

/** Monster im gewürfelten Text: als Begegnung nahe der Gruppe setzen. Ohne Treffer nichts. */
export function EncounterFromTable({ result, onDone }: Props) {
  const compendium = useGame((s) => s.compendium);
  const characters = useGame((s) => s.characters);
  const edition = useGame(editionOf);
  const [open, setOpen] = useState(false);
  const names = useMemo(
    () => roundNames(Object.values(compendium), Object.values(characters), edition),
    [compendium, characters, edition],
  );
  const found = useMemo(() => findEncounter(result.text, names), [result.text, names]);
  if (found.monsters.length === 0) return null;
  const list = found.monsters.map((m) => `${m.count}× ${nameOf(m.entryId)}`).join(', ');
  return (
    <div className="npc-from-table" role="group" aria-label={t('tableEncounter')}>
      {open ? (
        <PlaceForm found={found} result={result} onDone={onDone} />
      ) : (
        <button type="button" className="small secondary" onClick={() => setOpen(true)}>
          <Icon name="swords" /> {t('tableEncounterOpen', { list })}
        </button>
      )}
    </div>
  );
}

/** Schwierigkeit für die D&D-Runde; ohne deren Bögen oder Werte nichts. */
function Rating({ monsters }: { monsters: readonly FoundMonster[] }) {
  const edition = useGame(editionOf);
  const characters = useGame((s) => s.characters);
  const players = useGame((s) => s.players);
  const levels = partyLevels(
    Object.values(characters).filter((c) => !sheetSitsOut({ players }, c)),
  );
  const crs = encounterCrs(monsters);
  const rating = crs && rateEncounter(edition, crs, levels);
  return rating && <RatingBadge rating={rating} />;
}

interface FormProps extends Props {
  found: FoundEncounter;
}

function PlaceForm({ found, result, onDone }: FormProps) {
  const shownId = useGame(shownSceneId);
  const all = useGame((s) => s.scenes);
  const shown = shownId ? all[shownId] : undefined;
  const travelling = !!shown && isOverland(shown);
  const scenes = fightScenes(Object.values(all));
  const [monsters, setMonsters] = useState<readonly FoundMonster[]>(found.monsters);
  // Auf der Überlandkarte wählt die SL erst die Szene.
  const [picked, setPicked] = useState(travelling ? '' : (shownId ?? ''));
  const [hidden, setHidden] = useState(true);
  const [fight, setFight] = useState(false);
  const [bring, setBring] = useState(true);
  const [busy, setBusy] = useState(false);
  const sceneId = scenes.some((s) => s.id === picked) ? picked : '';
  const chosen = monsters.filter((m) => m.count > 0);
  const total = encounterMonsterCount(chosen);
  const tooMany = total > MAX_ENCOUNTER_MONSTERS;

  const place = async () => {
    setBusy(true);
    const bringFrom = travelling && bring && shown ? shown.id : null;
    const sent = await placeEncounter(chosen, { sceneId, hidden, fight, bringFrom });
    setBusy(false);
    if (!sent) return;
    // Zeile abhaken; die Karte bleibt bei der SL, der Text verriete die Begegnung.
    send({ type: 'table.accept', id: result.tableId, resultId: result.resultId, hidden: true });
    useGame.getState().setViewScene(sceneId);
    onDone();
  };

  return (
    <>
      <strong>{t('tableEncounter')}</strong>
      <ul className="encounter-found">
        {monsters.map((m, i) => (
          <li key={m.entryId} className="row">
            <NumField
              className="num"
              value={m.count}
              min={0}
              max={MAX_ENCOUNTER_MONSTERS}
              aria-label={t('tableEncounterCount', { name: nameOf(m.entryId) })}
              onCommit={(v) =>
                v !== null &&
                setMonsters((now) => now.map((x, j) => (j === i ? { ...x, count: v } : x)))
              }
            />
            <span className="grow">{nameOf(m.entryId)}</span>
          </li>
        ))}
      </ul>
      {found.unknown.length > 0 && (
        <p className="hint">{t('tableEncounterUnknown', { list: found.unknown.join(', ') })}</p>
      )}
      <Rating monsters={chosen} />
      {tooMany && <p className="hint">{t('encounterTooMany', { max: MAX_ENCOUNTER_MONSTERS })}</p>}
      <label>
        {t('tableEncounterScene')}
        <select value={sceneId} onChange={(e) => setPicked(e.target.value)}>
          <option value="">{t('tableEncounterPickScene')}</option>
          {scenes.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      {scenes.length === 0 && <p className="hint">{t('tableEncounterNoScene')}</p>}
      {travelling && (
        <label className="check" title={t('tableEncounterBringHint')}>
          <input type="checkbox" checked={bring} onChange={(e) => setBring(e.target.checked)} />
          {t('tableEncounterBring')}
        </label>
      )}
      <label className="check" title={t('encounterHiddenHint')}>
        <input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} />
        {t('tableEncounterHidden')}
      </label>
      <label className="check">
        <input type="checkbox" checked={fight} onChange={(e) => setFight(e.target.checked)} />
        {t('tableEncounterFight')}
      </label>
      <button
        type="button"
        className="small"
        disabled={busy || !sceneId || total === 0 || tooMany}
        onClick={() => void place()}
      >
        <Icon name="swords" /> {t('tableEncounterPlace')}
      </button>
    </>
  );
}
