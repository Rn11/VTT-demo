import 'pixi.js/events';
import { Container, EventBoundary, Graphics, updateRenderGroupTransforms } from 'pixi.js';
import { describe, expect, it, vi } from 'vitest';
import { MarkerLayer, type Marker } from '../src/components/map/MarkerLayer';

interface Item extends Marker {
  title: string;
}
class TestLayer extends MarkerLayer<Item> {
  protected look(p: Item): string {
    return p.title;
  }
  protected paint(view: Container): void {
    view.addChild(new Graphics().circle(0, 0, 30).fill(0xffffff));
  }
}

function setup(covered?: (x: number, y: number) => boolean, Layer = TestLayer) {
  const stage = new Container();
  stage.enableRenderGroup();
  const layer = new Layer({ open: vi.fn(), move: vi.fn(), covered });
  stage.addChild(layer.root);
  const sync = (title: string, x = 100) =>
    layer.sync([{ id: 'a', x, y: 100, title }], true, null, 50);
  /** Was sonst das nächste gezeichnete Bild erledigt. */
  const frame = () => updateRenderGroupTransforms(stage.renderGroup, true);
  const hit = (x: number, y: number) => Boolean(new EventBoundary(stage).hitTest(x, y));
  return { layer, sync, frame, hit };
}

describe('Marken auf der Karte', () => {
  it('lassen eine Figur neben dem Bild den Klick bekommen, das Bild selbst nicht', () => {
    const { layer, sync, frame, hit } = setup((x) => x > 100);
    sync('Beschlagene Kiste');
    frame();
    // Grundmaß 11: Bild bis gut 16 Pixel, dahinter nur noch Beschriftung.
    expect([hit(110, 100), hit(125, 100), hit(75, 100)]).toEqual([true, false, true]);
    layer.destroy();
  });

  it('behalten den Klick auf ein Bild, das über dem Ursprung sitzt (Stecknadel)', () => {
    class HighLayer extends TestLayer {
      protected override readonly iconY = -1.35;
    }
    const { layer, sync, frame, hit } = setup(() => true, HighLayer);
    sync('Notiz');
    frame();
    expect([hit(100, 75), hit(100, 100), hit(100, 120)]).toEqual([true, true, false]);
    layer.destroy();
  });

  it('bleiben anklickbar, wenn sie sich ändern und noch kein neues Bild gezeichnet ist', () => {
    const { sync, frame, hit } = setup();
    sync('Thronsaal');
    frame();
    expect(hit(100, 100)).toBe(true);
    sync('Briefkasten');
    expect(hit(100, 100)).toBe(true);
    frame();
    expect(hit(100, 100)).toBe(true);
    expect(hit(300, 300)).toBe(false);
  });

  it('ziehen um und verschwinden mit den Daten', () => {
    const { layer, sync, frame, hit } = setup();
    sync('Thronsaal');
    frame();
    sync('Thronsaal', 200);
    frame();
    expect([hit(100, 100), hit(200, 100)]).toEqual([false, true]);
    layer.sync([], true, null, 50);
    frame();
    expect(hit(200, 100)).toBe(false);
    expect(layer.root.children).toHaveLength(0);
  });
});
