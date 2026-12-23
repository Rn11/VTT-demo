import { Container, Graphics, Text } from 'pixi.js';
import { plateTargets, type Region, type RegionEffect, type Scene } from '@vtt/shared';
import { targetSpot } from '../../lib/levers';

/** Farbe je Wirkung: Gelände erdig, Falle rot, Platte golden, Teleport violett, Öffnung grau, Erhöhung grün, Ton blau. */
export const REGION_COLORS: Record<RegionEffect, number> = {
  difficult: 0xb08a4e,
  trap: 0xc0392b,
  plate: 0xd9a441,
  teleport: 0x8b6cd8,
  opening: 0x9fb4c0,
  ledge: 0x6fa37a,
  sound: 0x4a90c2,
};
const FILL_ALPHA = 0.1;
const SELECTED_FILL_ALPHA = 0.22;
/** Schraffur-Abstand für schwieriges Gelände (Kartenpixel je Rasterfeld). */
const HATCH_PER_CELL = 4;
/** Kreis um ein verbundenes Ding (Anteil eines Felds). */
const LINK_DOT = 0.15;

type Point = { x: number; y: number };

/**
 * Regionen auf der Karte: dezente Fläche mit Rand, schwieriges Gelände schraffiert.
 * SL sieht alle samt Namen, Spieler nur sichtbare (Ton-Zonen ohne Sichtbarkeit bleiben unsichtbar).
 */
export class RegionLayer {
  readonly root = new Container();
  private key = '';

  constructor() {
    this.root.eventMode = 'none';
  }

  sync(scene: Scene, isGm: boolean, selectedId: string | null): void {
    const { gridSize } = scene;
    const regions = scene.regions ?? [];
    const plate = isGm ? regions.find((r) => r.id === selectedId && r.effect === 'plate') : null;
    const links = plate
      ? plateTargets(scene, plate).flatMap((x) => targetSpot(scene, x) ?? [])
      : [];
    const shown = isGm ? regions : regions.filter((r) => r.visible);
    const key = `${isGm}|${selectedId}|${gridSize}|${JSON.stringify(links)}|${shown
      .map((r) => `${r.id}:${r.effect}:${r.visible}:${r.off}:${r.name}:${r.points.join(',')}`)
      .join(';')}`;
    if (key === this.key) return;
    this.key = key;
    for (const c of this.root.removeChildren()) c.destroy({ children: true });
    for (const r of shown) this.drawRegion(r, isGm, r.id === selectedId, gridSize);
    const from = plate && targetSpot(scene, { kind: 'region', id: plate.id });
    if (from) this.drawLinks(from, links, gridSize);
  }

  /** Linien von der gewählten Druckplatte zu allem, was sie schaltet (nur SL). */
  private drawLinks(from: Point, links: readonly Point[], gridSize: number): void {
    const g = new Graphics();
    const line = { width: 2, color: REGION_COLORS.plate, alpha: 0.8 };
    for (const to of links) {
      g.moveTo(from.x, from.y).lineTo(to.x, to.y).stroke(line);
      g.circle(to.x, to.y, gridSize * LINK_DOT).stroke(line);
    }
    this.root.addChild(g);
  }

  private drawRegion(r: Region, isGm: boolean, selected: boolean, gridSize: number): void {
    const color = REGION_COLORS[r.effect];
    const g = new Graphics();
    // Verborgene Regionen (nur SL) blasser, ausgeschaltete noch mehr.
    const alpha = isGm && r.off ? 0.35 : isGm && !r.visible ? 0.6 : 1;
    g.poly(r.points, true)
      .fill({ color, alpha: (selected ? SELECTED_FILL_ALPHA : FILL_ALPHA) * alpha })
      .stroke({ color, width: selected ? 3 : 2, alpha: 0.75 * alpha });
    if (r.effect === 'difficult') this.hatch(g, r, color, gridSize, alpha);
    this.root.addChild(g);
    if (!isGm || !r.name) return;
    const label = new Text({
      text: r.name,
      style: { fontFamily: 'Inter Variable, sans-serif', fontSize: 13, fill: 0xffffff },
    });
    label.alpha = 0.85;
    label.x = Math.min(...r.points.filter((_, i) => i % 2 === 0)) + 4;
    label.y = Math.min(...r.points.filter((_, i) => i % 2 === 1)) + 2;
    this.root.addChild(label);
  }

  /** Diagonale Schraffur, auf die Form zugeschnitten. */
  private hatch(g: Graphics, r: Region, color: number, gridSize: number, alpha: number): void {
    const xs = r.points.filter((_, i) => i % 2 === 0);
    const ys = r.points.filter((_, i) => i % 2 === 1);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const step = Math.max(6, gridSize / HATCH_PER_CELL);
    const lines = new Graphics();
    for (let d = x0 - (y1 - y0); d < x1; d += step) {
      lines.moveTo(d, y1).lineTo(d + (y1 - y0), y0);
    }
    lines.stroke({ color, width: 1.5, alpha: 0.35 * alpha });
    const mask = new Graphics().poly(r.points, true).fill(0xffffff);
    lines.mask = mask;
    g.addChild(lines, mask);
  }

  clear(): void {
    this.key = '';
    for (const c of this.root.removeChildren()) c.destroy({ children: true });
  }

  destroy(): void {
    this.root.destroy({ children: true });
  }
}
