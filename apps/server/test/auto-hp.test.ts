import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AutoHpMode, Character, ClientMessage, Message, SheetItem } from '@vtt/shared';
import { heroFight, item, latest } from './heroFight';
import { startServer, type Client, type Server } from './helpers';

let srv: Server;
const open: Client[] = [];

beforeEach(async () => {
  srv = await startServer();
});
afterEach(async () => {
  open.splice(0).forEach((c) => c.close());
  await srv.close();
});

type Hero = { values: Character['values']; items: SheetItem[] };

/** Kampf mit Schalter; `hits` = Schadenseinträge im Protokoll, letzter Stand. */
async function fight(
  mode: AutoHpMode | null,
  hero: Partial<Hero> = {},
  opts?: Parameters<typeof heroFight>[3],
) {
  const x = await heroFight(srv, open, { values: {}, items: [], ...hero }, opts);
  if (mode) expect(await x.run(x.g, { type: 'autoHp.set', mode })).toBeNull();
  const hits = (c: Client = x.g): Message[] => [
    ...new Map(
      c.messages.flatMap((m) => (m.type === 'message' && m.item.hp ? [[m.item.id, m.item]] : [])),
    ).values(),
  ];
  const live = () => hits().filter((m) => !m.hp!.undone);
  const hp = (who: { token: string }) => latest(x.g).token(who.token).hp;
  const blow = async (c: Client, from: typeof x.held, to: typeof x.held, extra: object = {}) => {
    const m = await x.attack(c, from, to, extra, (y) => y.attack!.targets[0]!.outcome !== 'miss');
    await Promise.all([x.g, x.a, x.b].map((y) => y.settle(0, 20)));
    return m;
  };
  return { ...x, hits, live, hp, blow };
}
const damage = (m: Message) => m.attack!.damage!.total;
const ROGUE = { class: 'Schurke 5' };
const PALADIN: Hero = {
  values: { class: 'Paladin 2', slotMax1: 2, slotMax2: 1 },
  items: [item({ name: 'Streitaxt', roll: '1d8', weapon: 'str', equipped: true })],
};
const react = (m: Message, tokenId: string, spell: string) =>
  ({ type: 'reaction.cast', messageId: m.id, tokenId, spell }) as ClientMessage;
const melee = { targetIds: [] as string[], damage: '1d8+3', range: { melee: 1.5 } };

