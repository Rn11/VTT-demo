import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Character, ClientMessage, Message, SheetItem, Token } from '@vtt/shared';
import { Client, createAdventure, joinPlayer, setupGm, startServer, type Server } from './helpers';

let srv: Server;
const open: Client[] = [];

beforeEach(async () => {
  srv = await startServer();
});
afterEach(async () => {
  open.splice(0).forEach((c) => c.close());
  await srv.close();
});

const item = (it: Partial<SheetItem> & { name: string }): SheetItem => ({
  kind: 'item',
  qty: 2,
  note: '',
  roll: '',
  uses: null,
  usesMax: null,
  ...it,
});
const POTION = item({ name: 'Heiltrank', note: 'Heilt 2W4+2 TP.', roll: '2d4+2' });
const MASS = item({ kind: 'ability', name: 'Massen-Wunden heilen', roll: '3d8', level: 5 });

const HEAL = item({
  kind: 'ability',
  name: 'Heilung',
  level: 5,
  note: 'Grad 5 · Hervorrufung · 18 m – Heilt 40 TP (+10 je höherem Grad).',
});

const MASS_HEAL = item({
  kind: 'ability',
  name: 'Massen-Heilung',
  level: 9,
  note: 'Grad 9 · Hervorrufung · 18 m – Verteilt bis zu 700 TP auf beliebig viele Kreaturen.',
});

const upserts = (c: Client, kind: string) =>
  c.messages.flatMap((m) => (m.type === 'upsert' && m.kind === kind ? [m.item] : []));
const tokenOf = (c: Client, id: string) =>
  (upserts(c, 'token') as Token[]).filter((x) => x.id === id).at(-1);
const messagesOf = (c: Client) => [
  ...new Map(
    c.messages.flatMap((m) => (m.type === 'message' ? [[m.item.id, m.item] as const] : [])),
  ).values(),
];
const healOf = (c: Client): Message =>
  messagesOf(c)
    .filter((m) => m.heal)
    .at(-1)!;
const hpLogs = (c: Client) => messagesOf(c).filter((m) => m.hp);

/** Alex mit Held, Bea mit Freund, dazu Wache (verbündet), Bürger (neutral), Ork und ein Verborgener. */
async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm, true);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const bea = await joinPlayer(srv.base, adv.inviteToken, 'Bea');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  const b = await Client.connect(srv.base, adv.id, bea);
  open.push(g, a, b);
  const scene = g.state.scenes.find((s) => s.id === g.state.adventure.activeSceneId)!;
  const cell = scene.gridSize;
  g.send({ type: 'fog.update', sceneId: scene.id, enabled: false });
  let at = 60;
  const figure = async (name: string, owner: string | null, patch: Partial<Token> = {}) => {
    const placed = await g.act(
      {
        type: 'token.create',
        sceneId: scene.id,
        name,
        assetId: null,
        color: '#aa3333',
        x: ++at * cell + cell / 2,
        y: 62 * cell + cell / 2,
        size: 1,
        hidden: false,
        ownerPlayerId: owner,
      },
      (m) => m.type === 'upsert' && m.kind === 'token' && m.item.name === name,
    );
    const { id } = (placed as { item: Token }).item;
    g.send({ type: 'token.update', id, hp: 5, hpMax: 60, ...patch } as ClientMessage);
    return id;
  };
  const made = await g.act(
    {
      type: 'character.create',
      name: 'Held',
      templateId: 'dnd5e',
      ownerPlayerId: a.state.me.playerId!,
    },
    (m) => m.type === 'upsert' && m.kind === 'character' && m.item.name === 'Held',
  );
  const sheet = (made as { item: Character }).item.id;
  const values = { hp: 10, hpMax: 60, slot5: 2, slotMax5: 2 };
  g.send({ type: 'character.update', id: sheet, values, items: [POTION, MASS, HEAL, MASS_HEAL] });
  const held = await figure('Held', a.state.me.playerId!, { characterId: sheet, hp: 10 });
  const friend = await figure('Freund', b.state.me.playerId!);
  const guard = await figure('Wache', null, { stance: 'friend' });
  const citizen = await figure('Bürger', null, { stance: 'neutral' });
  const lurker = await figure('Lauerer', null, { hidden: true });
  await g.settle(0);
  await a.settle(0);

  const run = async (c: Client, msg: ClientMessage): Promise<string | null> => {
    const since = c.messages.length;
    c.send(msg);
    for (const x of [g, a, b]) await x.settle(0);
    const err = c.messages.slice(since).find((m) => m.type === 'error');
    return err ? ((err as { code?: string }).code ?? 'error') : null;
  };
  const drink = (targetIds: string[], use = true) =>
    run(a, {
      type: 'dice.roll',
      expression: '2d4+2',
      label: 'Heiltrank',
      as: sheet,
      heal: { targetIds },
      ...(use ? { use: { item: 'Heiltrank' } } : {}),
    });
  const mass = (targetIds: string[]) =>
    run(a, {
      type: 'dice.roll',
      expression: '3d8',
      label: 'Massen-Wunden heilen (Grad 5)',
      as: sheet,
      heal: { targetIds },
    });
  const apply = (c: Client, ...tokenIds: string[]) =>
    run(c, { type: 'heal.apply', messageId: healOf(g).id, tokenIds });
  const potions = () =>
    (upserts(g, 'character') as Character[])
      .filter((c) => c.id === sheet)
      .at(-1)!
      .items.find((x) => x.name === 'Heiltrank')?.qty ?? 0;
  return { g, a, b, sheet, held, friend, guard, citizen, lurker, run, drink, mass, apply, potions };
}

