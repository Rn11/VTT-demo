import { useEffect, useRef, useState } from 'react';
import {
  adventureSystem,
  lootFromText,
  lootWithStats,
  openRows,
  type LootInput,
} from '@vtt/shared';
import { send } from '../../lib/socket';
import { useGame } from '../../lib/store';
import { lang, t } from '../../i18n';
import { Icon } from '../Icon';

/** Zuletzt gewählte Beutetabelle, bis zum Neuladen. */
let lastTable = '';

/** Beute auswürfeln: Der Server würfelt auf der Tabelle, das Ergebnis kommt in den Entwurf. */
export function LootFromTable({
  onRolled,
}: {
  onRolled: (loot: Pick<LootInput, 'coins' | 'items'>) => void;
}) {
  const tables = useGame((s) => s.rollTables);
  const result = useGame((s) => s.lootRoll);
  const [chosen, setChosen] = useState(lastTable);
  /** Schon übernommener Wurf; beim Öffnen gilt ein alter als erledigt. */
  const done = useRef(result);
  const sorted = Object.values(tables)
    .filter((x) => x.rows.length > 0)
    .sort((a, b) => a.name.localeCompare(b.name, 'de'));
  const table = sorted.find((x) => x.id === chosen);

  const rolled = useRef(onRolled);
  rolled.current = onRolled;
  useEffect(() => {
    if (!result || result === done.current) return;
    done.current = result;
    const { compendium, characters } = useGame.getState();
    rolled.current(
      lootWithStats(lootFromText(result.text), {
        custom: Object.values(compendium),
        system: adventureSystem(Object.values(characters)),
        lang,
      }),
    );
  }, [result]);

  if (sorted.length === 0) return null;
  const roll = () => {
    if (!table) return;
    lastTable = table.id;
    send({ type: 'table.roll', id: table.id, hidden: true, loot: true });
  };
  return (
    <div className="row">
      <select
        className="grow"
        aria-label={t('lootFromTable')}
        value={table?.id ?? ''}
        onChange={(e) => setChosen(e.target.value)}
      >
        <option value="">{t('lootFromTable')} …</option>
        {sorted.map((x) => (
          <option key={x.id} value={x.id}>
            {x.name}
          </option>
        ))}
      </select>
      <button
        type="button"
        className="secondary small"
        disabled={!table || openRows(table).length === 0}
        onClick={roll}
      >
        <Icon name="dice" size={14} /> {t('tableRollOpen')}
      </button>
    </div>
  );
}
