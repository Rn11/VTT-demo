import { describe, expect, it } from 'vitest';
import { haltedByPause } from '../src';

describe('haltedByPause', () => {
  it('hält Bewegung, Türen und Wegstoßen an', () => {
    for (const type of [
      'token.move',
      'token.moveMany',
      'token.undoMove',
      'token.elevate',
      'door.toggle',
      'area.move',
    ])
      expect(haltedByPause({ type })).toBe(true);
    expect(haltedByPause({ type: 'combat.maneuver', maneuver: 'shove', mode: 'push' })).toBe(true);
  });

  it('lässt Würfeln, Chat und andere Manöver laufen', () => {
    for (const type of ['dice.roll', 'chat.send', 'combat.next', 'map.ping'])
      expect(haltedByPause({ type })).toBe(false);
    expect(haltedByPause({ type: 'combat.maneuver', maneuver: 'shove', mode: 'prone' })).toBe(
      false,
    );
    expect(haltedByPause({ type: 'combat.maneuver', maneuver: 'grapple' })).toBe(false);
  });
});
