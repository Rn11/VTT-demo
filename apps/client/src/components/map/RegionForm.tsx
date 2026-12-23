import { useEffect, useRef } from 'react';
import {
  DEFAULT_PIT,
  DEFAULT_TRAP,
  HEIGHT_MAX,
  LEDGE_TOP_MIN,
  REGION_EFFECTS,
  REGION_NAME_MAX,
  defaultFall,
  floorBelow,
  floorsOf,
  heightInUnits,
  plateTargets,
  type Region,
  type RegionEffect,
  type RegionPit,
  type Scene,
} from '@vtt/shared';
import { REGION_KEY, targetLabel, togglePlateTarget, useSlimLinking } from '../../lib/levers';
import { send } from '../../lib/socket';
import { useGame } from '../../lib/store';
import { floorLabel } from '../../lib/floors';
import { t } from '../../i18n';
import { NumField } from '../NumField';
import { confirmDelete, useAssets } from '../ui';
import { Icon } from '../Icon';
import { DcField } from './DcField';
import { SaveRow, TrapFields } from './TrapFields';

/**
 * Regionen der Szene auswählen und bearbeiten (nur SL): Name, Wirkung, Sichtbarkeit und die
 * Werte der Wirkung. Jede Änderung geht sofort an den Server.
 */
export function RegionForm({ scene }: { scene: Scene }) {
  const regions = scene.regions;
  const selectedId = useGame((s) => s.selectedRegionId);
  const select = useGame((s) => s.selectRegion);
  const slim = useSlimLinking();
  const count = useRef(regions.length);
  // Neu gezeichnete Region gleich zum Bearbeiten auswählen.
  useEffect(() => {
    if (regions.length > count.current) select(regions.at(-1)!.id);
    count.current = regions.length;
  }, [regions, select]);
  // Feld zu: Auswahl und Verbindungslinien der Druckplatte verschwinden von der Karte.
  useEffect(() => () => select(null), [select]);
  const region = regions.find((r) => r.id === selectedId);
  if (regions.length === 0) return <p className="flyout-note">{t('regionNone')}</p>;
  return (
    <div className="region-form">
      {!slim && (
        <select
          aria-label={t('regionPick')}
          data-testid="region-pick"
          value={region?.id ?? ''}
          onChange={(e) => select(e.target.value || null)}
        >
          <option value="">{t('regionPick')}</option>
          {regions.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name || '–'} · {t(REGION_KEY[r.effect])}
            </option>
          ))}
        </select>
      )}
      {region && <RegionFields key={region.id} scene={scene} region={region} />}
    </div>
  );
}

function RegionFields({ scene, region }: { scene: Scene; region: Region }) {
  const slim = useSlimLinking();
  const save = (patch: Partial<Region>) =>
    send({ type: 'region.save', sceneId: scene.id, region: { ...region, ...patch } });
  const setEffect = (effect: RegionEffect) =>
    save({
      effect,
      off: undefined,
      // Fallen beginnen verborgen und mit Standardwerten.
      ...(effect === 'trap' ? { trap: region.trap ?? DEFAULT_TRAP, visible: false } : {}),
      // In neue Öffnungen stürzt man; reine Ausblicke (Galerie) schaltet die SL um.
      ...(effect === 'opening' ? { fall: defaultFall(scene) } : {}),
      ...(effect === 'ledge' ? { top: region.top ?? defaultFall(scene) } : {}),
      // Druckplatten entdeckt man erst, wenn jemand darauf tritt.
      ...(effect === 'plate' ? { visible: false } : {}),
    });
  const remove = () => {
    if (!confirmDelete(region.name || t('regionDefaultName'))) return;
    send({ type: 'region.remove', sceneId: scene.id, id: region.id });
    useGame.getState().selectRegion(null);
  };
  // Ein einziger Zweig: PlateFields muss eingehängt bleiben, sonst endet das Verbinden sofort.
  return (
    <>
      {!slim && (
        <>
          <input
            key={`name:${region.name}`}
            aria-label={t('regionName')}
            placeholder={t('regionName')}
            maxLength={REGION_NAME_MAX}
            defaultValue={region.name}
            onBlur={(e) =>
              e.target.value.trim() !== region.name && save({ name: e.target.value.trim() })
            }
          />
          <select
            aria-label={t('regionEffect')}
            data-testid="region-effect"
            value={region.effect}
            onChange={(e) => setEffect(e.target.value as RegionEffect)}
          >
            {REGION_EFFECTS.map((x) => (
              <option key={x} value={x}>
                {t(REGION_KEY[x])}
              </option>
            ))}
          </select>
          <label className="flyout-check">
            <input
              type="checkbox"
              checked={region.visible}
              onChange={(e) => save({ visible: e.target.checked })}
            />
            {t('regionVisible')}
          </label>
          {(region.off || (region.effect !== 'trap' && !region.pit)) && (
            <label className="flyout-check" title={t('regionActiveHint')}>
              <input
                type="checkbox"
                data-testid="region-active"
                checked={!region.off}
                onChange={(e) => save({ off: e.target.checked ? undefined : true })}
              />
              {t('regionActive')}
            </label>
          )}
        </>
      )}
      {region.effect === 'trap' && (
        <TrapFields trap={region.trap ?? DEFAULT_TRAP} onChange={(trap) => save({ trap })} />
      )}
      {region.effect === 'teleport' && (
        <>
          <TargetSelect scene={scene} region={region} onChange={(targetId) => save({ targetId })} />
          <label className="flyout-check" title={t('regionGroupHint')}>
            <input
              type="checkbox"
              data-testid="region-group"
              checked={region.group ?? false}
              onChange={(e) => save({ group: e.target.checked })}
            />
            {t('regionGroup')}
          </label>
        </>
      )}
      {region.effect === 'sound' && <SoundFields region={region} save={save} />}
      {region.effect === 'difficult' && <p className="flyout-note">{t('regionDifficultHint')}</p>}
      {region.effect === 'opening' && (
        <>
          <OpeningNote scene={scene} />
          <FallFields scene={scene} region={region} save={save} />
        </>
      )}
      {region.effect === 'ledge' && <LedgeFields scene={scene} region={region} save={save} />}
      {region.effect === 'plate' && <PlateFields scene={scene} region={region} save={save} />}
      {!slim && (
        <button type="button" className="secondary danger-soft" onClick={remove}>
          <Icon name="trash" /> {t('regionDelete')}
        </button>
      )}
    </>
  );
}

