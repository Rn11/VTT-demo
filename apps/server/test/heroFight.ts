import type { Character, ClientMessage, Combat, Message, SheetItem, Token } from '@vtt/shared';
import { Client, createAdventure, joinPlayer, setupGm, type Server } from './helpers';

/** Gemeinsamer Aufbau für Klassenmerkmale: Held gegen Ork im laufenden Kampf. */

export const item = (it: Partial<SheetItem> & { name: string }): SheetItem => ({
  kind: 'item',
  qty: 1,
  note: '',
  roll: '',
  uses: null,
  usesMax: null,
  ...it,
});
export const ability = (name: string, uses: number): SheetItem =>
  item({ kind: 'ability', name, uses, usesMax: uses });

/** Letzter Stand einer Entität bzw. des Kampfs beim Client. */
export function latest(c: Client) {
  const back = [...c.messages].reverse();
  const entity =
    <T>(kind: string) =>
    (id: string): T => {
      const m = back.find((x) => x.type === 'upsert' && x.kind === kind && x.item.id === id);
      return (m as { item: T } | undefined)!.item;
    };
  return {
    char: entity<Character>('character'),
    token: entity<Token>('token'),
    combat: (back.find((x) => x.type === 'combat') as { state: Combat }).state,
    message: (id: string) =>
      (back.find((x) => x.type === 'message' && x.item.id === id) as { item: Message } | undefined)
        ?.item,
  };
}

/** Held (Spieler Alex, Feld 2) gegen Ork (SL, Feld 3); Freund (Spieler Bea) auf Wunschfeld. */
export async function heroFight(
  srv: Server,
  open: Client[],
  hero: { values: Character['values']; items: SheetItem[] },
  opts: {
    foe?: Character['values'];
    friendCell?: number;
    friend?: typeof hero;
    edition?: '2014' | '2024';
  } = {},
) {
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
  if (opts.edition) g.send({ type: 'edition.set', edition: opts.edition });
  g.send({ type: 'fog.update', sceneId: scene.id, enabled: false });
  const make = async (
    name: string,
    owner: string | null,
    at: number,
    sheet: { values: Character['values']; items: SheetItem[] },
  ) => {
    const made = await g.act(
      { type: 'character.create', name, templateId: 'dnd5e', ownerPlayerId: owner },
      (m) => m.type === 'upsert' && m.kind === 'character' && m.item.name === name,
    );
    const id = (made as { item: Character }).item.id;
    const values = { hp: 30, hpMax: 40, str: 16, dex: 10, prof: 2, ac: 10, ...sheet.values };
    g.send({ type: 'character.update', id, values, items: sheet.items });
    const placed = await g.act(
      {
        type: 'token.create',
        sceneId: scene.id,
        name,
        assetId: null,
        color: '#aa3333',
        x: (at + 60) * cell + cell / 2,
        y: 62 * cell + cell / 2,
        size: 1,
        hidden: false,
        ownerPlayerId: owner,
      },
      (m) => m.type === 'upsert' && m.kind === 'token' && m.item.name === name,
    );
    const token = (placed as { item: Token }).item.id;
    await g.act(
      { type: 'token.update', id: token, characterId: id },
      (m) => m.type === 'upsert' && m.kind === 'token' && m.item.characterId === id,
    );
    return { id, token };
  };
  const held = await make('Held', a.state.me.playerId!, 2, hero);
  const orc = await make('Ork', null, 3, { values: opts.foe ?? {}, items: [] });
  const friend = await make(
    'Freund',
    b.state.me.playerId!,
    opts.friendCell ?? 20,
    opts.friend ?? { values: {}, items: [] },
  );
  const entry = (name: string, x: typeof held, initiative: number) => ({
    name,
    tokenId: x.token,
    characterId: x.id,
    hidden: false,
    initiative,
  });
  g.send({
    type: 'combat.add',
    entries: [entry('Held', held, 20), entry('Ork', orc, 10), entry('Freund', friend, 5)],
  });
  await g.act({ type: 'combat.start' }, (m) => m.type === 'combat' && m.state.active);
  await g.settle(0);

  /** Senden, abwarten; Fehlercode oder null. */
  const run = async (c: Client, msg: ClientMessage): Promise<string | null> => {
    const since = c.messages.length;
    c.send(msg);
    const got = await c.settle(since, 20);
    const err = got.find((m) => m.type === 'error');
    return err?.type === 'error' ? (err.code ?? 'error') : null;
  };
  /** Angriff wiederholen (SL würfelt frei), bis `ok` zutrifft. */
  const attack = async (
    c: Client,
    from: typeof held,
    to: typeof held,
    extra: Partial<Extract<ClientMessage, { type: 'dice.roll' }>> = {},
    ok: (m: Message) => boolean = (m) => m.attack!.targets[0]!.outcome === 'hit',
  ): Promise<Message> => {
    for (let i = 0; i < 100; i++) {
      const m = await c.act(
        {
          type: 'dice.roll',
          expression: 'd20+15',
          as: from.id,
          cost: 'reaction',
          attack: { targetIds: [to.token], damage: '1d8+3', damageType: 'slashing' },
          ...extra,
        },
        (x) => (x.type === 'message' && !!x.item.attack) || x.type === 'error',
      );
      if (m.type === 'error') throw new Error(m.code);
      if (m.type === 'message' && ok(m.item)) return m.item;
    }
    throw new Error('kein passender Wurf');
  };
  const use = (c: Client, feature: string, extra: object = {}) =>
    run(c, { type: 'feature.use', as: held.id, feature, ...extra } as ClientMessage);
  const strike = (c: Client, messageId: string, feature: 'sneak' | 'smite', slot?: number) =>
    run(c, { type: 'feature.strike', messageId, feature, ...(slot ? { slot } : {}) });
  const next = (c: Client = g) => run(c, { type: 'combat.next' });
  const me = () => latest(g).combat.combatants.find((x) => x.name === 'Held')!;
  return { g, a, b, held, orc, friend, run, attack, use, strike, next, me };
}
