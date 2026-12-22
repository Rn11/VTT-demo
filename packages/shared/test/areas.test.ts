import { describe, expect, it } from 'vitest';
import {
  areaAffects,
  areaCircle,
  areaForSpell,
  areaPresetDamage,
  areaTerrain,
  difficultExtra,
  entersArea,
  insideArea,
  publicAreas,
  type PlacedArea,
  type SpellArea,
} from '../src';

const area = (p: Partial<SpellArea> = {}): SpellArea => ({
  id: 'a',
  name: 'Netz',
  x: 200,
  y: 200,
  cells: 2,
  color: '#ffffff',
  affects: 'all',
  side: 'party',
  difficult: false,
  protect: false,
  effect: { ability: 'dex', dc: 14, half: false },
  rounds: 10,
  authorId: 'gm',
  caster: 'npc',
  castId: 'm1',
  hidden: false,
  ...p,
});
const placed = (p: Partial<SpellArea>, carrierId: string | null = null): PlacedArea => ({
  area: area(p),
  circle: { x: 200, y: 200, r: 100 },
  elevation: 0,
  carrierId,
});

describe('Zauberflächen', () => {
  it('erkennt Zauber am Namen (de/en, mit Grad) und skaliert den Schaden', () => {
    const guardians = areaForSpell('Geistige Wächter (Grad 5)')!;
    expect(guardians.aura).toBe(true);
    expect(areaForSpell('Cloudkill')?.aura).toBe(false);
    expect(areaForSpell('Feuerball')).toBeNull();
    expect(areaPresetDamage(guardians, 5)).toBe('5d8');
    expect(areaPresetDamage(guardians)).toBe('3d8');
  });

  it('misst Auren ab dem Rand der Figur und zählt große Figuren ab dem Randfeld', () => {
    const c = areaCircle(area(), 50, { x: 10, y: 20, size: 1 });
    expect(c).toEqual({ x: 10, y: 20, r: 125 });
    const fixed = areaCircle(area(), 50);
    expect(fixed).toEqual({ x: 200, y: 200, r: 100 });
    expect(insideArea(fixed, { x: 325, y: 200 }, 1, 50)).toBe(false);
    expect(insideArea(fixed, { x: 325, y: 200 }, 2, 50)).toBe(true);
  });

  it('Betreten: von außen hinein oder hindurch, nicht beim Bewegen darin', () => {
    const c = { x: 200, y: 200, r: 50 };
    const enters = (...path: [number, number][]) =>
      entersArea(
        c,
        path.map(([x, y]) => ({ x, y })),
        1,
        50,
      );
    expect(enters([0, 200], [200, 200])).toBe(true);
    expect(enters([0, 200], [400, 200])).toBe(true);
    expect(enters([0, 0], [400, 0])).toBe(false);
    expect(enters([200, 200], [400, 200])).toBe(false);
  });

  it('trifft Gegner bzw. Verbündete; der Träger bleibt verschont, außer beim Schutz', () => {
    const foes = placed({ affects: 'foes' }, 'me');
    expect(areaAffects(foes, 'orc', 'gm')).toBe(true);
    expect(areaAffects(foes, 'bob', 'party')).toBe(false);
    expect(areaAffects(placed({ affects: 'all' }, 'me'), 'me', 'party')).toBe(false);
    expect(areaAffects(placed({ affects: 'allies', protect: true }, 'me'), 'me', 'party')).toBe(
      true,
    );
  });

  it('ist für Betroffene schwieriges Gelände', () => {
    const path = [
      { x: 150, y: 200 },
      { x: 250, y: 200 },
    ];
    const web = placed({ affects: 'foes', difficult: true });
    expect(difficultExtra(areaTerrain([web], 'orc', 'gm'), path, 50, 3)).toBe(3);
    expect(difficultExtra(areaTerrain([web], 'bob', 'party'), path, 50, 3)).toBe(0);
  });

  it('Spieler sehen keine Werte, keinen NSC-Wirker und keine verdeckten Flächen', () => {
    const list = publicAreas([
      area(),
      area({ id: 'h', hidden: true }),
      area({ id: 'p', authorId: 'p1', caster: 'ada' }),
    ]);
    expect(list.map((a) => [a.id, a.caster, a.effect, a.castId])).toEqual([
      ['a', null, null, ''],
      ['p', 'ada', null, ''],
    ]);
  });
});
