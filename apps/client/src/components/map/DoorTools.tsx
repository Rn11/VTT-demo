import { DOOR_KINDS, type Door, type DoorKind, type Scene } from '@vtt/shared';
import { useEffect } from 'react';
import { t, type TextKey } from '../../i18n';
import { clickDoor, useDoorTool } from '../../lib/doorTool';
import { send } from '../../lib/socket';
import { useWallTool } from '../../lib/wallTool';
import { Icon } from '../Icon';
import { TopField } from './WallHeight';

const KIND_LABELS: Record<DoorKind, TextKey> = {
  door: 'doorKindDoor',
  secret: 'doorKindSecret',
  window: 'doorKindWindow',
};

function DoorFields(props: {
  kind: DoorKind;
  locked: boolean;
  onChange(patch: { kind?: DoorKind; locked?: boolean }): void;
}) {
  const { kind, locked, onChange } = props;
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
      {kind === 'window' ? (
        <p className="flyout-note">{t('doorWindowNote')}</p>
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
      {kind === 'secret' && <p className="flyout-note">{t('doorSecretNote')}</p>}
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
        onChange={(patch) => send({ type: 'door.update', ...at, ...patch })}
      />
      <TopField
        scene={scene}
        top={door.top ?? null}
        onChange={(top) => send({ type: 'door.update', ...at, top })}
      />
      <div className="flyout-row">
        {door.kind !== 'window' && (
          <button type="button" className="secondary" onClick={() => clickDoor(scene.id, door)}>
            {t(actionLabel(door))}
          </button>
        )}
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
  const { kind, locked, selectedId, set } = useDoorTool();
  const { top, set: setWall } = useWallTool();
  // Werkzeug weggelegt: Auswahl aufheben.
  useEffect(() => () => useDoorTool.getState().set({ selectedId: null }), []);
  const selected = scene.doors.find((d) => d.id === selectedId);
  const last = scene.doors.at(-1);
  if (selected) return <SelectedDoor scene={scene} door={selected} />;
  return (
    <>
      <p className="flyout-note">{t('doorTitle')}</p>
      <DoorFields kind={kind} locked={locked} onChange={set} />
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
