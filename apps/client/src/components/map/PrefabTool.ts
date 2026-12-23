import { Container, Graphics } from 'pixi.js';
import {
  boundsCenter,
  drawingBounds,
  pointBounds,
  prefabAnchor,
  prefabToken,
  snapTurn,
  turnPoint,
  turnedCorners,
  wallLine,
  type Scene,
} from '@vtt/shared';
import { send } from '../../lib/socket';
import { useGame, type GameState, type MapTool } from '../../lib/store';
import type { Point } from '../../lib/tokenGroup';
import { LassoLayer } from './LassoLayer';

const COLOR = '#ebcf86';
/** Pfeil an der Oberkante des Umrisses (Felder): zeigt, wie herum der Baustein liegt. */
const ARROW = 0.4;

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
  /** Zuletzt gezeigter Umriss; ohne Maus (Handy) steht er zuerst in der Bildmitte. */
  private hover: Point | null = null;
  private drawn = '';
  private state: GameState | null = null;
  private scene: Scene | null = null;

  constructor() {
    this.root.addChild(this.frame.root, this.ghost);
    this.root.eventMode = 'none';
  }

  /** `center`: Mitte des sichtbaren Kartenteils. */
  sync(s: GameState | null, scene: Scene | null, center: Point, zoom: number): void {
    if (scene?.id !== this.scene?.id || s?.mapTool !== 'prefab-frame') this.frame.cancel();
    if (scene?.id !== this.scene?.id || s?.mapTool !== 'prefab-place') {
      this.aim = null;
      this.hideGhost();
    }
    this.state = s;
    this.scene = scene;
    const ghost = s?.mapTool === 'prefab-place' ? `${s.prefabPlaceId}/${s.prefabTurn}` : '';
    if (ghost && ghost !== this.drawn) this.showGhost(this.hover ?? center, zoom);
    this.drawn = ghost;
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

  /** Taste R bzw. Knopf: einen Schritt weiterdrehen. */
  turn(): void {
    const { mapTool, turnPrefab } = useGame.getState();
    if (mapTool === 'prefab-place' && this.scene) turnPrefab(this.scene.gridType);
  }

  private hideGhost(): void {
    this.hover = null;
    this.drawn = '';
    this.ghost.clear();
  }

  private showGhost(p: Point, zoom: number): void {
    this.hover = { x: p.x, y: p.y };
    const { prefabPlaceId, prefabs, prefabTurn } = useGame.getState();
    const box = prefabs[prefabPlaceId ?? '']?.box;
    if (!box || !this.scene) return;
    const g = this.scene.gridSize;
    const turn = snapTurn(prefabTurn, this.scene.gridType);
    const at = prefabAnchor(p, this.scene);
    const px = (q: Point): Point => ({ x: at.x + q.x * g, y: at.y + q.y * g });
    const top = { x: box.x + box.w / 2, y: box.y };
    const arrow = [
      { x: top.x - ARROW, y: top.y },
      { x: top.x, y: top.y - ARROW },
      { x: top.x + ARROW, y: top.y },
    ].map((q) => px(turnPoint(q, turn)));
    this.ghost
      .clear()
      .poly(turnedCorners(box, turn).map(px))
      .fill({ color: COLOR, alpha: 0.12 })
      .stroke({ width: 1.5 / zoom, color: COLOR })
      .poly(arrow)
      .fill({ color: COLOR, alpha: 0.8 });
  }

  up(zoom: number): void {
    const at = this.aim;
    this.aim = null;
    if (at) this.place(at);
    else this.closeFrame(zoom);
  }

  private place(p: Point): void {
    const { prefabPlaceId, prefabTurn, setMapTool } = useGame.getState();
    if (prefabPlaceId && this.scene)
      send({
        type: 'prefab.place',
        id: prefabPlaceId,
        sceneId: this.scene.id,
        x: Math.round(p.x),
        y: Math.round(p.y),
        turn: prefabTurn,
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
    // Wände haben keine ID: über ihre Nummer in der Szene wiederfinden.
    const middle = (id: string, line: readonly number[]) => ({
      id,
      ...boundsCenter(pointBounds(line)),
    });
    const lines = scene.walls.map(wallLine);
    s.setPrefabDraft({
      sceneId: scene.id,
      tokenIds: closed.hits(tokens),
      drawingIds: closed.hits(
        drawings.map((d) => ({ id: d.id, ...boundsCenter(drawingBounds(d)) })),
      ),
      propIds: closed.hits(scene.props),
      lightIds: closed.hits(scene.lights),
      walls: closed.hits(lines.map((w, i) => middle(String(i), w))).map((i) => lines[Number(i)]!),
      doorIds: closed.hits(scene.doors.map((d) => middle(d.id, [d.x1, d.y1, d.x2, d.y2]))),
      pinIds: closed.hits(scene.pins),
      lootIds: closed.hits(scene.loot),
      regionIds: closed.hits(
        scene.regions.map((r) => ({ id: r.id, ...boundsCenter(pointBounds(r.points)) })),
      ),
    });
    s.setMapTool('pan');
  }

  cancel(): void {
    this.aim = null;
    this.hideGhost();
    this.frame.cancel();
  }

  destroy(): void {
    this.frame.destroy();
    this.root.destroy({ children: true });
  }
}