/** Öffnung im Boden: erklärt den Blick hinab oder dass darunter noch nichts liegt. */
function OpeningNote({ scene }: { scene: Scene }) {
  const scenes = useGame((s) => s.scenes);
  const below = floorBelow(Object.values(scenes), scene);
  return (
    <p className="flyout-note" data-testid="region-opening-note">
      {below ? t('regionOpeningHint', { name: below.name }) : t('regionOpeningNone')}
    </p>
  );
}

interface FieldsProps {
  scene: Scene;
  region: Region;
  save: (p: Partial<Region>) => void;
}

/** Erhöhung: Höhe der Oberseite in Szeneneinheiten. */
function LedgeFields({ scene, region, save }: FieldsProps) {
  const label = `${t('regionLedgeTop')} (${scene.gridUnit})`;
  const shown = heightInUnits(region.top ?? 0, scene);
  return (
    <>
      <label className="flyout-check">
        {label}
        <NumField
          className="num-small"
          data-testid="region-ledge-top"
          aria-label={label}
          value={shown}
          decimal
          min={heightInUnits(LEDGE_TOP_MIN, scene)}
          max={heightInUnits(HEIGHT_MAX, scene)}
          onCommit={(v) => {
            if (v === null || v === shown) return;
            save({ top: Math.min(HEIGHT_MAX, Math.max(LEDGE_TOP_MIN, v / scene.gridDistance)) });
          }}
        />
      </label>
      <p className="flyout-note">{t('regionLedgeHint')}</p>
    </>
  );
}

/** Druckplatte: was sie umschaltet und ob sie danach ruht. */
function PlateFields({ scene, region, save }: FieldsProps) {
  const linking = useGame((s) => s.mapTool === 'plate-link');
  const slim = useSlimLinking();
  const { setMapTool } = useGame.getState();
  // Andere Region gewählt oder Feld zu: Antippen soll nichts mehr verbinden.
  useEffect(
    () => () => {
      if (useGame.getState().mapTool === 'plate-link') setMapTool('pan');
    },
    [setMapTool],
  );
  return (
    <>
      <div className="prop-field" data-testid="region-lever">
        <span>{t('leverTitle')}</span>
        {plateTargets(scene, region).map((x) => {
          const label = targetLabel(scene, x);
          return (
            <div key={`${x.kind}:${x.id}`} className="flyout-row">
              <span className="grow">{label}</span>
              <button
                type="button"
                className="icon-btn"
                aria-label={t('leverRemove', { name: label })}
                title={t('leverRemove', { name: label })}
                onClick={() => togglePlateTarget(scene, region, x)}
              >
                ×
              </button>
            </div>
          );
        })}
        <button
          type="button"
          className="secondary"
          aria-pressed={linking}
          onClick={() => setMapTool(linking ? 'pan' : 'plate-link')}
        >
          {t(linking ? 'leverDone' : 'leverLink')}
        </button>
      </div>
      {!slim && (
        <label className="flyout-check">
          <input
            type="checkbox"
            data-testid="region-plate-once"
            checked={region.once ?? false}
            onChange={(e) => save({ once: e.target.checked })}
          />
          {t('regionPlateOnce')}
        </label>
      )}
      <p className="flyout-note">{t(linking ? 'leverLinking' : 'regionPlateHint')}</p>
    </>
  );
}

