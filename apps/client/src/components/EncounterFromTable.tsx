import { useEffect, useMemo, useRef, useState } from 'react';
import {
  MAX_ENCOUNTER_MONSTERS,
  adventureSystem,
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
import { sheetSitsOut } from '../lib/standIn';
import { shownSceneId, useGame } from '../lib/store';
import { fightScenes, placeEncounter, roundNames } from '../lib/tableEncounter';
import { RatingBadge } from './EncountersPanel';
import { Icon } from './Icon';
import { NumField } from './NumField';

interface Props {
  result: TableProposal;
}

/** So lange bleibt „Setzen“ nach dem Klick gesperrt, falls der Server ablehnt. */
const PLACE_COOLDOWN_MS = 1500;

const nameOf = (entryId: string): string => {
  const entry = findCompendiumEntry(entryId);
  return entry ? entryName(entry) : t('encounterMissing');
};

/** Monster im gewürfelten Text: als Begegnung nahe der Gruppe setzen. Ohne Treffer nichts. */
export function EncounterFromTable({ result }: Props) {
  const compendium = useGame((s) => s.compendium);
  const system = useGame((s) => adventureSystem(Object.values(s.characters)));
  const edition = useGame(editionOf);
  const [open, setOpen] = useState(false);
  const names = useMemo(
    () => roundNames(Object.values(compendium), system, edition),
    [compendium, system, edition],
  );
  const found = useMemo(() => findEncounter(result.text, names), [result.text, names]);
  if (found.monsters.length === 0) return null;
  const list = found.monsters.map((m) => `${m.count}× ${nameOf(m.entryId)}`).join(', ');
  return (
    <div className="npc-from-table" role="group" aria-label={t('tableEncounter')}>
      {open ? (
        <PlaceForm found={found} result={result} />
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

function PlaceForm({ found, result }: FormProps) {
  const shownId = useGame(shownSceneId);
  const all = useGame((s) => s.scenes);
  const shown = shownId ? all[shownId] : undefined;
  const travelling = !!shown && isOverland(shown);
  const scenes = fightScenes(Object.values(all));
  const [monsters, setMonsters] = useState<readonly FoundMonster[]>(found.monsters);
  const [choice, setChoice] = useState<string | null>(null);
  // Vorgabe ist die gezeigte Szene; auf der Überlandkarte wählt die SL erst eine.
  const picked = choice ?? (travelling ? '' : shownId);
  const [hidden, setHidden] = useState(true);
  const [fight, setFight] = useState(false);
  const [bring, setBring] = useState(true);
  const [busy, setBusy] = useState(false);
  const sceneId = scenes.some((s) => s.id === picked) ? (picked ?? '') : '';
  const title = useRef<HTMLElement>(null);
  // Der Knopf, der das Formular öffnete, ist weg: Tastatur und Vorleser machen hier weiter.
  useEffect(() => title.current?.focus(), []);
  useEffect(() => {
    if (!busy) return;
    const id = window.setTimeout(() => setBusy(false), PLACE_COOLDOWN_MS);
    return () => window.clearTimeout(id);
  }, [busy]);
  const chosen = monsters.filter((m) => m.count > 0);
  const total = encounterMonsterCount(chosen);
  const tooMany = total > MAX_ENCOUNTER_MONSTERS;

  // Gelingt es, schließt die Antwort des Servers das Ergebnis; sonst bleibt alles stehen.
  const place = async () => {
    setBusy(true);
    const bringFrom = travelling && bring && shown ? shown.id : null;
    await placeEncounter(result, chosen, { sceneId, hidden, fight, bringFrom });
  };

  return (
    <>
      <strong ref={title} tabIndex={-1}>
        {t('tableEncounter')}
      </strong>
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
        <select
          value={sceneId}
          aria-label={t('tableEncounterScene')}
          onChange={(e) => setChoice(e.target.value)}
        >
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
