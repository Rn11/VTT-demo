import { describe, expect, it } from 'vitest';
import { newPinInput, pinSchema, playerPins, type Pin } from '../src/pins';

const pin = (id: string, visible: boolean): Pin => ({ ...newPinInput(0, 0), id, visible });

describe('Kartennotizen', () => {
  it('Spieler bekommen nur aufgedeckte Pins', () => {
    expect(playerPins([pin('a', false), pin('b', true)]).map((p) => p.id)).toEqual(['b']);
  });

  it('neuer Pin: gerundet, verborgen, gültig', () => {
    const input = newPinInput(10.6, 3.2);
    expect(input).toMatchObject({ x: 11, y: 3, visible: false, icon: 'info' });
    expect(pinSchema.safeParse(input).success).toBe(true);
    expect(pinSchema.safeParse({ ...input, icon: 'nope' }).success).toBe(false);
  });
});
