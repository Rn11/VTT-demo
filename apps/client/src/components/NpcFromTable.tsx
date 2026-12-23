import { useState } from 'react';
import { npcNameFrom, type TableProposal } from '@vtt/shared';
import { t } from '../i18n';
import { npcTemplate } from '../lib/npc';
import { send } from '../lib/socket';
import { shownSceneId, useGame } from '../lib/store';
import { freeTokenSpot } from '../lib/tokenPlacement';
import { mapCenter } from './MapView';

/** Ausgewürfelter NSC: Bogen anlegen, auf Wunsch gleich mit Figur in der Bildmitte. */
export function NpcFromTable({ result, onDone }: { result: TableProposal; onDone: () => void }) {
  const [name, setName] = useState(() => npcNameFrom(result.text));
  const scene = useGame((s) => s.scenes[shownSceneId(s) ?? '']);
  const create = (withFigure: boolean) => {
    const { characters, tokens } = useGame.getState();
    const spot = () => {
      if (!scene) return null;
      const center = mapCenter() ?? { x: scene.mapWidth / 2, y: scene.mapHeight / 2 };
      const taken = Object.values(tokens).filter((x) => x.sceneId === scene.id);
      const { x, y } = freeTokenSpot(center, taken, scene);
      return { sceneId: scene.id, x: Math.round(x), y: Math.round(y), hidden: result.hidden };
    };
    const sent = send({
      type: 'npc.create',
      name: name.trim(),
      templateId: npcTemplate(Object.values(characters)),
      note: { label: t('npcNote'), value: result.text },
      place: withFigure ? spot() : null,
    });
    if (!sent) return;
    // Zeile abhaken; die Karte bleibt bei der SL, der Text kann ein Geheimnis nennen.
    send({ type: 'table.accept', id: result.tableId, resultId: result.resultId, hidden: true });
    onDone();
  };
  return (
    <div className="npc-from-table" role="group" aria-label={t('npcCreate')}>
      <label className="grow">
        {t('npcCreateName')}
        <input value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
      </label>
      <div className="row">
        <button
          type="button"
          className="small secondary"
          disabled={!name.trim()}
          onClick={() => create(false)}
        >
          {t('npcCreateSheet')}
        </button>
        <button
          type="button"
          className="small secondary"
          disabled={!name.trim() || !scene}
          title={t('npcCreateFigureHint')}
          onClick={() => create(true)}
        >
          {t('npcCreateFigure')}
        </button>
      </div>
    </div>
  );
}
