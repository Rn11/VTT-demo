import { useEffect } from 'react';
import {
  LOST_MAX_DC,
  MARCHES,
  PACES,
  SIGHT_MAX,
  TERRAINS,
  TRAVEL_CELL_KM,
  isOverland,
  terrainFactor,
  travelOf,
  type ClientMessage,
  type March,
  type Pace,
  type Scene,
  type Terrain,
} from '@vtt/shared';
import { t } from '../../i18n';
import { useNarrow } from '../../lib/narrow';
import { send } from '../../lib/socket';
import { useGame, type MapTool } from '../../lib/store';
import {
  TERRAIN_COLORS,
  dropStop,
  hungryByDays,
  previewTravel,
  stopsOn,
  travelGroup,
  useTravelTool,
  type TravelPreview,
} from '../../lib/travel';
import { NumField } from '../NumField';
import { TableResult } from '../TableResult';
import { Icon } from '../Icon';

type Patch = Omit<Extract<ClientMessage, { type: 'travel.update' }>, 'type' | 'sceneId'>;

const HOUR_MINUTES = 60;

function durationText(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  return t('travelDuration', {
    h: Math.floor(minutes / HOUR_MINUTES),
    m: minutes % HOUR_MINUTES,
  });
}

const terrainName = (x: Terrain) =>
  terrainFactor(x) > 1 ? t('terrainSlow', { name: t(`terrain_${x}`) }) : t(`terrain_${x}`);

function TerrainOptions() {
  return TERRAINS.map((x) => (
    <option key={x} value={x}>
      {terrainName(x)}
    </option>
  ));
}

/** Farbfelder: Gelände des Pinsels wählen. */
function TerrainPalette() {
  const paint = useTravelTool((s) => s.paint);
  const set = useTravelTool((s) => s.set);
  return (
    <div className="flyout-grid terrain-row" role="group" aria-label={t('travelPaint')}>
      {[...TERRAINS, null].map((x) => (
        <button
          key={x ?? 'reset'}
          type="button"
          className={`flyout-tool${paint === x ? ' active' : ''}`}
          aria-pressed={paint === x}
          onClick={() => set({ paint: x })}
        >
          {x ? (
            <span className="terrain-swatch" style={{ background: TERRAIN_COLORS[x] }} />
          ) : (
            <Icon name="eraser" size={16} />
          )}
          <span>{x ? t(`terrain_${x}`) : t('terrainReset')}</span>
        </button>
      ))}
    </div>
  );
}

/** Was der Tagesmarsch und die Vorräte für diese Reise bedeuten. */
function MarchNotes({ preview: { plan, problem, hungry } }: { preview: TravelPreview }) {
  return (
    <>
      {plan.camps > 0 && (
        <span className="small">
          {t('travelCamps', { n: plan.camps, time: durationText(plan.seconds) })}
        </span>
      )}
      {plan.dcs.length > 0 && !problem && (
        <span className="flyout-note">
          {t('travelForced', { n: plan.dcs.length, from: plan.dcs[0]!, to: plan.dcs.at(-1)! })}
        </span>
      )}
      {hungry.length > 0 && (
        <span className="flyout-note">
          {t('travelHungry', {
            names: hungryByDays(hungry)
              .map(({ days, names }) => t('travelHungryDays', { n: days, names: names.join(', ') }))
              .join(' · '),
          })}
        </span>
      )}
      {problem && (
        <span className="flyout-note">
          {t(problem === 'travelTooFar' ? 'travelFar' : 'travelForcedFar')}
        </span>
      )}
    </>
  );
}

