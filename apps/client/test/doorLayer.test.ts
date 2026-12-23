import { describe, expect, it } from 'vitest';
import type { Door, Scene } from '@vtt/shared';
import { DoorLayer, type DoorMode } from '../src/components/map/DoorLayer';

const door = (id: string, x: number, open = false): Door => ({
  id,
  x1: x,
  y1: 0,
  x2: x,
  y2: 70,
  open,
});
const scene = (doors: Door[]) => ({ id: 's', doors }) as unknown as Scene;
const mode: DoorMode = {
  scale: 1,
  reduced: true,
  editing: false,
  selectedId: null,
  taken: () => false,
};

describe('Türen auf der Karte', () => {
  it('eine geöffnete Tür lässt den Griff der Nachbartür stehen (Klick geht sonst verloren)', () => {
    const layer = new DoorLayer();
    layer.sync(scene([door('a', 0), door('b', 70)]), mode);
    const [a, b] = layer.root.children;
    layer.sync(scene([door('a', 0, true), door('b', 70)]), mode);
    expect(layer.root.children).toHaveLength(2);
    expect(layer.root.children).toContain(b);
    expect(layer.root.children).not.toContain(a);
    expect(a!.destroyed).toBe(true);
  });

  it('zeichnet bei anderem Maßstab neu und entfernt gelöschte Türen', () => {
    const layer = new DoorLayer();
    const doors = [door('a', 0), door('b', 70)];
    layer.sync(scene(doors), mode);
    const [, b] = layer.root.children;
    layer.sync(scene([...doors]), { ...mode, scale: 0.5 });
    expect(layer.root.children).toHaveLength(2);
    expect(layer.root.children).not.toContain(b);
    layer.sync(scene([doors[0]!]), { ...mode, scale: 0.5 });
    expect(layer.root.children).toHaveLength(1);
  });
});
