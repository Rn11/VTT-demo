import { describe, expect, it } from 'vitest';
import {
  carrierOf,
  loadFactor,
  mountable,
  onCarrier,
  playerMounts,
  playerMoves,
  playerUnmounts,
  ridersOf,
  seatOn,
  type Condition,
} from '../src/index';

const tok = (id: string, over: object = {}) => ({
  id,
  sceneId: 's',
  ownerPlayerId: null as string | null,
  hidden: false,
  locked: false,
  hp: null as number | null,
  conditions: [] as Condition[],
  x: 50,
  y: 50,
  size: 1,
  ...over,
});

describe('Träger und Getragene', () => {
  const boat = tok('boat');
  const horse = tok('horse', { carrier: 'boat' });
  const ada = tok('ada', { carrier: 'horse', ownerPlayerId: 'p' });
  const all = [ada, horse, boat];

  it('findet mittelbar Getragene, Träger zuerst', () => {
    expect(ridersOf(all, boat).map((t) => t.id)).toEqual(['horse', 'ada']);
    expect(ridersOf(all, ada)).toEqual([]);
  });

  it('endet auch bei einem Kreis aus einer fremden Datei', () => {
    const a = tok('a', { carrier: 'b' });
    const b = tok('b', { carrier: 'a' });
    expect(ridersOf([a, b], a).map((t) => t.id)).toEqual(['b']);
  });

  it('zählt nur Träger auf derselben Szene', () => {
    const find = (id: string) => (id === 'horse' ? tok('horse', { sceneId: 'x' }) : undefined);
    expect(carrierOf(ada, find)).toBeUndefined();
    expect(carrierOf(tok('b', { carrier: 'weg' }), find)).toBeUndefined();
  });

  it('verhindert Kreise, Doppeltes und sich selbst', () => {
    expect(mountable(boat, ada, all)).toBe(false);
    expect(mountable(ada, horse, all)).toBe(false);
    expect(mountable(ada, ada, all)).toBe(false);
    expect(mountable(ada, boat, all)).toBe(true);
  });
});

describe('Plätze', () => {
  const boat = { x: 300, y: 300, size: 3 };

  it('verteilt Mitfahrer auf freie Plätze im Rumpf', () => {
    const taken: { x: number; y: number }[] = [];
    for (let i = 0; i < 9; i++) taken.push(seatOn(boat, 1, taken, 100));
    expect(taken[0]).toEqual({ x: 300, y: 300 });
    expect(new Set(taken.map((p) => `${p.x}|${p.y}`)).size).toBe(9);
    expect(taken.every((p) => onCarrier(boat, p, 100))).toBe(true);
    expect(seatOn(boat, 1, taken, 100)).toEqual({ x: 300, y: 300 });
  });

  it('setzt Gleichgroße versetzt auf die Schulter', () => {
    const p = seatOn({ x: 50, y: 50, size: 1 }, 1, [], 100);
    expect(p).toEqual({ x: 85, y: 15 });
    expect(onCarrier({ x: 50, y: 50, size: 1 }, p, 100)).toBe(true);
    expect(onCarrier({ x: 50, y: 50, size: 1 }, { x: 150, y: 50 }, 100)).toBe(false);
  });

  it('bremst nur, wer jemanden trägt, der nicht kleiner ist', () => {
    expect(loadFactor(2, [1, 1])).toBe(1);
    expect(loadFactor(1, [1])).toBe(0.5);
    expect(loadFactor(1, [])).toBe(1);
  });
});

describe('Rechte der Spieler', () => {
  const ada = tok('ada', { ownerPlayerId: 'p' });
  const bo = tok('bo', { ownerPlayerId: 'q' });
  const horse = tok('horse', { rideable: true });
  const ogre = tok('ogre');

  it('eigene Figur auf Gruppe und freigegebene Reittiere, nicht auf fremde NSC', () => {
    expect(playerMounts(ada, horse, 'p')).toBe(true);
    expect(playerMounts(ada, bo, 'p')).toBe(true);
    expect(playerMounts(ada, ogre, 'p')).toBe(false);
    expect(playerMounts(ada, { ...horse, hidden: true }, 'p')).toBe(false);
    expect(playerMounts({ ...ada, locked: true }, horse, 'p')).toBe(false);
  });

  it('hebt nur hilflose Mitspieler auf', () => {
    expect(playerMounts(bo, ada, 'p')).toBe(false);
    expect(playerMounts({ ...bo, hp: 0 }, ada, 'p')).toBe(true);
    expect(playerMounts({ ...bo, conditions: ['unconscious'] }, ada, 'p')).toBe(true);
    expect(playerMounts({ ...ogre, hp: 0 }, ada, 'p')).toBe(false);
  });

  it('lenkt das Reittier nur, wer darauf sitzt', () => {
    const riding = [{ ...ada, carrier: 'horse' }, horse];
    expect(playerMoves(horse, 'p', 100, () => riding)).toBe(true);
    expect(playerMoves(horse, 'q', 100, () => riding)).toBe(false);
    expect(playerMoves(horse, 'p', 100, () => [ada, horse])).toBe(false);
    // Heruntergezogen, aber noch nicht abgestiegen: lenkt nicht aus der Ferne.
    const away = [{ ...ada, carrier: 'horse', x: 900 }];
    expect(playerMoves(horse, 'p', 100, () => away)).toBe(false);
    expect(playerMoves({ ...horse, locked: true }, 'p', 100, () => riding)).toBe(false);
    expect(playerMoves({ ...horse, rideable: false }, 'p', 100, () => riding)).toBe(false);
  });

  it('setzt sich selbst oder den eigenen Getragenen ab', () => {
    expect(playerUnmounts(ada, horse, 'p')).toBe(true);
    expect(playerUnmounts(bo, ada, 'p')).toBe(true);
    expect(playerUnmounts(bo, horse, 'p')).toBe(false);
  });
});