/** Öffnung: stürzen Figuren hinein, und wie tief (Eingabe in Szeneneinheiten)? */
function FallFields({ scene, region, save }: FieldsProps) {
  const { fall } = region;
  const shown = heightInUnits(fall ?? 0, scene);
  return (
    <>
      <label className="flyout-check" title={t('regionFallHint')}>
        <input
          type="checkbox"
          data-testid="region-fall"
          checked={fall !== undefined}
          onChange={(e) =>
            save(
              e.target.checked ? { fall: defaultFall(scene) } : { fall: undefined, pit: undefined },
            )
          }
        />
        {t('regionFall')}
      </label>
      {fall !== undefined && <PitFields region={region} save={save} />}
      {fall !== undefined && (
        <label className="flyout-check">
          {t('regionFallHeight')} ({scene.gridUnit})
          <NumField
            className="num-small"
            data-testid="region-fall-height"
            aria-label={`${t('regionFallHeight')} (${scene.gridUnit})`}
            value={shown}
            decimal
            min={0}
            max={heightInUnits(HEIGHT_MAX, scene)}
            onCommit={(v) =>
              v !== null &&
              v !== shown &&
              save({ fall: Math.min(HEIGHT_MAX, v / scene.gridDistance) })
            }
          />
        </label>
      )}
    </>
  );
}

/** Verborgene Fallgrube: Rettungswurf am Rand und SG zum Finden. */
function PitFields({ region, save }: { region: Region; save: (p: Partial<Region>) => void }) {
  const { pit } = region;
  const set = (patch: Partial<RegionPit>) => pit && save({ pit: { ...pit, ...patch } });
  return (
    <>
      <label className="flyout-check" title={t('regionPitHint')}>
        <input
          type="checkbox"
          data-testid="region-pit"
          checked={pit !== undefined}
          // Eine Fallgrube beginnt verborgen; sichtbar ist sie offen.
          onChange={(e) =>
            save(e.target.checked ? { pit: DEFAULT_PIT, visible: false } : { pit: undefined })
          }
        />
        {t('regionPit')}
      </label>
      {pit && (
        <>
          <SaveRow ability={pit.ability} dc={pit.dc} onChange={set} />
          <DcField
            label={t('doorFindDc')}
            hint={t('regionFindHint')}
            value={pit.findDc ?? null}
            onCommit={(v) => set({ findDc: v ?? undefined })}
          />
          {region.visible && <p className="flyout-note">{t('regionPitOpen')}</p>}
        </>
      )}
    </>
  );
}

/** Ziel: Region dieser Szene, eines anderen Stockwerks (Treppe) oder einer anderen Szene (Übergang). */
function TargetSelect({
  scene,
  region,
  onChange,
}: {
  scene: Scene;
  region: Region;
  onChange: (id: string | null) => void;
}) {
  const scenes = useGame((s) => s.scenes);
  const all = Object.values(scenes);
  const floors = floorsOf(all, scene).filter((f) => f.id !== scene.id);
  const near = new Set([scene.id, ...floors.map((f) => f.id)]);
  const others = all.filter((x) => !near.has(x.id)).sort((a, b) => a.sort - b.sort);
  const groups = [
    ...floors.map((f) => ({ scene: f, label: `${floorLabel(f.level!.floor)} · ${f.name}` })),
    ...others.map((x) => ({ scene: x, label: `${t('regionTargetScene')} · ${x.name}` })),
  ].filter((g) => g.scene.regions.length > 0);
  return (
    <select
      aria-label={t('regionTarget')}
      data-testid="region-target"
      value={region.targetId ?? ''}
      onChange={(e) => onChange(e.target.value || null)}
    >
      <option value="">{t('regionTarget')}</option>
      {(scene.regions ?? [])
        .filter((r) => r.id !== region.id)
        .map((r) => (
          <option key={r.id} value={r.id}>
            {r.name || '–'}
          </option>
        ))}
      {groups.map((g) => (
        <optgroup key={g.scene.id} label={g.label}>
          {g.scene.regions.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name || '–'}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

function SoundFields({ region, save }: { region: Region; save: (p: Partial<Region>) => void }) {
  const sounds = useAssets('audio');
  return (
    <>
      <select
        aria-label={t('regionSoundFile')}
        value={region.soundId ?? ''}
        onChange={(e) => save({ soundId: e.target.value || null })}
      >
        <option value="">{t('regionSoundFile')}</option>
        {sounds.map((a) => (
          <option key={a.id} value={a.id}>
            {a.name}
          </option>
        ))}
      </select>
      <label className="flyout-check">
        {t('regionVolume')}
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          defaultValue={region.volume}
          onPointerUp={(e) => save({ volume: Number(e.currentTarget.value) })}
          onKeyUp={(e) => save({ volume: Number(e.currentTarget.value) })}
        />
      </label>
      <p className="flyout-note">{t('regionSoundHint')}</p>
    </>
  );
}
