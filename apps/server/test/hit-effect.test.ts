import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OnHitEffect } from '@vtt/shared';
import { startServer, type Client, type Server } from './helpers';
import { heroFight, item, latest } from './heroFight';

/** Nächste Würfel des Servers; leer = Zufall. */
const dice = vi.hoisted(() => [] as number[]);
vi.mock('node:crypto', async (load) => {
  const real = await load<typeof import('node:crypto')>();
  const randomInt = (min: number, max: number) => dice.shift() ?? real.randomInt(min, max);
  return { ...real, randomInt };
});

let srv: Server;
const open: Client[] = [];
beforeEach(async () => {
  dice.length = 0;
  srv = await startServer();
});
afterEach(async () => {
  open.splice(0).forEach((c) => c.close());
  await srv.close();
});

type Table = Awaited<ReturnType<typeof heroFight>>;
const setup = () =>
  heroFight(srv, open, { values: {}, items: [] }, { edition: '2024', foe: { prof: 2 } });

/** Der Ork trifft den Helden (Würfel 15) mit einer Folge ohne Rettungswurf. */
async function bite(x: Table, hitEffect: OnHitEffect, d20 = 15) {
  dice.push(d20);
  await x.attack(
    x.g,
    x.orc,
    x.held,
    { attack: { targetIds: [x.held.token], damage: '1', hitEffect } },
    () => true,
  );
  await x.g.settle(0);
  await x.a.settle(0);
}
const conditions = (x: Table) => latest(x.g).token(x.held.token).conditions;
const orc = (c: Client) => latest(c).combat.combatants.find((e) => e.name === 'Ork')!;