describe('Heilung mit Ziel', () => {
  it('merkt sich das Ziel, der Wirkende heilt Mitspieler selbst, je Ziel einmal', async () => {
    const t = await setup();
    expect(await t.drink([t.friend])).toBeNull();
    const m = healOf(t.a);
    expect(m.heal!.targets).toEqual([{ tokenId: t.friend, name: 'Freund', may: true }]);

    expect(await t.apply(t.a, t.friend)).toBeNull();
    expect(tokenOf(t.g, t.friend)!.hp).toBe(5 + m.roll!.total);
    expect(healOf(t.a).heal!.targets).toEqual([{ tokenId: t.friend, name: 'Freund', done: true }]);
    expect(await t.apply(t.a, t.friend)).toBe('healDone');
    expect(tokenOf(t.g, t.friend)!.hp).toBe(5 + m.roll!.total);
  });

  it('ohne Auswahl heilt der Trank die eigene Figur samt Bogen', async () => {
    const t = await setup();
    expect(await t.drink([])).toBeNull();
    const m = healOf(t.a);
    expect(m.heal!.targets.map((x) => x.tokenId)).toEqual([t.held]);
    expect(await t.apply(t.a, t.held)).toBeNull();
    const sheet = (upserts(t.g, 'character') as Character[]).filter((c) => c.id === t.sheet).at(-1);
    expect(sheet!.values['hp']).toBe(10 + m.roll!.total);
  });

  it('auch der Besitzer des Ziels darf anwenden, Unbeteiligte nicht', async () => {
    const t = await setup();
    await t.drink([t.held]);
    expect(healOf(t.b).heal!.targets).toEqual([{ tokenId: t.held, name: 'Held' }]);
    expect(await t.apply(t.b, t.held)).toBe('forbidden');
    await t.drink([t.friend]);
    expect(healOf(t.b).heal!.targets[0]!.may).toBe(true);
    expect(await t.apply(t.b, t.friend)).toBeNull();
  });

  it('verbündete NSC heilt der Spieler, neutrale nur die SL', async () => {
    const t = await setup();
    await t.drink([t.citizen]);
    const far = { dist: 4.5, max: 1.5 };
    expect(healOf(t.a).heal!.targets).toEqual([{ tokenId: t.citizen, name: 'Bürger', far }]);
    expect(await t.apply(t.a, t.citizen)).toBe('forbidden');
    expect(await t.apply(t.g, t.citizen)).toBeNull();
    await t.drink([t.guard]);
    expect(await t.apply(t.a, t.guard)).toBeNull();
    expect(tokenOf(t.g, t.guard)!.hp).toBeGreaterThan(5);
  });

  it('verrät dem Spieler keine TP verbündeter NSC', async () => {
    const t = await setup();
    t.g.send({ type: 'token.update', id: t.guard, hp: 58, hpVisible: false });
    await t.drink([t.guard]);
    await t.apply(t.a, t.guard);
    expect(hpLogs(t.g).at(-1)!.hp!.targets[0]).toMatchObject({ name: 'Wache', delta: 2 });
    expect(hpLogs(t.a)).toHaveLength(0);
    expect(hpLogs(t.b)).toHaveLength(0);
  });

  it('verborgene Figuren gelten als nicht vorhanden und kosten keinen Trank', async () => {
    const t = await setup();
    const before = t.potions();
    expect(await t.drink([t.lurker])).toBe('notFound');
    expect(t.potions()).toBe(before);
    expect(healOf(t.g)).toBeUndefined();
  });

  it('SL heilt eine verborgene Figur: Spieler lesen kein Ziel', async () => {
    const t = await setup();
    await t.run(t.g, {
      type: 'dice.roll',
      expression: '1d8',
      label: 'Wunden heilen',
      as: t.guard,
      heal: { targetIds: [t.lurker] },
    });
    expect(healOf(t.g).heal!.targets[0]).toMatchObject({ name: 'Lauerer', secret: true });
    for (const c of [t.a, t.b]) expect(JSON.stringify(messagesOf(c))).not.toContain('Lauerer');
  });

  it('ein Trank wirkt auf eine Figur, ein Massenzauber auf mehrere', async () => {
    const t = await setup();
    const before = t.potions();
    expect(await t.drink([t.held, t.friend])).toBe('buffTargets');
    expect(t.potions()).toBe(before);
    expect(await t.mass([t.held, t.friend, t.guard])).toBeNull();
    expect(await t.apply(t.a, t.held, t.friend, t.guard)).toBeNull();
    const { total } = healOf(t.g).roll!;
    expect(tokenOf(t.g, t.held)!.hp).toBe(10 + total);
    expect(tokenOf(t.g, t.friend)!.hp).toBe(5 + total);
  });

  it('nach dem Zurücknehmen lässt sich die Heilung wieder anwenden', async () => {
    const t = await setup();
    await t.drink([t.friend]);
    await t.apply(t.a, t.friend);
    const entry = hpLogs(t.g).at(-1)!;
    expect(entry.hp!.source).toBe(healOf(t.g).id);
    expect(await t.run(t.a, { type: 'hp.undo', messageId: entry.id })).toBeNull();
    expect(tokenOf(t.g, t.friend)!.hp).toBe(5);
    expect(healOf(t.a).heal!.targets).toEqual([{ tokenId: t.friend, name: 'Freund', may: true }]);
    expect(await t.apply(t.a, t.friend)).toBeNull();
  });

  it('Tote heilt der Wurf nicht, ein fremder Wurf hat keine Ziele', async () => {
    const t = await setup();
    await t.drink([t.guard]);
    await t.run(t.g, { type: 'token.update', id: t.guard, conditions: ['dead'] });
    expect(await t.apply(t.a, t.guard)).toBe('healDead');
    expect(await t.apply(t.a, t.friend)).toBe('notFound');
    expect(
      await t.run(t.a, { type: 'heal.apply', messageId: 'gibtsnicht', tokenIds: [t.held] }),
    ).toBe('notFound');
  });

  it('seit dem Wurf verborgen, verfeindet oder ohne LP: Spieler kann nicht mehr heilen', async () => {
    const t = await setup();
    await t.drink([t.guard]);
    await t.run(t.g, { type: 'token.update', id: t.guard, hidden: true });
    expect(await t.apply(t.a, t.guard)).toBe('notFound');
    await t.run(t.g, { type: 'token.update', id: t.guard, hidden: false, hp: null, hpMax: null });
    expect(await t.apply(t.a, t.guard)).toBe('healNoHp');
    await t.run(t.g, { type: 'token.update', id: t.guard, hp: 5, hpMax: 60 });
    expect(await t.apply(t.a, t.guard)).toBeNull();
    const { id } = hpLogs(t.g).at(-1)!;
    await t.run(t.g, { type: 'token.update', id: t.guard, stance: 'foe' });
    expect(await t.run(t.a, { type: 'hp.undo', messageId: id })).toBe('notFound');
    expect(tokenOf(t.g, t.guard)!.hp).toBeGreaterThan(5);
  });

  it('nennt unbekannte Namen auch in Fehlern nicht', async () => {
    const t = await setup();
    await t.run(t.g, { type: 'knowledge.set', ids: [t.guard], knowledge: { name: false } });
    expect(tokenOf(t.a, t.guard)!.name).not.toBe('Wache');
    await t.drink([t.guard]);
    await t.apply(t.a, t.guard);
    const from = t.a.messages.length;
    expect(await t.apply(t.a, t.guard)).toBe('healDone');
    expect(JSON.stringify(t.a.messages.slice(from))).not.toContain('Wache');
  });

  describe('Massen-Heilung', () => {
    type T = Awaited<ReturnType<typeof setup>>;
    const cast = (t: T, ...targetIds: string[]) =>
      t.run(t.a, {
        type: 'dice.roll',
        expression: '700',
        label: 'Massen-Heilung',
        as: t.sheet,
        heal: { targetIds },
      });
    const share = (t: T, c: Client, points: Record<string, number>) =>
      t.run(c, {
        type: 'heal.share',
        messageId: healOf(t.g).id,
        shares: Object.entries(points).map(([tokenId, n]) => ({ tokenId, points: n })),
      });
    const names = (c: Client) => healOf(c).heal!.targets.map((x) => x.name);

    it('nennt Verbündete in Reichweite von selbst, andere nur ausgewählt', async () => {
      const t = await setup();
      expect(await cast(t)).toBeNull();
      expect(names(t.a).sort()).toEqual(['Freund', 'Held', 'Wache']);
      expect(healOf(t.a).heal!.pool).toEqual({});
      await cast(t, t.citizen);
      expect(names(t.a)[0]).toBe('Bürger');
      expect(await share(t, t.a, { [t.citizen]: 5 })).toBe('forbidden');
      expect(await cast(t, t.lurker)).toBe('notFound');
    });

    it('verteilt je Figur andere Punkte in einem Eintrag, der sich ganz zurücknehmen lässt', async () => {
      const t = await setup();
      await cast(t);
      const before = hpLogs(t.g).length;
      expect(await share(t, t.a, { [t.held]: 20, [t.friend]: 30 })).toBeNull();
      expect(tokenOf(t.g, t.held)!.hp).toBe(30);
      expect(tokenOf(t.g, t.friend)!.hp).toBe(35);
      expect(hpLogs(t.g)).toHaveLength(before + 1);
      const entry = hpLogs(t.g).at(-1)!;
      expect(entry.hp!.targets.map((x) => x.delta).sort()).toEqual([20, 30]);
      expect(await share(t, t.a, { [t.held]: 5 })).toBe('healDone');
      expect(await share(t, t.a, { [t.guard]: 651 })).toBe('healPool');
      expect(tokenOf(t.g, t.guard)!.hp).toBe(5);

      expect(await t.run(t.a, { type: 'hp.undo', messageId: entry.id })).toBeNull();
      expect(tokenOf(t.g, t.held)!.hp).toBe(10);
      expect(tokenOf(t.g, t.friend)!.hp).toBe(5);
      expect(healOf(t.g).heal!.targets.some((x) => x.done || x.given || x.step)).toBe(false);
      expect(await share(t, t.a, { [t.guard]: 700 })).toBeNull();
      expect(tokenOf(t.g, t.guard)!.hp).toBe(60);
    });

    it('verteilen darf nur der Wirkende oder die SL; andere lesen keine Punkte', async () => {
      const t = await setup();
      await cast(t);
      expect(healOf(t.b).heal!.targets.some((x) => x.may)).toBe(false);
      expect(await share(t, t.b, { [t.friend]: 5 })).toBe('forbidden');
      expect(await share(t, t.b, { [t.friend]: 9999 })).toBe('forbidden');
      expect(await t.apply(t.a, t.friend)).toBe('notFound');
      expect(await share(t, t.g, { [t.friend]: 5 })).toBeNull();
      const seen = (c: Client) => healOf(c).heal!.targets.find((x) => x.tokenId === t.friend)!;
      expect(seen(t.a)).toMatchObject({ done: true, given: 5 });
      expect(seen(t.b)).toEqual({ tokenId: t.friend, name: 'Freund', done: true });
    });

    it('Vertretung: Abwesende fehlen in der Liste, der Vertreter wirkt und verteilt', async () => {
      const t = await setup();
      const id = t.a.state.me.playerId!;
      const beaId = t.b.state.me.playerId!;
      await t.run(t.g, { type: 'player.absence', id: beaId, absence: 'out' });
      await cast(t);
      expect(names(t.a)).not.toContain('Freund');
      await cast(t, t.friend);
      expect(names(t.a)).toContain('Freund');
      await t.run(t.g, { type: 'player.absence', id: beaId, absence: null });
      await t.run(t.g, { type: 'player.absence', id, absence: beaId });
      const byBea = await t.run(t.b, {
        type: 'dice.roll',
        expression: '700',
        label: 'Massen-Heilung',
        as: t.sheet,
        heal: { targetIds: [] },
      });
      expect(byBea).toBeNull();
      expect(healOf(t.b).heal!.targets.every((x) => x.may)).toBe(true);
      expect(await share(t, t.b, { [t.held]: 7 })).toBeNull();
      expect(tokenOf(t.g, t.held)!.hp).toBe(17);
    });

    it('Untote: SL erfährt es sofort, beim Spieler verpuffen die Punkte still', async () => {
      const t = await setup();
      const made = await t.g.act(
        { type: 'character.create', name: 'Gruftwache', templateId: 'dnd5e', ownerPlayerId: null },
        (m) => m.type === 'upsert' && m.kind === 'character' && m.item.name === 'Gruftwache',
      );
      const { id } = (made as { item: Character }).item;
      const values = { hp: 5, hpMax: 60, species: 'Mittelgroßer Untoter' };
      await t.run(t.g, { type: 'character.update', id, values });
      await t.run(t.g, { type: 'token.update', id: t.guard, characterId: id });
      expect(await cast(t, t.guard)).toBeNull();
      expect(JSON.stringify(healOf(t.a))).not.toContain('immune');
      expect(await share(t, t.a, { [t.guard]: 50 })).toBeNull();
      expect(tokenOf(t.g, t.guard)!.hp).toBe(5);
      expect(healOf(t.a).heal!.targets[0]).toMatchObject({ done: true, given: 50 });
      const byGm = await t.run(t.g, {
        type: 'dice.roll',
        expression: '700',
        label: 'Massen-Heilung',
        as: t.sheet,
        heal: { targetIds: [t.guard] },
      });
      expect(byGm).toBe('healImmune');
      // Ohne Auswahl steht die Gruftwache auch bei der SL da: Ihr Fehlen verriete die Art.
      await t.run(t.g, {
        type: 'dice.roll',
        expression: '700',
        label: 'Massen-Heilung',
        as: t.sheet,
        heal: { targetIds: [] },
      });
      expect(healOf(t.g).heal!.targets.find((x) => x.tokenId === t.guard)?.immune).toBe(true);
      expect(healOf(t.a).heal!.targets.some((x) => x.tokenId === t.guard)).toBe(true);
    });

    it('Tote lassen sich nicht auswählen und stehen nicht von selbst da', async () => {
      const t = await setup();
      await t.run(t.g, { type: 'token.update', id: t.guard, conditions: ['dead'] });
      expect(await cast(t, t.guard)).toBe('healDead');
      expect(await cast(t)).toBeNull();
      expect(names(t.a)).not.toContain('Wache');
    });
  });

  describe('fester Wert und Reichweite', () => {
    const cast = (t: Awaited<ReturnType<typeof setup>>, target: string) =>
      t.run(t.a, {
        type: 'dice.roll',
        expression: '40',
        label: 'Heilung (Grad 5)',
        as: t.sheet,
        use: { item: 'Heilung', slot: 5 },
        heal: { targetIds: [target] },
      });
    /** Freund `cells` Felder rechts vom Helden. */
    const place = async (t: Awaited<ReturnType<typeof setup>>, cells: number) => {
      const held = tokenOf(t.g, t.held)!;
      const cell = t.g.state.scenes.find((s) => s.id === held.sceneId)!.gridSize;
      const at = { x: held.x + cells * cell, y: held.y };
      await t.run(t.g, { type: 'token.move', id: t.friend, ...at });
    };

    it('heilt ohne Würfel und verbraucht den Zauberplatz', async () => {
      const t = await setup();
      expect(await cast(t, t.friend)).toBeNull();
      expect(healOf(t.a).roll!.total).toBe(40);
      expect(healOf(t.a).heal!.targets[0]!.far).toBeUndefined();
      expect(await t.apply(t.a, t.friend)).toBeNull();
      expect(tokenOf(t.g, t.friend)!.hp).toBe(45);
      const sheet = (upserts(t.g, 'character') as Character[]).filter((c) => c.id === t.sheet);
      expect(sheet.at(-1)!.values['slot5']).toBe(1);
    });

    it('weist auf die Entfernung hin, sperrt aber nicht; andere lesen sie nicht', async () => {
      const t = await setup();
      await place(t, 14);
      expect(await cast(t, t.friend)).toBeNull();
      const far = { dist: 21, max: 18 };
      expect(healOf(t.a).heal!.targets[0]!.far).toEqual(far);
      expect(healOf(t.g).heal!.targets[0]!.far).toEqual(far);
      expect(healOf(t.b).heal!.targets[0]!.far).toBeUndefined();
      expect(await t.apply(t.a, t.friend)).toBeNull();
    });

    it('ein Trank reicht nur zum Nachbarn', async () => {
      const t = await setup();
      await place(t, 1);
      await t.drink([t.friend]);
      expect(healOf(t.a).heal!.targets[0]!.far).toBeUndefined();
      await place(t, 3);
      await t.drink([t.friend]);
      expect(healOf(t.a).heal!.targets[0]!.far).toEqual({ dist: 4.5, max: 1.5 });
    });
  });
});