/** Weg über die angeklickten Ziele: Strecke, Dauer und der Knopf, der die Gruppe losschickt. */
function JourneyPlan({ scene }: { scene: Scene }) {
  const route = useTravelTool((s) => s.route);
  const set = useTravelTool((s) => s.set);
  const tokens = useGame((s) => s.tokens);
  const characters = useGame((s) => s.characters);
  const scenes = useGame((s) => s.scenes);
  const players = useGame((s) => s.players);
  const stash = useGame((s) => s.party.items);
  const meals = useGame((s) => s.time?.meals === true);
  const selectedTokenIds = useGame((s) => s.selectedTokenIds);
  const fighting = useGame((s) => !!s.combat?.active);
  const now = useGame((s) => s.time?.seconds ?? 0);
  const group = travelGroup({ tokens, characters, selectedTokenIds }, scene);
  if (group.length === 0) return <p className="flyout-note">{t('travelNoGroup')}</p>;
  const names = group.map((x) => x.name).join(', ');
  const stops = stopsOn(route, scene);
  const preview = previewTravel(
    { tokens, characters, scenes, players, stash, meals },
    scene,
    group,
    stops,
    now,
  );
  const go = () => {
    if (send({ type: 'travel.go', sceneId: scene.id, ids: group.map((x) => x.id), stops }))
      set({ route: null });
  };
  return (
    <div className="stack" data-testid="travel-plan">
      <span className="small">{t('travelWho', { names })}</span>
      {!preview ? (
        <span className="flyout-note">{t('travelPick')}</span>
      ) : (
        <>
          <strong>
            {t('travelPlan', {
              n: preview.legs.length,
              distance: Math.round(preview.legs.length * scene.gridDistance * 10) / 10,
              unit: scene.gridUnit,
              time: durationText(preview.plan.walking),
            })}
          </strong>
          <MarchNotes preview={preview} />
          {fighting && <span className="flyout-note">{t('travelFight')}</span>}
          <button type="button" disabled={fighting || !!preview.problem} onClick={go}>
            <Icon name="play" /> {t('travelGo')}
          </button>
        </>
      )}
      {stops.length > 0 && (
        <button type="button" className="secondary" onClick={() => dropStop(scene)}>
          <Icon name="undo" size={16} /> {t('travelDropStop', { n: stops.length })}
        </button>
      )}
    </div>
  );
}

/** Tagesmarsch, Vorräte und Verirren. */
function MarchSettings({ scene, save }: { scene: Scene; save: (patch: Patch) => void }) {
  const meals = useGame((st) => st.time?.meals === true);
  const travel = travelOf(scene);
  return (
    <>
      <label className="travel-field" title={t('travelMarchHint')}>
        {t('travelMarch')}
        <select value={travel.march} onChange={(e) => save({ march: e.target.value as March })}>
          {MARCHES.map((x) => (
            <option key={x} value={x}>
              {t(`march_${x}`)}
            </option>
          ))}
        </select>
      </label>
      <label className="travel-field" title={t('travelLostHint')}>
        {t('travelLost')}
        <NumField
          value={travel.lostDc}
          min={0}
          max={LOST_MAX_DC}
          onCommit={(v) => v !== null && v !== travel.lostDc && save({ lostDc: v })}
        />
      </label>
      <label className="check" title={t('travelSuppliesHint')}>
        <input
          type="checkbox"
          checked={travel.supplies}
          onChange={(e) => save({ supplies: e.target.checked })}
        />
        {t('travelSupplies')}
      </label>
      {(travel.supplies || meals) && (
        <label className="travel-field" title={t('travelForageHint')}>
          {t('travelForage')}
          <NumField
            value={travel.forageDc}
            min={0}
            max={LOST_MAX_DC}
            onCommit={(v) => v !== null && v !== travel.forageDc && save({ forageDc: v })}
          />
        </label>
      )}
    </>
  );
}

