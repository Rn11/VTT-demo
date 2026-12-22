import { describe, expect, it } from 'vitest';
import type { HpLog, Message } from '@vtt/shared';
import { appliedFrom, hpLogText } from '../src/lib/hpLog';
import { sfxFor, type SfxView } from '../src/lib/sfxEvents';

const entry = (hp: HpLog) => ({ id: 'm', hp }) as unknown as Message;
const target = { tokenId: 'o', name: 'Ork', delta: -7 };

describe('appliedFrom', () => {
  it('zählt nur Einträge dieses Zaubers, zurückgenommene getrennt', () => {
    const list = [
      entry({ targets: [target], source: 's', undone: true }),
      entry({ targets: [target], source: 's' }),
      entry({ targets: [target], source: 'x' }),
      entry({ targets: [target] }),
    ];
    expect(appliedFrom(list, 's')).toEqual({ o: { all: 2, open: 1 } });
  });
});

describe('hpLogText', () => {
  it('nennt Betrag mit Vorzeichen und den Stand', () => {
    const heal = { tokenId: 'a', name: 'Ada', delta: 5 };
    expect(hpLogText({ targets: [target, heal], undone: true })).toBe(
      'Ork: −7 LP, Ada: +5 LP (zurückgenommen)',
    );
  });
});

describe('Zurücknehmen ist still', () => {
  const view = (hp: number, quiet = false): SfxView => {
    const tokens = { o: { id: 'o', hp, hpMax: 10 } } as unknown as SfxView['tokens'];
    return {
      me: ME,
      messages: [],
      combat: { active: false, round: 0, currentId: null, combatants: [] },
      tokens,
      quietTokens: quiet ? tokens : null,
      scenes: {},
      ping: null,
    };
  };
  const ME = {};
  it('kein Heilgeräusch, sonst schon', () => {
    expect(sfxFor(view(3), view(8))).toEqual(['heal']);
    expect(sfxFor(view(3), view(8, true))).toEqual([]);
  });
});
