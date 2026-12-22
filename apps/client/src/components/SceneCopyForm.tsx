import { useState, type FormEvent } from 'react';
import type { Scene } from '@vtt/shared';
import { send } from '../lib/socket';
import { copyName, NAME_MAX } from '../lib/copyName';
import { t } from '../i18n';

/** Unter der Szenenliste: Name der Kopie und ob NSC mitkommen. */
export function SceneCopyForm({ scene, onClose }: { scene: Scene; onClose: () => void }) {
  const [name, setName] = useState(() => copyName(scene.name));
  const [npcs, setNpcs] = useState(true);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    // Ohne Verbindung bleibt das Formular mit den Eingaben offen.
    if (send({ type: 'scene.copy', id: scene.id, name: name.trim(), npcs })) onClose();
  };
  return (
    <form className="stack" aria-label={`${t('sceneCopy')}: ${scene.name}`} onSubmit={submit}>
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
