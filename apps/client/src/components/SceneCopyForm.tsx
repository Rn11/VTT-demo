import { useState, type FormEvent } from 'react';
import { floorsOf, type Scene } from '@vtt/shared';
import { send } from '../lib/socket';
import { copyName, floorCopyNames, NAME_MAX } from '../lib/copyName';
import { useGame } from '../lib/store';
import { t } from '../i18n';

/** Unter der Szenenliste: Name der Kopie, ob NSC mitkommen und ob das ganze Gebäude kopiert wird. */
export function SceneCopyForm({ scene, onClose }: { scene: Scene; onClose: () => void }) {
  const [name, setName] = useState(() => copyName(scene.name));
  const [npcs, setNpcs] = useState(true);
  const [whole, setWhole] = useState(false);
  const scenes = useGame((s) => s.scenes);
  const floors = floorsOf(Object.values(scenes), scene);
  const building = whole && floors.length > 1;
  // Ein Gebäude heißt wie sein Erdgeschoss.
  const ground = floors.find((f) => f.level?.floor === 0) ?? floors.at(-1) ?? scene;
  const toggleWhole = (on: boolean) => {
    setWhole(on);
    setName(copyName(on ? ground.name : scene.name));
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    // Ohne Verbindung bleibt das Formular mit den Eingaben offen.
    const copy = { type: 'scene.copy', name: name.trim(), npcs } as const;
    const sent = building
      ? send({ ...copy, id: ground.id, floors: floorCopyNames(floors, ground, name.trim()) })
      : send({ ...copy, id: scene.id });
    if (sent) onClose();
  };
  return (
    <form
      className="stack scene-copy"
      aria-label={`${t('sceneCopy')}: ${scene.name}`}
      onSubmit={submit}
    >
      <strong>
        {t('sceneCopy')}: {scene.name}
      </strong>
      <input
        aria-label={t('sceneName')}
        value={name}
        onChange={(e) => setName(e.target.value)}
        maxLength={NAME_MAX}
        autoFocus
        required
      />
      {floors.length > 1 && (
        <label className="check">
          <input type="checkbox" checked={whole} onChange={(e) => toggleWhole(e.target.checked)} />{' '}
          {t('sceneCopyBuilding', { n: floors.length })}
        </label>
      )}
      <label className="check">
        <input type="checkbox" checked={npcs} onChange={(e) => setNpcs(e.target.checked)} />{' '}
        {t('sceneCopyNpcs')}
      </label>
      <p className="muted small">{t('sceneCopyHint')}</p>
      <div className="row end">
        <button type="button" className="secondary" onClick={onClose}>
          {t('cancel')}
        </button>
        <button type="submit">{t('copy')}</button>
      </div>
    </form>
  );
}