describe('Folgen eines Treffers ohne Rettungswurf', { timeout: 30_000 }, () => {
  it('Treffer stößt um und meldet es, ein Fehlschlag nicht', async () => {
    const x = await setup();
    await bite(x, { conditions: ['prone'], maxSize: 1 }, 1);
    expect(conditions(x)).toEqual([]);
    await bite(x, { conditions: ['prone'], maxSize: 1 });
    expect(conditions(x)).toEqual(['prone']);
    expect(
      x.a.messages.some((m) => m.type === 'message' && m.item.i18n?.key === 'logHitProne'),
    ).toBe(true);
  });

  it('zu große Ziele bleiben unberührt', async () => {
    const x = await setup();
    await x.run(x.g, { type: 'token.update', id: x.held.token, size: 2 });
    await bite(x, { conditions: ['prone'], maxSize: 1 });
    expect(conditions(x)).toEqual([]);
  });

  it('Griff: SG bleibt bei der SL, Befreien würfelt dagegen und nimmt „festgesetzt“ mit', async () => {
    const x = await setup();
    await bite(x, { conditions: ['grappled', 'restrained'], escapeDc: 14 });
    expect(conditions(x)).toEqual(['grappled', 'restrained']);
    expect(orc(x.g).holds).toEqual({ [x.held.token]: { dc: 14, also: ['restrained'] } });
    expect(orc(x.a).grapples).toEqual([x.held.token]);
    expect(orc(x.a)).not.toHaveProperty('holds');
    // Athletik +3 (ST 16): 11 reicht gegen SG 14.
    dice.push(11);
    expect(await x.run(x.a, { type: 'combat.maneuver', maneuver: 'escape' })).toBeNull();
    expect(conditions(x)).toEqual([]);
    expect(orc(x.g)).not.toHaveProperty('grapples');
    expect(orc(x.g)).not.toHaveProperty('holds');
  });

  it('hält nicht mehr Ziele, als der Werteblock nennt', async () => {
    const x = await setup();
    const effect: OnHitEffect = { conditions: ['grappled'], escapeDc: 14, maxHeld: 1 };
    await bite(x, effect);
    const strike = () => {
      dice.push(19);
      const attack = { targetIds: [x.friend.token], damage: '1', hitEffect: effect };
      return x.attack(x.g, x.orc, x.friend, { attack }, () => true);
    };
    await strike();
    await x.g.settle(0);
    expect(orc(x.g).grapples).toEqual([x.held.token]);
    expect(latest(x.g).token(x.friend.token)?.conditions ?? []).toEqual([]);
    expect(
      x.a.messages.some((m) => m.type === 'message' && m.item.i18n?.key === 'logGripFull'),
    ).toBe(true);
  });

  it('fällt der Packende auf 0 TP, ist der Gepackte frei', async () => {
    const x = await setup();
    await bite(x, { conditions: ['grappled', 'restrained'], escapeDc: 14 });
    await x.run(x.g, { type: 'token.hpDelta', ids: [x.orc.token], delta: -99 });
    expect(conditions(x)).toEqual([]);
    expect(orc(x.g)).not.toHaveProperty('grapples');
  });

  it('befristet: endet mit dem nächsten Zug des Angreifers', async () => {
    const x = await setup();
    await bite(x, { conditions: ['poisoned'], until: 'source' });
    expect(conditions(x)).toEqual(['poisoned']);
    await x.next();
    expect(conditions(x)).toEqual([]);
  });

  it('Spieler schicken keine eigenen Folgen, auch nicht über den Bogen', async () => {
    const x = await setup();
    const hitEffect: OnHitEffect = { conditions: ['paralyzed', 'stunned'] };
    const strike = (cost: 'reaction' | 'attack') => {
      dice.push(15);
      return x.attack(
        x.a,
        x.held,
        x.orc,
        { label: 'Tritt', cost, attack: { targetIds: [x.orc.token], damage: '1', hitEffect } },
        () => true,
      );
    };
    await strike('reaction');
    const quickRolls = [{ label: 'Tritt', expression: 'd20+5', hitEffect }];
    expect(await x.run(x.a, { type: 'character.update', id: x.held.id, quickRolls })).toBeNull();
    expect(latest(x.g).char(x.held.id).quickRolls[0]).not.toHaveProperty('hitEffect');
    await strike('attack');
    await x.g.settle(0);
    expect(latest(x.g).token(x.orc.token).conditions).toEqual([]);
  });

  it('Folgen aus dem Bogen (Gestalt) wirken auch bei Spielern und überstehen das Bearbeiten', async () => {
    const x = await setup();
    const hitEffect: OnHitEffect = { conditions: ['prone'] };
    const bitten = { label: 'Biss', expression: 'd20+5', hitEffect };
    await x.run(x.g, { type: 'character.update', id: x.held.id, quickRolls: [bitten] });
    await x.run(x.a, {
      type: 'character.update',
      id: x.held.id,
      quickRolls: [{ ...bitten, hitEffect: { conditions: ['stunned'] } }],
    });
    expect(latest(x.g).char(x.held.id).quickRolls[0]!.hitEffect).toEqual(hitEffect);
    dice.push(15);
    await x.attack(
      x.a,
      x.held,
      x.orc,
      { label: 'Biss', attack: { targetIds: [x.orc.token], damage: '1' } },
      () => true,
    );
    await x.g.settle(0);
    expect(latest(x.g).token(x.orc.token).conditions).toEqual(['prone']);
  });

  it('Schild macht aus dem Treffer einen Fehlschlag: Griff und Zustände fallen weg', async () => {
    const x = await heroFight(
      srv,
      open,
      {
        values: { ac: 17, slotMax1: 2, slot1: 2, class: 'Magier 3' },
        items: [
          item({ kind: 'ability', name: 'Schild', level: 1, prepared: true, note: 'Reaktion' }),
        ],
      },
      { edition: '2024' },
    );
    // 5 + 15 = 20: trifft RK 17, nicht RK 22.
    await bite(x, { conditions: ['grappled', 'restrained'], escapeDc: 14 }, 5);
    expect(conditions(x)).toEqual(['grappled', 'restrained']);
    const hit = x.g.messages
      .flatMap((m) => (m.type === 'message' && m.item.attack ? [m.item] : []))
      .at(-1)!;
    expect(
      await x.run(x.a, {
        type: 'reaction.cast',
        messageId: hit.id,
        tokenId: x.held.token,
        spell: 'shield',
      }),
    ).toBeNull();
    expect(latest(x.g).message(hit.id)!.attack!.targets[0]!.outcome).toBe('miss');
    expect(conditions(x)).toEqual([]);
    expect(orc(x.g)).not.toHaveProperty('grapples');
  });

  it('ein von der SL gesetzter Zustand bleibt nach Ablauf der Folge', async () => {
    const x = await setup();
    await x.run(x.g, { type: 'character.update', id: x.held.id, conditions: ['poisoned'] });
    await bite(x, { conditions: ['poisoned'], until: 'source' });
    await x.next();
    expect(conditions(x)).toEqual(['poisoned']);
  });
});
