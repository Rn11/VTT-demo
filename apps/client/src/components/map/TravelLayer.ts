import { Container, Graphics } from 'pixi.js';
import {
  cellAt,
  cellCenter,
  cellCorners,
  cellSpec,
  parseCellKey,
  planTravel,
  type Scene,
} from '@vtt/shared';
import { TERRAIN_COLORS, travelGroup, useTravelTool } from '../../lib/travel';
import type { GameState } from '../../lib/store';

const TERRAIN_ALPHA = 0.45;
const ROUTE = '#ebcf86';

/** Überlandkarte für die SL: Gelände als Farbflächen und der Weg zum gewählten Ziel. */
export class TravelLayer {
  readonly root = new Container();
  private terrain = new Graphics();
  private route = new Graphics();
  private drawn = '';
  private cells: unknown = null;

  constructor() {
    this.root.addChild(this.terrain, this.route);
    this.root.eventMode = 'none';
  }

  sync(s: GameState | null, scene: Scene | null): void {
    const { open, target } = useTravelTool.getState();
    const on = !!scene && open && s?.me?.role === 'gm';
    this.root.visible = on;
    if (!on) return;
    this.drawTerrain(scene);
    this.route.clear();
    if (target?.sceneId === scene.id) this.drawRoute(s, scene, target);
  }

  private drawTerrain(scene: Scene): void {
    const spec = cellSpec(scene);
    const key = `${scene.id}|${JSON.stringify(spec)}`;
    const cells = scene.travel?.cells;
    if (key === this.drawn && cells === this.cells) return;
    this.drawn = key;
    this.cells = cells;
    this.terrain.clear();
    for (const [at, terrain] of Object.entries(cells ?? {})) {
      const cell = parseCellKey(at);
      if (!cell) continue;
      this.terrain
        .poly(cellCorners(cellCenter(cell, spec), spec), true)
        .fill({ color: TERRAIN_COLORS[terrain], alpha: TERRAIN_ALPHA });
    }
  }

  private drawRoute(s: GameState, scene: Scene, target: { x: number; y: number }): void {
    const [lead] = travelGroup(s, scene);
    const spec = cellSpec(scene);
    const goal = cellCenter(cellAt(target, spec), spec);
    const width = Math.max(2, scene.gridSize / 20);
    this.route.poly(cellCorners(goal, spec), true).stroke({ width, color: ROUTE });
    if (!lead) return;
    const way = planTravel(scene, lead, target).map((l) => cellCenter(l.cell, spec));
    this.route.moveTo(lead.x, lead.y);
    for (const p of way) this.route.lineTo(p.x, p.y);
    this.route.stroke({ width, color: ROUTE, alpha: 0.9 });
  }

  destroy(): void {
    this.root.destroy({ children: true });
  }
}
