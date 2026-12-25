import { COMPENDIUM_SYSTEMS, type CompendiumSystem } from '@vtt/shared';
import {
  DUNGEON_MAX_LEVEL,
  DUNGEON_MAX_PARTY,
  DUNGEON_MIN_ROOMS,
  DUNGEON_SHAPES,
  DUNGEON_SIZES,
  type DungeonShape,
  type DungeonSize,
  type MapLayout,
} from '@vtt/shared/mapgen';
import { useState } from 'react';
import { SYSTEM_LABEL } from '../../lib/compendium';
import { buildDungeonLayout, defaultDungeon, type DungeonForm } from '../../lib/dungeon';
import { useGame } from '../../lib/store';
import { editionOf } from '../../lib/edition';
import { t, type TextKey } from '../../i18n';
import { NumField } from '../NumField';
import { newSeed } from './seed';

const CONTENT = ['secrets', 'traps', 'loot', 'encounters'] as const;

/** Startseite: Zufallsverlies nach Größe, Raumzahl und Stufe mit Inhalt würfeln. */
export function DungeonOptions({
  onBuild,
}: {
  onBuild: (layout: MapLayout, form: DungeonForm) => void;
}) {
  const [form, setForm] = useState(() =>
    defaultDungeon(Object.values(useGame.getState().characters)),
  );
  const set = (patch: Partial<DungeonForm>) => setForm((f) => ({ ...f, ...patch }));
  const maxRooms = DUNGEON_SIZES[form.extent].maxRooms;
  const number = (key: 'rooms' | 'level' | 'size', label: TextKey, min: number, max: number) => (
    <label>
      {t(label)}
      <NumField
        className="narrow"
        value={form[key]}
        min={min}
        max={max}
        onCommit={(v) => v !== null && set({ [key]: v })}
      />
    </label>
  );
  return (
    <section aria-label={t('dungeonTitle')}>
      <h3>{t('dungeonTitle')}</h3>
      <p className="builder-hint">{t('dungeonHint')}</p>
      <div className="row wrap">
        <label>
          {t('dungeonShape')}
          <select
            value={form.shape}
            onChange={(e) => set({ shape: e.target.value as DungeonShape })}
          >
            {DUNGEON_SHAPES.map((k) => (
              <option key={k} value={k}>
                {t(`dungeonShape_${k}` as TextKey)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('dungeonSize')}
          <select
            value={form.extent}
            onChange={(e) => {
              const extent = e.target.value as DungeonSize;
              set({ extent, rooms: Math.min(form.rooms, DUNGEON_SIZES[extent].maxRooms) });
            }}
          >
            {(Object.keys(DUNGEON_SIZES) as DungeonSize[]).map((k) => (
              <option key={k} value={k}>
                {t(`dungeonSize_${k}` as TextKey, { w: DUNGEON_SIZES[k].w, h: DUNGEON_SIZES[k].h })}
              </option>
            ))}
          </select>
        </label>
        {number('rooms', 'dungeonRooms', DUNGEON_MIN_ROOMS, maxRooms)}
        {number('level', 'dungeonLevel', 1, DUNGEON_MAX_LEVEL)}
        {number('size', 'dungeonParty', 1, DUNGEON_MAX_PARTY)}
        <label>
          {t('dungeonSystem')}
          <select
            value={form.system}
            onChange={(e) => set({ system: e.target.value as CompendiumSystem })}
          >
            {COMPENDIUM_SYSTEMS.map((s) => (
              <option key={s} value={s}>
                {SYSTEM_LABEL[s]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="row wrap dungeon-content">
        {CONTENT.map((k) => (
          <label key={k} className="check">
            <input
              type="checkbox"
              checked={form[k]}
              onChange={(e) => set({ [k]: e.target.checked })}
            />
            {t(`dungeonWith_${k}` as TextKey)}
          </label>
        ))}
        <button
          type="button"
          className="primary"
          onClick={() => {
            const st = useGame.getState();
            const custom = Object.values(st.compendium);
            onBuild(buildDungeonLayout(form, newSeed(), custom, editionOf(st)), form);
          }}
        >
          🎲 {t(form.shape === 'cave' ? 'dungeonBuildCave' : 'dungeonBuild')}
        </button>
      </div>
    </section>
  );
}
