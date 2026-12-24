import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OnHitEffect } from '@vtt/shared';
import { startServer, type Client, type Server } from './helpers';
import { heroFight, latest } from './heroFight';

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
});
