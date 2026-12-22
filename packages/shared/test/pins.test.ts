import { describe, expect, it } from 'vitest';
import { newPinInput, pinSchema, pinsToReveal, playerPins, type Pin } from '../src/pins';

const pin = (id: string, visible: boolean): Pin => ({ ...newPinInput(0, 0), id, visible });

describe('Kartennotizen', () => {
  it('Spieler bekommen nur aufgedeckte Pins', () => {
    expect(playerPins([pin('a', false), pin('b', true)], () => true).map((p) => p.id)).toEqual([
      'b',
    ]);
  });

  it('Verknüpfung nur zu Handouts, die der Spieler sehen darf', () => {
    const pins = [
      { ...pin('a', true), handoutId: 'offen' },
      { ...pin('b', true), handoutId: 'geheim' },
    ];
    const seen = playerPins(pins, (id) => id === 'offen');
    expect(seen.map((p) => p.handoutId)).toEqual(['offen', null]);
    expect(pins[1]!.handoutId).toBe('geheim');
  });

  it('gesammelt auf-/zudecken: nur, was sich ändert, auf Wunsch je Symbol', () => {
    const pins: Pin[] = [pin('a', false), { ...pin('b', false), icon: 'door' }, pin('c', true)];
    expect(pinsToReveal(pins, true, null).map((p) => p.id)).toEqual(['a', 'b']);
    expect(pinsToReveal(pins, true, 'door').map((p) => p.id)).toEqual(['b']);
    expect(pinsToReveal(pins, false, null).map((p) => p.id)).toEqual(['c']);
  });

  it('ältere Exporte ohne Handout-Feld bleiben gültig', () => {
    const { handoutId: _h, ...old } = newPinInput(0, 0);
    expect(pinSchema.parse(old).handoutId).toBeNull();
  });

  it('neuer Pin: gerundet, verborgen, gültig', () => {
    const input = newPinInput(10.6, 3.2);
    expect(input).toMatchObject({ x: 11, y: 3, visible: false, icon: 'info' });
    expect(pinSchema.safeParse(input).success).toBe(true);
    expect(pinSchema.safeParse({ ...input, icon: 'nope' }).success).toBe(false);
  });
});
