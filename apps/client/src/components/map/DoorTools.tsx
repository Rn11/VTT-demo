import {
  DOOR_KINDS,
  DOOR_MAX_DC,
  type Door,
  type DoorKind,
  type DoorSettings,
  type Scene,
} from '@vtt/shared';
import { useEffect } from 'react';
import { t, type TextKey } from '../../i18n';
import { clickDoor, useDoorTool } from '../../lib/doorTool';
import { send } from '../../lib/socket';
import { useWallTool } from '../../lib/wallTool';
import { Icon } from '../Icon';
import { NumField } from '../NumField';
import { TopField } from './WallHeight';

const KIND_LABELS: Record<DoorKind, TextKey> = {
  door: 'doorKindDoor',
  secret: 'doorKindSecret',
  window: 'doorKindWindow',
};

/** SG für einen Versuch der Spieler; leer = geht nicht. */
function DcField(props: {
  label: string;
  value: number | null;
  onCommit(dc: number | null): void;
}) {
  const { label, value, onCommit } = props;
  return (
    <label className="flyout-check" title={t('doorDcHint')}>
      {label}
      <NumField
        className="num-small"
        aria-label={label}
        placeholder="–"
        value={value}
        nullable
        min={1}
        max={DOOR_MAX_DC}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        onCommit={(v) => v !== value && onCommit(v)}
      />
    </label>
  );
}

function DoorFields(props: {
  kind: DoorKind;
  locked: boolean;
  settings: DoorSettings;
  onChange(patch: { kind?: DoorKind; locked?: boolean }): void;
  onSettings(patch: DoorSettings): void;
}) {
  const { kind, locked, settings, onChange, onSettings } = props;
  const isWindow = kind === 'window';
  const dc = (key: 'pickDc' | 'forceDc' | 'findDc', label: TextKey) => (
    <DcField
      label={t(label)}
      value={settings[key] ?? null}
      onCommit={(v) => onSettings({ [key]: v })}
    />
  );
  return (
    <>
      <label className="flyout-check">
        {t('doorKind')}
        <select
          aria-label={t('doorKind')}
          value={kind}
          onChange={(e) => onChange({ kind: e.target.value as DoorKind })}
        >
          {DOOR_KINDS.map((k) => (
            <option key={k} value={k}>
              {t(KIND_LABELS[k])}
            </option>
          ))}
        </select>
      </label>
      {isWindow ? (
        <>
          <p className="flyout-note">{t('doorWindowNote')}</p>
          <label className="flyout-check">
            <input
              type="checkbox"
              checked={settings.opens ?? false}
              onChange={(e) => onSettings({ opens: e.target.checked })}
            />
            {t('doorOpens')}
          </label>
        </>
      ) : (
        <label className="flyout-check">
          <input
            type="checkbox"
            checked={locked}
            onChange={(e) => onChange({ locked: e.target.checked })}
          />
          {t('doorLocked')}
        </label>
      )}
      {!isWindow && locked && dc('pickDc', 'doorPickDc')}
      {(isWindow || locked) && dc('forceDc', isWindow ? 'doorSmashDc' : 'doorForceDc')}
      {kind === 'secret' && (
        <>
          {dc('findDc', 'doorFindDc')}
          <p className="flyout-note">{t('doorSecretNote')}</p>
        </>
      )}
    </>
  );
}

function actionLabel(door: Door): TextKey {
  if (door.kind === 'secret') return 'doorReveal';
  return door.open ? 'doorClose' : 'doorOpen';
}

function SelectedDoor({ scene, door }: { scene: Scene; door: Door }) {
  const at = { sceneId: scene.id, id: door.id };
  return (
    <>
      <p className="flyout-title">{t('doorSelected')}</p>
      <DoorFields
        kind={door.kind ?? 'door'}
        locked={door.locked ?? false}
        settings={door}
        onChange={(patch) => send({ type: 'door.update', ...at, ...patch })}
        onSettings={(patch) => send({ type: 'door.update', ...at, ...patch })}
      />
      <TopField
        scene={scene}
        top={door.top ?? null}
        onChange={(top) => send({ type: 'door.update', ...at, top })}
      />
      <div className="flyout-row">
        <button type="button" className="secondary" onClick={() => clickDoor(scene.id, door)}>
          {t(actionLabel(door))}
        </button>
        <button
          type="button"
          className="secondary danger-soft"
          onClick={() => send({ type: 'walls.update', sceneId: scene.id, removeDoor: door.id })}
        >
          <Icon name="trash" /> {t('doorRemove')}
        </button>
      </div>
    </>
  );
}

/** Tür-Werkzeug der SL: Art der nächsten Tür oder Einstellungen der angeklickten. */
export function DoorTools({ scene }: { scene: Scene }) {
  const { kind, locked, settings, selectedId, set } = useDoorTool();
  const { top, set: setWall } = useWallTool();
  // Werkzeug weggelegt: Auswahl aufheben.
  useEffect(() => () => useDoorTool.getState().set({ selectedId: null }), []);
  const selected = scene.doors.find((d) => d.id === selectedId);
  const last = scene.doors.at(-1);
  if (selected) return <SelectedDoor scene={scene} door={selected} />;
  return (
    <>
      <p className="flyout-note">{t('doorTitle')}</p>
      <DoorFields
        kind={kind}
        locked={locked}
        settings={settings}
        onChange={set}
        onSettings={(patch) => set({ settings: { ...settings, ...patch } })}
      />
      <TopField scene={scene} top={top} onChange={(next) => setWall({ top: next })} />
      {last && (
        <button
          type="button"
          className="secondary"
          onClick={() => send({ type: 'walls.update', sceneId: scene.id, removeDoor: last.id })}
        >
          <Icon name="undo" /> {t('doorUndo')}
        </button>
      )}
    </>
  );
}
