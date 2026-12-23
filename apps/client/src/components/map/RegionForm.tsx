import { useEffect, useRef } from 'react';
import {
  DEFAULT_PIT,
  DEFAULT_TRAP,
  HEIGHT_MAX,
  REGION_EFFECTS,
  REGION_NAME_MAX,
  SAVE_ABILITIES,
  defaultFall,
  floorBelow,
  floorsOf,
  heightInUnits,
  type Region,
  type RegionEffect,
  type RegionPit,
  type RegionTrap,
  type SaveAbility,
  type Scene,
} from '@vtt/shared';
import { REGION_KEY } from '../../lib/levers';
import { send } from '../../lib/socket';
import { useGame } from '../../lib/store';
import { floorLabel } from '../../lib/floors';
import { SAVE_ABILITY_KEY } from '../../lib/save';
import { t } from '../../i18n';
import { DamageTypeSelect } from '../DamageType';
import { SpellCondition } from '../SheetSpell';
import { NumField } from '../NumField';
import { confirmDelete, useAssets } from '../ui';
import { Icon } from '../Icon';
import { DcField } from './DcField';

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
            {r.name || '–'} · {t(REGION_KEY[r.effect])}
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
      off: undefined,
      // Fallen beginnen verborgen und mit Standardwerten.
      ...(effect === 'trap' ? { trap: region.trap ?? DEFAULT_TRAP, visible: false } : {}),
      // In neue Öffnungen stürzt man; reine Ausblicke (Galerie) schaltet die SL um.
      ...(effect === 'opening' ? { fall: defaultFall(scene) } : {}),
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
      <button type="button" className="secondary danger-soft" onClick={remove}>
        <Icon name="trash" /> {t('regionDelete')}
      </button>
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

/** Öffnung: stürzen Figuren hinein, und wie tief (Eingabe in Szeneneinheiten)? */
function FallFields({
  scene,
  region,
  save,
}: {
  scene: Scene;
  region: Region;
  save: (p: Partial<Region>) => void;
}) {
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

/** Attribut und SG eines Rettungswurfs. */
function SaveRow(props: {
  ability: SaveAbility;
  dc: number;
  onChange(patch: { ability?: SaveAbility; dc?: number }): void;
}) {
  const { ability, dc, onChange } = props;
  return (
    <div className="flyout-row">
      <select
        aria-label={t('regionTrapSave')}
        value={ability}
        onChange={(e) => onChange({ ability: e.target.value as SaveAbility })}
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
          value={dc}
          min={1}
          max={40}
          onCommit={(v) => v !== null && onChange({ dc: v })}
        />
      </label>
    </div>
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

type TrapMode = 'once' | 'enter' | 'turn';
const TRAP_MODES: Record<TrapMode, Pick<RegionTrap, 'once' | 'everyTurn'>> = {
  once: { once: true, everyTurn: false },
  enter: { once: false, everyTurn: false },
  turn: { once: false, everyTurn: true },
};
const trapMode = (trap: RegionTrap): TrapMode =>
  trap.once ? 'once' : trap.everyTurn ? 'turn' : 'enter';

function TrapFields({ trap, onChange }: { trap: RegionTrap; onChange: (t: RegionTrap) => void }) {
  const set = (patch: Partial<RegionTrap>) => onChange({ ...trap, ...patch });
  return (
    <>
      <SaveRow ability={trap.ability} dc={trap.dc} onChange={set} />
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
      {trap.damage && (
        <label className="flyout-check" title={t('regionTrapAutoHint')}>
          <input
            type="checkbox"
            data-testid="region-trap-auto"
            checked={trap.auto ?? false}
            onChange={(e) => set({ auto: e.target.checked })}
          />
          {t('regionTrapAuto')}
        </label>
      )}
      <div className="flyout-row region-condition">
        <SpellCondition save={trap} set={set} name={t('regionTrap')} />
      </div>
      <select
        aria-label={t('regionTrapMode')}
        title={t('regionTrapMode')}
        data-testid="region-trap-mode"
        value={trapMode(trap)}
        onChange={(e) => set(TRAP_MODES[e.target.value as TrapMode])}
      >
        <option value="once">{t('regionTrapOnce')}</option>
        <option value="enter">{t('regionTrapEnter')}</option>
        <option value="turn">{t('regionTrapTurn')}</option>
      </select>
      <label className="flyout-check">
        <input
          type="checkbox"
          checked={trap.armed}
          onChange={(e) => set({ armed: e.target.checked })}
        />
        {t('regionTrapArmed')}
      </label>
      <DcField
        label={t('doorFindDc')}
        hint={t('regionFindHint')}
        value={trap.findDc ?? null}
        onCommit={(v) => set({ findDc: v ?? undefined })}
      />
      <DcField
        label={t('regionDisarmDc')}
        hint={t('regionDisarmHint')}
        value={trap.disarmDc ?? null}
        onCommit={(v) => set({ disarmDc: v ?? undefined })}
      />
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