describe('Schaden von selbst buchen', { timeout: 30_000 }, () => {
  it('ist ab Werk aus; nur die SL schaltet um', async () => {
    const x = await fight(null);
    expect(x.g.state.adventure.autoHp).toBe('off');
    await x.blow(x.g, x.held, x.orc);
    expect(x.hits()).toEqual([]);
    expect(await x.run(x.a, { type: 'autoHp.set', mode: 'all' })).not.toBeNull();
    // Der alte Treffer bleibt nach dem Umschalten von Hand.
    await x.run(x.g, { type: 'autoHp.set', mode: 'all' });
    await x.run(x.g, { type: 'token.update', id: x.orc.token, name: 'Ork' });
    expect(x.hits()).toEqual([]);
  });

  it('zieht den Treffer einmal ab, zurücknehmbar, und bucht danach nicht erneut', async () => {
    const x = await fight('all');
    const hit = await x.blow(x.g, x.held, x.orc);
    expect(x.hp(x.orc)).toBe(30 - damage(hit));
    expect(x.hits()).toHaveLength(1);
    const [log] = x.hits();
    expect(log!.hp).toMatchObject({ source: hit.id, auto: true, undo: true });
    expect(await x.run(x.g, { type: 'hp.undo', messageId: log!.id })).toBeNull();
    expect(x.hp(x.orc)).toBe(30);
    await x.next();
    expect(x.hp(x.orc)).toBe(30);
    expect(x.live()).toEqual([]);
  });

  it('nur gegen Gegner: Spielerfiguren und Verbündete bucht die SL', async () => {
    const x = await fight('foes');
    await x.blow(x.g, x.orc, x.held);
    expect(x.hits()).toEqual([]);
    await x.blow(x.g, x.held, x.orc);
    expect(x.hits()).toHaveLength(1);
    await x.run(x.g, { type: 'token.update', id: x.orc.token, stance: 'friend' });
    await x.blow(x.g, x.held, x.orc);
    expect(x.hits()).toHaveLength(1);
  });

  it('wartet auf die Reaktion und bucht den halbierten Schaden', async () => {
    const x = await fight('all', { values: ROGUE });
    const hit = await x.blow(x.g, x.orc, x.held, {
      attack: { ...melee, targetIds: [x.held.token] },
    });
    expect(x.hits()).toEqual([]);
    expect(await x.run(x.a, react(hit, x.held.token, 'dodge'))).toBeNull();
    expect(x.hp(x.held)).toBe(30 - Math.floor(damage(hit) / 2));
    expect(x.hits()).toHaveLength(1);
  });

  it('Verzichten bucht sofort; Fremde verzichten nicht für andere', async () => {
    const x = await fight('all', { values: ROGUE });
    const hit = await x.blow(x.g, x.orc, x.held);
    const pass: ClientMessage = {
      type: 'reaction.pass',
      messageId: hit.id,
      tokenId: x.held.token,
    };
    expect(await x.run(x.b, pass)).not.toBeNull();
    expect(x.hits()).toEqual([]);
    expect(await x.run(x.a, pass)).toBeNull();
    expect(x.hp(x.held)).toBe(30 - damage(hit));
    expect(await x.run(x.a, pass)).toBe('reactionExpired');
  });

  it('der nächste Zug beendet das Warten', async () => {
    const x = await fight('all', { values: ROGUE });
    const hit = await x.blow(x.g, x.orc, x.held);
    expect(x.hits()).toEqual([]);
    await x.next();
    expect(x.hp(x.held)).toBe(30 - damage(hit));
    await x.next();
    expect(x.hits()).toHaveLength(1);
  });

  it('bucht am Zugende, bevor der Kampfrausch endet, der den Schaden halbiert', async () => {
    const x = await fight('all', { values: { class: 'Barbar 1 / Schurke 5', rage: 5 } });
    const attack = { ...melee, targetIds: [x.held.token], damageType: 'slashing' as const };
    const hit = await x.blow(x.g, x.orc, x.held, { attack });
    expect(x.hits()).toEqual([]);
    await x.next();
    expect(x.hp(x.held)).toBe(30 - Math.floor(damage(hit) / 2));
  });

  it('bucht die SL während des Wartens selbst, zählt nichts doppelt', async () => {
    const x = await fight('all', { values: ROGUE });
    const hit = await x.blow(x.g, x.orc, x.held);
    await x.run(x.g, {
      type: 'token.hpDelta',
      ids: [x.held.token],
      delta: -damage(hit),
      source: hit.id,
    });
    await x.next();
    expect(x.hp(x.held)).toBe(30 - damage(hit));
    expect(x.hits()).toHaveLength(1);
  });

  it('nimmt die SL beim Warten ihre eigene Buchung zurück, bucht der Server nicht nach', async () => {
    const x = await fight('all', { values: ROGUE });
    const hit = await x.blow(x.g, x.orc, x.held);
    const byHand = { ids: [x.held.token], delta: -damage(hit), source: hit.id };
    await x.run(x.g, { type: 'token.hpDelta', ...byHand });
    await x.run(x.g, { type: 'hp.undo', messageId: x.live()[0]!.id });
    await x.next();
    expect(x.hp(x.held)).toBe(30);
  });

  it('Immun gegen die Waffe: Das Niederstrecken danach kommt trotzdem an', async () => {
    const foe = { hp: 200, hpMax: 200, dmgImmune: 'Hieb' };
    const x = await fight('all', PALADIN, { foe });
    const hit = await x.blow(x.g, x.held, x.orc, { label: 'Streitaxt' });
    expect(x.hits()).toEqual([]);
    expect(await x.strike(x.a, hit.id, 'smite', 1)).toBeNull();
    const extra = latest(x.g).message(hit.id)!.attack!.extras![0]!.roll.total;
    expect(x.hp(x.orc)).toBe(200 - extra);
  });

  it('verdeckte Würfe und Heilung außer Reichweite bleiben bei der SL', async () => {
    const x = await fight('all', { items: [item({ name: 'Trank', roll: '5' })] });
    await x.blow(x.g, x.orc, x.held, { hidden: true });
    expect(x.hits()).toEqual([]);
    await x.run(x.a, {
      type: 'dice.roll',
      expression: '1d2+4',
      label: 'Trank',
      as: x.held.id,
      heal: { targetIds: [x.friend.token] },
    });
    expect(x.hits()).toEqual([]);
  });

  it('Niederstrecken nach dem Buchen: nimmt zurück und bucht die Summe', async () => {
    const x = await fight('all', PALADIN, { foe: { hp: 200, hpMax: 200 } });
    const hit = await x.blow(x.g, x.held, x.orc, { label: 'Streitaxt' });
    expect(x.hp(x.orc)).toBe(200 - damage(hit));
    expect(await x.strike(x.a, hit.id, 'smite', 1)).toBeNull();
    const extra = latest(x.g).message(hit.id)!.attack!.extras![0]!.roll.total;
    expect(x.hp(x.orc)).toBe(200 - damage(hit) - extra);
    expect(x.live()).toHaveLength(1);
    expect(x.hits()).toHaveLength(2);
    // Nimmt die SL zurück, bleibt es dabei.
    await x.run(x.g, { type: 'hp.undo', messageId: x.live()[0]!.id });
    await x.next();
    expect(x.hp(x.orc)).toBe(200);
  });

  it('nach dem Umschalten steht Gebuchtes fest', async () => {
    const x = await fight('all', PALADIN);
    const hit = await x.blow(x.g, x.held, x.orc, { label: 'Streitaxt' });
    await x.run(x.g, { type: 'autoHp.set', mode: 'off' });
    expect(await x.strike(x.a, hit.id, 'smite', 1)).toBe('featureDamage');
  });

  it('Rettungswürfe: nach jedem Wurf, halb bei Erfolg, mit Resistenz', async () => {
    const x = await fight('all', {}, { foe: { dmgResist: 'Feuer' } });
    const since = x.g.messages.length;
    expect(
      await x.run(x.g, {
        type: 'spell.cast',
        label: 'Feuerball',
        damage: '1d2+19',
        targetIds: [x.orc.token, x.held.token],
        ability: 'dex',
        half: true,
        dc: 12,
        damageType: 'fire',
        as: x.friend.id,
        cost: 'reaction',
      }),
    ).toBeNull();
    const cast = x.g.messages
      .slice(since)
      .flatMap((m) => (m.type === 'message' && m.item.save ? [m.item] : []))
      .at(-1)!;
    expect(x.hits()).toEqual([]);
    await x.run(x.a, { type: 'save.roll', messageId: cast.id, tokenIds: [x.held.token] });
    const outcome = (who: { token: string }) =>
      latest(x.g)
        .message(cast.id)!
        .save!.targets.find((t) => t.tokenId === who.token)!.outcome;
    const taken = (who: { token: string }) =>
      outcome(who) === 'success' ? Math.floor(cast.roll!.total / 2) : cast.roll!.total;
    expect(x.hp(x.held)).toBe(30 - taken(x.held));
    expect(x.hp(x.orc)).toBe(30);
    await x.run(x.g, { type: 'save.roll', messageId: cast.id, tokenIds: [x.orc.token] });
    expect(x.hp(x.orc)).toBe(30 - Math.floor(taken(x.orc) / 2));
    expect(x.live()).toHaveLength(2);
  });

  it('Heilung mit Ziel ebenso, auch hier bleibt Zurückgenommenes zurück', async () => {
    const x = await fight(
      'all',
      { items: [item({ name: 'Trank', roll: '5' })] },
      { friendCell: 1 },
    );
    expect(
      await x.run(x.a, {
        type: 'dice.roll',
        expression: '1d2+4',
        label: 'Trank',
        as: x.held.id,
        heal: { targetIds: [x.friend.token] },
      }),
    ).toBeNull();
    expect(x.hp(x.friend)).toBeGreaterThanOrEqual(35);
    expect(x.live()).toHaveLength(1);
    await x.run(x.g, { type: 'hp.undo', messageId: x.live()[0]!.id });
    await x.next();
    expect(x.hp(x.friend)).toBe(30);
  });

  it('Spieler erfahren den Schalter, nicht seit wann er gilt', async () => {
    const x = await fight('foes');
    const adv = x.b.messages.flatMap((m) =>
      m.type === 'upsert' && m.kind === 'adventure' ? [m.item] : [],
    );
    expect(adv.at(-1)).toMatchObject({ autoHp: 'foes' });
    expect(JSON.stringify(adv.at(-1))).not.toContain('since');
  });
});
