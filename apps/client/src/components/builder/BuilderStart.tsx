import { useEffect, useRef, useState } from 'react';
import {
  LAYOUT_MAX,
  LAYOUT_MIN,
  SAMPLE_MAPS,
  emptyLayout,
  tileAt,
  type MapLayout,
  type SampleMap,
  type TileKind,
} from '@vtt/shared/mapgen';
import { lang, t } from '../../i18n';
import type { DungeonForm } from '../../lib/dungeon';
import { DungeonOptions } from './DungeonOptions';
import { newSeed } from './seed';
import { TILE_COLOR, TILE_LABEL } from './palette';

type Props = {
  /** Bauplan der gerade angezeigten Szene, falls sie im Baukasten entstanden ist. */
  current: { name: string; layout: MapLayout } | null;
  onPick: (layout: MapLayout, name: string, editCurrent: boolean) => void;
  onDungeon: (layout: MapLayout, form: DungeonForm) => void;
};

/** Kleines Vorschaubild: ein Pixel-Block je Feld in der Grundfarbe. */
function Thumb({ layout }: { layout: MapLayout }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (!ctx) return;
    for (let y = 0; y < layout.h; y++)
      for (let x = 0; x < layout.w; x++) {
        ctx.fillStyle = TILE_COLOR[tileAt(layout, x, y)!];
        ctx.fillRect(x, y, 1, 1);
      }
  }, [layout]);
  return <canvas ref={ref} width={layout.w} height={layout.h} className="builder-thumb" />;
}

function SampleCard({ sample, onPick }: { sample: SampleMap; onPick: Props['onPick'] }) {
  const [seed, setSeed] = useState(1);
  const layout = sample.build(seed);
  const name = sample.name[lang];
  return (
    <li className="builder-card">
      <button
        type="button"
        className="builder-card-main"
        onClick={() => onPick(layout, name, false)}
      >
        <Thumb layout={layout} />
        <span>{name}</span>
      </button>
      {sample.random && (
        <button
          type="button"
          className="small secondary"
          onClick={() => setSeed(newSeed())}
          aria-label={t('builderReroll', { name })}
          title={t('builderReroll', { name })}
        >
          🎲
        </button>
      )}
    </li>
  );
}

/** Startseite des Baukastens: leere Karte, Vorlage oder die aktuelle Szene. */
export function BuilderStart({ current, onPick, onDungeon }: Props) {
  const [w, setW] = useState(24);
  const [h, setH] = useState(18);
  const [fill, setFill] = useState<TileKind>('rock');
  const clamp = (v: number) =>
    Math.max(LAYOUT_MIN, Math.min(LAYOUT_MAX, Math.round(v) || LAYOUT_MIN));
  return (
    <div className="builder-start">
      {current && (
        <button
          type="button"
          className="primary"
          onClick={() => onPick(current.layout, current.name, true)}
        >
          {t('builderEditCurrent', { name: current.name })}
        </button>
      )}
      <section>
        <h3>{t('builderBlank')}</h3>
        <div className="row wrap">
          <label>
            {t('builderWidth')}
            <input
              type="number"
              min={LAYOUT_MIN}
              max={LAYOUT_MAX}
              value={w}
              onChange={(e) => setW(+e.target.value)}
            />
          </label>
          <label>
            {t('builderHeight')}
            <input
              type="number"
              min={LAYOUT_MIN}
              max={LAYOUT_MAX}
              value={h}
              onChange={(e) => setH(+e.target.value)}
            />
          </label>
          <label>
            {t('builderBase')}
            <select value={fill} onChange={(e) => setFill(e.target.value as TileKind)}>
              {(['rock', 'grass', 'stone', 'sand', 'water'] as const).map((k) => (
                <option key={k} value={k}>
                  {t(TILE_LABEL[k])}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={() =>
              onPick(emptyLayout(clamp(w), clamp(h), fill, newSeed()), t('builderNewMap'), false)
            }
          >
            {t('builderCreate')}
          </button>
        </div>
      </section>
      <DungeonOptions onBuild={onDungeon} />
      <section>
        <h3>{t('builderTemplates')}</h3>
        <ul className="builder-cards">
          {SAMPLE_MAPS.map((s) => (
            <SampleCard key={s.id} sample={s} onPick={onPick} />
          ))}
        </ul>
      </section>
    </div>
  );
}
