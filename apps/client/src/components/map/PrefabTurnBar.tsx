import { snapTurn, type Scene } from '@vtt/shared';
import { useGame } from '../../lib/store';
import { t } from '../../i18n';
import { Icon } from '../Icon';

/** Baustein wird gesetzt: drehen (am Handy ohne Tastatur) oder abbrechen, direkt auf der Karte. */
export function PrefabTurnBar({ scene }: { scene: Scene }) {
  const active = useGame((s) => s.mapTool === 'prefab-place');
  const turn = useGame((s) => snapTurn(s.prefabTurn, scene.gridType));
  if (!active) return null;
  const { turnPrefab, setMapTool } = useGame.getState();
  return (
    <div className="prefab-turn" role="group" aria-label={t('prefabs')} data-testid="prefab-turn">
      <button type="button" onClick={() => turnPrefab(scene.gridType)}>
        <Icon name="redo" size={16} /> {t('prefabTurn')}
      </button>
      <span role="status">{turn}°</span>
      <button type="button" className="secondary" onClick={() => setMapTool('pan')}>
        {t('cancel')}
      </button>
    </div>
  );
}
