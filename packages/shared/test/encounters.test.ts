import { describe, expect, it } from 'vitest';
import {
  clientMessage,
  crXp,
  encounterMultiplier,
  formationOffsets,
  partyThresholds,
  rateEncounter,
} from '../src';

describe('Begegnungen: Schwierigkeit (D&D 5e)', () => {
  it('kennt EP je Herausforderungsgrad', () => {
    expect(crXp('1/4')).toBe(50);
    expect(crXp('5')).toBe(1800);
    expect(crXp('30')).toBe(155000);
    expect(crXp('?')).toBeNull();
  });

  it('Multiplikator nach Monsterzahl und Gruppengröße', () => {
    expect(encounterMultiplier(1, 4)).toBe(1);
    expect(encounterMultiplier(2, 4)).toBe(1.5);
    expect(encounterMultiplier(4, 4)).toBe(2);
    expect(encounterMultiplier(8, 4)).toBe(2.5);
    expect(encounterMultiplier(12, 4)).toBe(3);
    expect(encounterMultiplier(15, 4)).toBe(4);
    // Kleine Gruppe: eine Stufe höher, große: eine niedriger.
    expect(encounterMultiplier(1, 2)).toBe(1.5);
    expect(encounterMultiplier(15, 2)).toBe(4);
    expect(encounterMultiplier(1, 6)).toBe(0.5);
  });

  it('summiert Schwellen der Gruppe', () => {
    expect(partyThresholds([1, 1, 1, 1])).toEqual([100, 200, 300, 400]);
    expect(partyThresholds([3, 3, 3, 3])).toEqual([300, 600, 900, 1600]);
    expect(partyThresholds([0, 25])).toEqual([25 + 2800, 50 + 5700, 75 + 8500, 100 + 12700]);
  });

  it('bewertet Beispiel aus dem Regelwerk: 4 SC Stufe 3 gegen 4 Goblins', () => {
    // 4 × 50 EP = 200, ×2 = 400 → über leicht (300), unter mittel (600)
    const r = rateEncounter(['1/4', '1/4', '1/4', '1/4'], [3, 3, 3, 3]);
    expect(r).toMatchObject({ xp: 200, adjusted: 400, multiplier: 2, difficulty: 'easy' });
    expect(rateEncounter(['5'], [3, 3, 3, 3])?.difficulty).toBe('deadly');
    expect(rateEncounter(['1/8'], [5, 5, 5, 5])?.difficulty).toBe('trivial');
  });

  it('ohne Gruppe oder mit unbekanntem Grad keine Bewertung', () => {
    expect(rateEncounter(['1'], [])).toBeNull();
    expect(rateEncounter([], [1])).toBeNull();
    expect(rateEncounter(['1', 'x'], [1])).toBeNull();
  });
});

describe('Begegnungen: Aufstellung', () => {
  it('Haufen füllt Ringe um den Anker ohne Doppelungen', () => {
    const o = formationOffsets(9, 'cluster');
    expect(o[0]).toEqual({ dx: 0, dy: 0 });
    expect(new Set(o.map((p) => `${p.dx},${p.dy}`)).size).toBe(9);
    expect(o.every((p) => Math.abs(p.dx) <= 1 && Math.abs(p.dy) <= 1)).toBe(true);
  });

  it('Reihe wechselt rechts/links', () => {
    expect(formationOffsets(4, 'line').map((p) => p.dx)).toEqual([0, 1, -1, 2]);
  });

  it('Kreis hält mindestens ein Feld Abstand', () => {
    expect(formationOffsets(1, 'circle')).toEqual([{ dx: 0, dy: 0 }]);
    const o = formationOffsets(6, 'circle');
    expect(o).toHaveLength(6);
    for (const p of o) expect(Math.hypot(p.dx, p.dy)).toBeGreaterThanOrEqual(0.99);
  });

  it('Protokoll begrenzt Monster je Begegnung', () => {
    const group = (count: number) => ({
      entryId: 'srd-m-goblin',
      count,
      x: 0,
      y: 0,
      formation: 'cluster',
      hidden: false,
      assetId: null,
    });
    const msg = (counts: number[]) => ({
      type: 'encounter.update',
      id: 'e1',
      groups: counts.map(group),
    });
    expect(clientMessage.safeParse(msg([20, 20, 10])).success).toBe(true);
    expect(clientMessage.safeParse(msg([20, 20, 11])).success).toBe(false);
    expect(clientMessage.safeParse(msg([21])).success).toBe(false);
  });
});
