import { Container, Graphics } from 'pixi.js';
import {
  boundsCenter,
  drawingBounds,
  pointBounds,
  prefabAnchor,
  prefabToken,
  type Scene,
} from '@vtt/shared';
import { send } from '../../lib/socket';
import { useGame, type GameState, type MapTool } from '../../lib/store';
import type { Point } from '../../lib/tokenGroup';
import { LassoLayer } from './LassoLayer';

const COLOR = '#ebcf86';

export const isPrefabTool = (tool: MapTool): boolean =>
  tool === 'prefab-frame' || tool === 'prefab-place';

/** Bausteine auf der Karte (nur SL): Rahmen um die Teile ziehen, fertige Vorlage setzen. */
export class PrefabTool {
  readonly root = new Container();
  private frame = new LassoLayer();
  /** Umriss der Vorlage am Zeiger. */
  private ghost = new Graphics();
  /** Gedrückt, um zu setzen: gilt erst beim Loslassen (zweiter Finger = Zoomen, nicht Setzen). */
  private aim: Point | null = null;
  private state: GameState | null = null;
  private scene: Scene | null = null;

  constructor() {
    this.root.addChild(this.frame.root, this.ghost);
    this.root.eventMode = 'none';
  }

  sync(s: GameState | null, scene: Scene | null): void {
    if (scene?.id !== this.scene?.id || s?.mapTool !== 'prefab-frame') this.frame.cancel();
    if (scene?.id !== this.scene?.id || s?.mapTool !== 'prefab-place') {
      this.aim = null;
      this.ghost.clear();
    }
    this.state = s;
    this.scene = scene;
  }

  /** true = Klick verbraucht. */
  down(p: Point, zoom: number): boolean {
    const { mapTool } = useGame.getState();
    if (mapTool === 'prefab-frame') {
      this.frame.down(p, false);
      return true;
    }
    if (mapTool !== 'prefab-place') return false;
    this.aim = p;
    this.showGhost(p, zoom);
    return true;
  }

  /** true = Bewegung verbraucht. */
  move(p: Point, zoom: number): boolean {
    if (this.frame.move(p, zoom)) return true;
    if (useGame.getState().mapTool !== 'prefab-place') return false;
    if (this.aim) this.aim = p;
    this.showGhost(p, zoom);
    return true;
  }

  private showGhost(p: Point, zoom: number): void {
    const { prefabPlaceId, prefabs } = useGame.getState();
    const box = prefabs[prefabPlaceId ?? '']?.box;
    if (!box || !this.scene) return;
    const g = this.scene.gridSize;
    const at = prefabAnchor(p, this.scene);
    this.ghost
      .clear()
      .rect(at.x + box.x * g, at.y + box.y * g, box.w * g, box.h * g)
      .fill({ color: COLOR, alpha: 0.12 })
      .stroke({ width: 1.5 / zoom, color: COLOR });
  }

  up(zoom: number): void {
    const at = this.aim;
    this.aim = null;
    if (at) this.place(at);
    else this.closeFrame(zoom);
  }

  private place(p: Point): void {
    const { prefabPlaceId, setMapTool } = useGame.getState();
    if (prefabPlaceId && this.scene)
      send({
        type: 'prefab.place',
        id: prefabPlaceId,
        sceneId: this.scene.id,
        x: Math.round(p.x),
        y: Math.round(p.y),
      });
    setMapTool('pan');
  }

  /** Rahmen loslassen: Inhalt merken, den Rest erledigt das Formular im Reiter „Szene“. */
  private closeFrame(zoom: number): void {
    const closed = this.frame.close(zoom);
    const { state: s, scene } = this;
    if (!closed || !s || !scene) return;
    const tokens = Object.values(s.tokens).filter(
      (tok) =>
        tok.sceneId === scene.id &&
        prefabToken(tok, tok.characterId ? s.characters[tok.characterId] : null),
    );
    const drawings = Object.values(s.drawings).filter((d) => d.sceneId === scene.id);
    s.setPrefabDraft({
      sceneId: scene.id,
      tokenIds: closed.hits(tokens),
      drawingIds: closed.hits(
        drawings.map((d) => ({ id: d.id, ...boundsCenter(drawingBounds(d)) })),
      ),
      propIds: closed.hits(scene.props),
      lightIds: closed.hits(scene.lights),
      regionIds: closed.hits(
        scene.regions.map((r) => ({ id: r.id, ...boundsCenter(pointBounds(r.points)) })),
      ),
    });
    s.setMapTool('pan');
  }

  cancel(): void {
    this.aim = null;
    this.ghost.clear();
    this.frame.cancel();
  }

  destroy(): void {
    this.frame.destroy();
    this.root.destroy({ children: true });
  }
}
