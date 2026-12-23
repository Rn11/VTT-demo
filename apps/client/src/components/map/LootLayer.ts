import { Graphics, type Container } from 'pixi.js';
import { lootIsEmpty, type LootPile } from '@vtt/shared';
import { MarkerLayer } from './MarkerLayer';
import { markerLabel, markerText } from './markerText';

const DARK = 0x1a140d;
const GOLD = 0xd4a640;
const WOOD = 0x7a4f2a;
const WOOD_LIGHT = 0x96683a;
const CLOTH = 0x9a7b4f;
const BONE = 0xe4dcc8;

/** Truhe: offen mit hochgeklapptem Deckel und (falls gefüllt) Gold darin. */
function chest(g: Graphics, r: number, opened: boolean, full: boolean, edge: Edge): void {
  const w = r * 1.15;
  if (opened) {
    g.roundRect(-w, -r * 1.35, w * 2, r * 0.75, r * 0.3)
      .fill(WOOD)
      .stroke(edge);
    g.rect(-w * 0.92, -r * 0.65, w * 1.84, r * 0.4).fill(DARK);
    if (full)
      for (const [x, y] of [
        [-0.55, -0.4],
        [0, -0.5],
        [0.55, -0.4],
      ] as const)
        g.circle(x * w, y * r, r * 0.27).fill(GOLD);
  } else {
    g.roundRect(-w, -r * 0.95, w * 2, r * 0.9, r * 0.4)
      .fill(WOOD_LIGHT)
      .stroke(edge);
  }
  g.rect(-w, -r * 0.3, w * 2, r * 1.05)
    .fill(WOOD)
    .stroke(edge);
  g.rect(-r * 0.18, -r * 0.42, r * 0.36, r * 0.46)
    .fill(GOLD)
    .stroke({ color: DARK, width: 1 });
}

/** Sack: zugebunden, offen mit Münzen am Rand. */
function sack(g: Graphics, r: number, opened: boolean, full: boolean, edge: Edge): void {
  g.ellipse(0, r * 0.05, r * 0.95, r * 0.8)
    .fill(CLOTH)
    .stroke(edge);
  g.moveTo(-r * 0.45, -r * 0.65)
    .lineTo(-r * 0.6, -r * 1.2)
    .lineTo(r * 0.6, -r * 1.2)
    .lineTo(r * 0.45, -r * 0.65)
    .closePath()
    .fill(CLOTH)
    .stroke(edge);
  if (!opened) g.rect(-r * 0.5, -r * 0.8, r, r * 0.2).fill(GOLD);
  else if (full)
    g.circle(-r * 0.25, -r * 1.2, r * 0.25)
      .fill(GOLD)
      .circle(r * 0.25, -r * 1.2, r * 0.25)
      .fill(GOLD);
}

/** Besiegter: Schädel; mit Beute eine Münze daneben. */
function body(g: Graphics, r: number, opened: boolean, full: boolean, edge: Edge): void {
  g.roundRect(-r * 0.45, -r * 0.05, r * 0.9, r * 0.7, r * 0.15)
    .fill(BONE)
    .stroke(edge);
  g.circle(0, -r * 0.4, r * 0.8)
    .fill(BONE)
    .stroke(edge);
  g.circle(-r * 0.3, -r * 0.35, r * 0.2).fill(DARK);
  g.circle(r * 0.3, -r * 0.35, r * 0.2).fill(DARK);
  if (opened && full)
    g.circle(r * 0.75, r * 0.45, r * 0.32)
      .fill(GOLD)
      .stroke({ color: DARK, width: 1 });
}

interface Edge {
  color: number;
  width: number;
}
const DRAW = { chest, sack, body };

/** Beute auf der Karte: verborgene (nur SL) und leere blasser, verschlossene mit Schloss. */
export class LootLayer extends MarkerLayer<LootPile> {
  protected override readonly iconY = -0.3;

  protected look(p: LootPile): string {
    return `${p.icon}:${p.state}:${lootIsEmpty(p)}:${p.title}`;
  }

  protected paint(c: Container, p: LootPile, isGm: boolean, open: boolean, r: number): void {
    const opened = p.state === 'open';
    const empty = opened && lootIsEmpty(p);
    c.alpha = (isGm && p.state === 'hidden') || empty ? 0.55 : 1;
    const g = new Graphics().ellipse(0, r * 0.75, r * 1.2, r * 0.3).fill({
      color: 0x000000,
      alpha: 0.35,
    });
    const edge = { color: open ? 0xf3d27a : DARK, width: open ? 3 : 1.5 };
    DRAW[p.icon](g, r, opened, !empty, edge);
    c.addChild(g);
    if (isGm && p.state === 'hidden') {
      const mark = markerText('?', r);
      mark.anchor.set(0.5);
      mark.position.set(r * 1.1, -r);
      c.addChild(mark);
    }
    if (p.title) c.addChild(markerLabel(p.title, r * 1.25, 0));
  }
}
