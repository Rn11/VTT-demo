import {
  blockingWalls,
  deedField,
  isPercentCheck,
  standsAt,
  type Door,
  type DoorDeed,
  type Scene,
  type Token,
} from '@vtt/shared';
import { useEffect, useMemo } from 'react';
import { t, type TextKey } from '../../i18n';
import { useDoorTool } from '../../lib/doorTool';
import { useSpectator } from '../../lib/rights';
import { send } from '../../lib/socket';
import { useGame } from '../../lib/store';
import { Icon } from '../Icon';
import { RollButtons } from '../RollButtons';

const close = () => useDoorTool.getState().set({ tryId: null });

export const wayLabel = (door: Pick<Door, 'kind'>, way: DoorDeed): TextKey => {
  if (way === 'pick') return 'deedPick';
  return door.kind === 'window' ? 'deedSmash' : 'deedForce';
};

/** Würfelt der Bogen dieser Figur dafür Prozent (ohne Vorteil/Nachteil)? */
export function usePercent(tokenId: string | null, deed: DoorDeed): boolean {
  return useGame((s) => {
    const sheetId = tokenId ? s.tokens[tokenId]?.characterId : null;
    const templateId = sheetId ? s.characters[sheetId]?.templateId : undefined;
    return !!templateId && isPercentCheck(templateId, deedField(templateId, deed));
  });
}

/** Ausgewählte eigene Figur, sonst die erste auf der Szene. */
export function useOwnToken(sceneId: string): string | null {
  return useGame((s) => {
    const own = (id: string | null) =>
      !!id && s.tokens[id]?.sceneId === sceneId && s.tokens[id].ownerPlayerId === s.me?.playerId;
    if (own(s.selectedTokenId)) return s.selectedTokenId;
    return Object.keys(s.tokens).find(own) ?? null;
  });
}

/** Verschlossene Tür oder festes Fenster: Spieler würfeln, um sie zu öffnen. */
export function DoorPanel({ scene }: { scene: Scene }) {
  const tryId = useDoorTool((s) => s.tryId);
  const isPlayer = useGame((s) => s.me?.role === 'player');
  const spectator = useSpectator();
  const tokenId = useOwnToken(scene.id);
  const percent = usePercent(tokenId, 'force');
  const door = scene.doors.find((d) => d.id === tryId);
  const done = !door || door.open;
  // Offen oder fort: Fällt sie später wieder zu, soll das Feld nicht von selbst aufgehen.
  useEffect(() => {
    if (tryId && done) close();
  }, [tryId, done]);
  if (!isPlayer || spectator || done || !door.ways?.length) return null;
  const title = t(door.kind === 'window' ? 'doorKindWindow' : 'doorLockedTitle');
  return (
    <section className="pin-panel" aria-label={title} data-testid="door-panel">
      <header className="row">
        <Icon name="door" size={16} />
        <strong className="grow">{title}</strong>
        <button
          type="button"
          className="icon-btn"
          aria-label={t('close')}
          title={t('close')}
          onClick={close}
        >
          ×
        </button>
      </header>
      {door.ways.map((way) => (
        <RollButtons
          key={way}
          label={t(wayLabel(door, way))}
          plain={percent}
          testId={`door-${way}`}
          onRoll={(advantage) =>
            send({
              type: 'door.try',
              sceneId: scene.id,
              id: door.id,
              way,
              ...(tokenId ? { tokenId } : {}),
              ...(advantage ? { advantage } : {}),
            })
          }
        />
      ))}
      <p className="flyout-note">{t('doorTryNote')}</p>
    </section>
  );
}

/** Mit der eigenen Figur nach Geheimtüren, Fallen und Fallgruben suchen. */
export function SearchControl({ tokenId }: { tokenId: string }) {
  const percent = usePercent(tokenId, 'search');
  return (
    <div className="height-control" title={t('deedSearchHint')}>
      <RollButtons
        label={t('deedSearch')}
        plain={percent}
        testId="door-search"
        onRoll={(advantage) =>
          send({ type: 'door.search', tokenId, ...(advantage ? { advantage } : {}) })
        }
      />
    </div>
  );
}

/** Gefundene Falle neben der eigenen Figur entschärfen (die nächstbeste in Reichweite). */
export function DisarmControl({ token }: { token: Token }) {
  const percent = usePercent(token.id, 'disarm');
  const scene = useGame((s) => s.scenes[token.sceneId]);
  const trap = useMemo(() => {
    if (!scene) return undefined;
    const walls = blockingWalls(scene.walls, scene.doors);
    return scene.regions.find((r) => r.disarm && standsAt(r, token, scene.gridSize, walls));
  }, [scene, token]);
  if (!scene || !trap) return null;
  return (
    <div className="height-control" title={t('deedDisarmHint')}>
      <RollButtons
        label={t('deedDisarm')}
        plain={percent}
        testId="trap-disarm"
        onRoll={(advantage) =>
          send({
            type: 'trap.disarm',
            sceneId: scene.id,
            id: trap.id,
            tokenId: token.id,
            ...(advantage ? { advantage } : {}),
          })
        }
      />
    </div>
  );
}
