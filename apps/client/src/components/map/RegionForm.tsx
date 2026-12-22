import { useEffect, useRef } from 'react';
import {
  DEFAULT_TRAP,
  REGION_EFFECTS,
  REGION_NAME_MAX,
  SAVE_ABILITIES,
  floorsOf,
  type Region,
  type RegionEffect,
  type RegionTrap,
  type SaveAbility,
  type Scene,
} from '@vtt/shared';
import { send } from '../../lib/socket';
import { useGame } from '../../lib/store';
import { floorLabel } from '../../lib/floors';
import { SAVE_ABILITY_KEY } from '../../lib/save';
import { t, type TextKey } from '../../i18n';
import { DamageTypeSelect } from '../DamageType';
import { NumField } from '../NumField';
import { confirmDelete, useAssets } from '../ui';
import { Icon } from '../Icon';

const EFFECT_KEY: Record<RegionEffect, TextKey> = {
  difficult: 'regionDifficult',
  trap: 'regionTrap',
  teleport: 'regionTeleport',
  sound: 'regionSound',
};

/**
 * Regionen der Szene auswählen und bearbeiten (nur SL): Name, Wirkung, Sichtbarkeit und die
 * Werte der Wirkung. Jede Änderung geht sofort an den Server.
 */
export function RegionForm({ scene }: { scene: Scene }) {
  const regions = scene.regions;
  const selectedId = useGame((s) => s.selectedRegionId);
  const select = useGame((s) => s.selectRegion);
  const count = useRef(regions.length);
  // Neu gezeichnete Region gleich zum Bearbeiten auswählen.
  useEffect(() => {
    if (regions.length > count.current) select(regions.at(-1)!.id);
    count.current = regions.length;
  }, [regions, select]);
  const region = regions.find((r) => r.id === selectedId);
  if (regions.length === 0) return <p className="flyout-note">{t('regionNone')}</p>;
  return (
    <div className="region-form">
      <select
        aria-label={t('regionPick')}
        data-testid="region-pick"
        value={region?.id ?? ''}
        onChange={(e) => select(e.target.value || null)}
      >
        <option value="">{t('regionPick')}</option>
        {regions.map((r) => (
          <option key={r.id} value={r.id}>
            {r.name || '–'} · {t(EFFECT_KEY[r.effect])}
          </option>
        ))}
      </select>
      {region && <RegionFields key={region.id} scene={scene} region={region} />}
    </div>
  );
}

function RegionFields({ scene, region }: { scene: Scene; region: Region }) {
  const save = (patch: Partial<Region>) =>
    send({ type: 'region.save', sceneId: scene.id, region: { ...region, ...patch } });
  const setEffect = (effect: RegionEffect) =>
    save({
      effect,
      // Fallen beginnen verborgen und mit Standardwerten.
      ...(effect === 'trap' ? { trap: region.trap ?? DEFAULT_TRAP, visible: false } : {}),
    });
  const remove = () => {
    if (!confirmDelete(region.name || t('regionDefaultName'))) return;
    send({ type: 'region.remove', sceneId: scene.id, id: region.id });
    useGame.getState().selectRegion(null);
  };
  return (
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
            {t(EFFECT_KEY[x])}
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
      {region.effect === 'trap' && (
        <TrapFields trap={region.trap ?? DEFAULT_TRAP} onChange={(trap) => save({ trap })} />
      )}
      {region.effect === 'teleport' && (
        <TargetSelect scene={scene} region={region} onChange={(targetId) => save({ targetId })} />
      )}
      {region.effect === 'sound' && <SoundFields region={region} save={save} />}
      {region.effect === 'difficult' && <p className="flyout-note">{t('regionDifficultHint')}</p>}
      <button type="button" className="secondary danger-soft" onClick={remove}>
        <Icon name="trash" /> {t('regionDelete')}
      </button>
    </>
  );
}

/** Ziel eines Teleports: Region dieser Szene oder eines anderen Stockwerks (Treppe). */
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
  const floors = floorsOf(Object.values(scenes), scene).filter((f) => f.id !== scene.id);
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
      {floors
        .filter((f) => f.regions.length > 0)
        .map((f) => (
          <optgroup key={f.id} label={`${floorLabel(f.level!.floor)} · ${f.name}`}>
            {f.regions.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name || '–'}
              </option>
            ))}
          </optgroup>
        ))}
    </select>
  );
}

function TrapFields({ trap, onChange }: { trap: RegionTrap; onChange: (t: RegionTrap) => void }) {
  const set = (patch: Partial<RegionTrap>) => onChange({ ...trap, ...patch });
  return (
    <>
      <div className="flyout-row">
        <select
          aria-label={t('regionTrapSave')}
          value={trap.ability}
          onChange={(e) => set({ ability: e.target.value as SaveAbility })}
        >
          {SAVE_ABILITIES.map((a) => (
            <option key={a} value={a}>
              {t(SAVE_ABILITY_KEY[a])}
            </option>
          ))}
        </select>
        <label className="flyout-check">
          {t('regionTrapDc')}
          <NumField
            className="num-small"
            aria-label={t('regionTrapDc')}
            value={trap.dc}
            min={1}
            max={40}
            onCommit={(v) => v !== null && set({ dc: v })}
          />
        </label>
      </div>
      <div className="flyout-row">
        <input
          key={`dmg:${trap.damage}`}
          className="num-small"
          aria-label={t('regionTrapDamage')}
          placeholder={t('regionTrapDamage')}
          defaultValue={trap.damage}
          maxLength={60}
          onBlur={(e) =>
            e.target.value.trim() !== trap.damage && set({ damage: e.target.value.trim() })
          }
        />
        <DamageTypeSelect
          value={trap.damageType ?? undefined}
          label={t('regionTrap')}
          onChange={(damageType) => set({ damageType: damageType ?? null })}
        />
      </div>
      <label className="flyout-check">
        <input
          type="checkbox"
          checked={trap.half}
          onChange={(e) => set({ half: e.target.checked })}
        />
        {t('regionTrapHalf')}
      </label>
      <label className="flyout-check">
        <input
          type="checkbox"
          checked={trap.once}
          onChange={(e) => set({ once: e.target.checked })}
        />
        {t('regionTrapOnce')}
      </label>
      <label className="flyout-check">
        <input
          type="checkbox"
          checked={trap.armed}
          onChange={(e) => set({ armed: e.target.checked })}
        />
        {t('regionTrapArmed')}
      </label>
    </>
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
