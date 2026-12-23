import { useEffect, useRef, useState, type FormEvent } from 'react';
import { PREFAB_MAX_DRAWINGS, PREFAB_NAME_MAX, TOKEN_GROUP_MAX, type Prefab } from '@vtt/shared';
import { send } from '../lib/socket';
import { useGame, type PrefabDraft } from '../lib/store';
import { t, type TextKey } from '../i18n';
import { Icon } from './Icon';
import { PrefabLibrary } from './PrefabLibrary';
import { prefabSummary } from './prefabSummary';
import { Section, confirmDelete } from './ui';

const PARTS = [
  { key: 'tokenIds', label: 'prefabTokens' },
  { key: 'drawingIds', label: 'prefabDrawings' },
  { key: 'regionIds', label: 'prefabRegions' },
  { key: 'propIds', label: 'prefabProps' },
  { key: 'lightIds', label: 'prefabLights' },
  { key: 'walls', label: 'prefabWalls' },
  { key: 'doorIds', label: 'prefabDoors' },
  { key: 'pinIds', label: 'prefabPins' },
  { key: 'lootIds', label: 'prefabLoot' },
] as const satisfies readonly { key: keyof PrefabDraft; label: TextKey }[];
type PartKey = (typeof PARTS)[number]['key'];

/** Am Handy liegt die Karte über dem Reiter: zum Zeichnen und Setzen ins Bild holen. */
const showMap = () => document.querySelector('.map-canvas')?.scrollIntoView({ block: 'nearest' });

/** Rahmen aufgezogen: Teile abwählen, benennen, speichern. */
function DraftForm({ draft }: { draft: PrefabDraft }) {
  const count = useGame((s) => Object.keys(s.prefabs).length);
  const setDraft = useGame((s) => s.setPrefabDraft);
  const [name, setName] = useState(() => t('prefabDefaultName', { n: count + 1 }));
  const [off, setOff] = useState<readonly PartKey[]>([]);
  const input = useRef<HTMLInputElement>(null);
  // Am Handy liegt das Formular unter der Karte: hinscrollen und gleich benennen lassen.
  useEffect(() => {
    input.current?.scrollIntoView({ block: 'nearest' });
    input.current?.select();
  }, []);
  const ids = <K extends PartKey>(key: K): PrefabDraft[K] | [] =>
    off.includes(key) ? [] : draft[key];
  const present = PARTS.filter(({ key }) => draft[key].length > 0);
  if (present.length === 0)
    return (
      <p className="hint" role="status">
        {t('prefabNothing')}
      </p>
    );
  const tooMany =
    ids('tokenIds').length > TOKEN_GROUP_MAX || ids('drawingIds').length > PREFAB_MAX_DRAWINGS;
  const empty = present.every(({ key }) => off.includes(key));
  const save = (e: FormEvent) => {
    e.preventDefault();
    if (tooMany || empty || !name.trim()) return;
    const sent = send({
      type: 'prefab.create',
      sceneId: draft.sceneId,
      name: name.trim(),
      tokenIds: ids('tokenIds'),
      drawingIds: ids('drawingIds'),
      regionIds: ids('regionIds'),
      propIds: ids('propIds'),
      lightIds: ids('lightIds'),
      walls: ids('walls'),
      doorIds: ids('doorIds'),
      pinIds: ids('pinIds'),
      lootIds: ids('lootIds'),
    });
    if (sent) setDraft(null);
  };
  return (
    <form className="stack prefab-form" data-testid="prefab-form" onSubmit={save}>
      <input
        ref={input}
        value={name}
        maxLength={PREFAB_NAME_MAX}
        aria-label={t('prefabName')}
        onChange={(e) => setName(e.target.value)}
      />
      <div className="row wrap">
        {present.map(({ key, label }) => (
          <label key={key} className="check">
            <input
              type="checkbox"
              checked={!off.includes(key)}
              onChange={(e) =>
                setOff(e.target.checked ? off.filter((k) => k !== key) : [...off, key])
              }
            />
            {t(label, { n: draft[key].length })}
          </label>
        ))}
      </div>
      {tooMany && (
        <p className="hint" role="alert">
          {t('prefabTooMany', { tokens: TOKEN_GROUP_MAX, drawings: PREFAB_MAX_DRAWINGS })}
        </p>
      )}
      <div className="row end">
        <button type="button" className="secondary" onClick={() => setDraft(null)}>
          {t('cancel')}
        </button>
        <button type="submit" disabled={tooMany || empty || !name.trim()}>
          {t('save')}
        </button>
      </div>
    </form>
  );
}

function PrefabRow({ prefab }: { prefab: Prefab }) {
  const placing = useGame((s) => s.prefabPlaceId === prefab.id);
  const { placePrefab, setMapTool } = useGame.getState();
  return (
    <li className="encounter" data-testid="prefab">
      <div className="row">
        <input
          className="grow"
          key={prefab.name}
          defaultValue={prefab.name}
          maxLength={PREFAB_NAME_MAX}
          aria-label={t('prefabName')}
          onBlur={(e) => {
            const name = e.target.value.trim();
            if (!name) e.target.value = prefab.name;
            else if (name !== prefab.name) send({ type: 'prefab.rename', id: prefab.id, name });
          }}
        />
        <button
          type="button"
          className="small"
          aria-pressed={placing}
          onClick={() => {
            if (placing) return setMapTool('pan');
            placePrefab(prefab.id);
            showMap();
          }}
        >
          <Icon name="pin" /> {t(placing ? 'cancel' : 'prefabPlace')}
        </button>
        <button
          type="button"
          className="icon"
          title={t('delete')}
          aria-label={t('delete')}
          onClick={() =>
            confirmDelete(prefab.name) && send({ type: 'prefab.delete', id: prefab.id })
          }
        >
          <Icon name="trash" />
        </button>
      </div>
      <span className="muted small">{prefabSummary(prefab)}</span>
    </li>
  );
}

/** SL: Bausteine des Abenteuers speichern und in die angezeigte Szene setzen. */
export function PrefabsPanel() {
  const prefabs = useGame((s) => s.prefabs);
  const framing = useGame((s) => s.mapTool === 'prefab-frame');
  const placing = useGame((s) => s.mapTool === 'prefab-place');
  const setTool = useGame((s) => s.setMapTool);
  const draft = useGame((s) => (s.prefabDraft?.sceneId === s.viewSceneId ? s.prefabDraft : null));
  const list = Object.values(prefabs).sort((a, b) => a.name.localeCompare(b.name));
  const start = () => {
    useGame.getState().setPrefabDraft(null);
    setTool(framing ? 'pan' : 'prefab-frame');
    if (!framing) showMap();
  };
  return (
    <Section
      title={t('prefabs')}
      actions={
        <button type="button" className="secondary" aria-pressed={framing} onClick={start}>
          {framing ? t('cancel') : `+ ${t('prefabNew')}`}
        </button>
      }
    >
      {framing && <p className="hint">{t('prefabFrameHint')}</p>}
      {placing && <p className="hint">{t('prefabPlaceHint')}</p>}
      {draft && <DraftForm key={JSON.stringify(draft)} draft={draft} />}
      {list.length === 0 && !draft && !framing && <p className="empty">{t('prefabEmptyList')}</p>}
      <ul className="encounters">
        {list.map((p) => (
          <PrefabRow key={p.id} prefab={p} />
        ))}
      </ul>
      <PrefabLibrary />
    </Section>
  );
}