/** Zufallstabelle für Begegnungen je Gelände. */
function EncounterTables({ scene, save }: { scene: Scene; save: (patch: Patch) => void }) {
  const tables = useGame((s) => s.rollTables);
  const chosen = travelOf(scene).tables;
  const list = Object.values(tables);
  return (
    <details>
      <summary>{t('travelTables')}</summary>
      {list.length === 0 && <p className="flyout-note">{t('travelNoTables')}</p>}
      {list.length > 0 &&
        TERRAINS.map((x) => {
          const id = chosen[x];
          return (
            <label key={x} className="travel-field">
              {t(`terrain_${x}`)}
              <select
                value={id && tables[id] ? id : ''}
                onChange={(e) => save({ table: { terrain: x, tableId: e.target.value || null } })}
              >
                <option value="">{t('none')}</option>
                {list.map((table) => (
                  <option key={table.id} value={table.id}>
                    {table.name}
                  </option>
                ))}
              </select>
            </label>
          );
        })}
    </details>
  );
}

/** Gewürfelte Begegnung der Reise, gleich hier zum Übernehmen. */
function EncounterResult() {
  const table = useGame((s) => (s.tableResult ? s.rollTables[s.tableResult.tableId] : undefined));
  if (!table) return null;
  const reroll = (hidden: boolean) => send({ type: 'table.roll', id: table.id, hidden });
  return <TableResult table={table} onReroll={reroll} />;
}

/** Maßstab: Reisen ergibt nur mit Kilometern oder Meilen je Feld Sinn. */
function MapScale({ scene }: { scene: Scene }) {
  if (isOverland(scene)) return null;
  const setKm = () =>
    send({ type: 'scene.update', id: scene.id, gridDistance: TRAVEL_CELL_KM, gridUnit: 'km' });
  return (
    <>
      <p className="flyout-note">
        {t('travelScaleHint', { distance: scene.gridDistance, unit: scene.gridUnit })}
      </p>
      <button type="button" className="secondary" onClick={setKm}>
        {t('travelScaleSet', { n: TRAVEL_CELL_KM })}
      </button>
    </>
  );
}

/** Tempo, Gelände, Sicht und Begegnungen; am Handy zugeklappt, sonst bliebe von der Karte nichts frei. */
function TravelSettings({ scene }: { scene: Scene }) {
  const narrow = useNarrow();
  const travel = travelOf(scene);
  const save = (patch: Patch) => send({ type: 'travel.update', sceneId: scene.id, ...patch });
  const fields = (
    <>
      <label className="travel-field">
        {t('travelPace')}
        <select value={travel.pace} onChange={(e) => save({ pace: e.target.value as Pace })}>
          {PACES.map((x) => (
            <option key={x} value={x}>
              {t(`pace_${x}`)}
            </option>
          ))}
        </select>
      </label>
      <label className="travel-field">
        {t('travelBase')}
        <select value={travel.base} onChange={(e) => save({ base: e.target.value as Terrain })}>
          <TerrainOptions />
        </select>
      </label>
      <label className="travel-field" title={t('travelSightHint')}>
        {t('travelSight')}
        <select value={travel.sight} onChange={(e) => save({ sight: Number(e.target.value) })}>
          {Array.from({ length: SIGHT_MAX + 1 }, (_, n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
      <label className="travel-field">
        {t('travelChance')}
        <NumField
          value={travel.chance}
          min={0}
          max={100}
          onCommit={(v) => v !== null && v !== travel.chance && save({ chance: v })}
        />
      </label>
      <MarchSettings scene={scene} save={save} />
      <EncounterTables scene={scene} save={save} />
    </>
  );
  if (!narrow) return fields;
  return (
    <details className="travel-settings">
      <summary>{t('travelSettings')}</summary>
      {fields}
    </details>
  );
}

/** Reisen auf der Überlandkarte: Gelände malen, Ziel wählen, losziehen (nur SL). */
export function TravelTools({ scene, tool }: { scene: Scene; tool: MapTool }) {
  const set = useTravelTool((s) => s.set);
  useEffect(() => {
    set({ open: true });
    return () => set({ open: false, route: null });
  }, [set]);
  return (
    <>
      <MapScale scene={scene} />
      {tool === 'travel-terrain' ? <TerrainPalette /> : <JourneyPlan scene={scene} />}
      <EncounterResult />
      <TravelSettings scene={scene} />
    </>
  );
}
