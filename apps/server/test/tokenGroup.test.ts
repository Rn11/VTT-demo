import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Character, ClientMessage, ServerMessage, Token } from '@vtt/shared';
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

const tokOf = (m: ServerMessage): Token | null =>
  m.type === 'upsert' && m.kind === 'token' ? (m.item as Token) : null;
const charOf = (m: ServerMessage): Character | null =>
  m.type === 'upsert' && m.kind === 'character' ? (m.item as Character) : null;
const lastToken = (c: Client, id: string) =>
  c.messages.map(tokOf).findLast((t) => t?.id === id) ?? null;
const errorOf = (c: Client, since: number) =>
  c.messages.slice(since).find((m) => m.type === 'error');

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const g = await Client.connect(srv.base, adv.id, gm);
  open.push(g);
  const made = await g.act({ type: 'scene.create', name: 'Höhle' }, (m) => m.type === 'upsert');
  const sceneId = (made as { item: { id: string } }).item.id;
  g.send({ type: 'fog.update', sceneId, enabled: false });
  await g.settle(0);
  const a = await Client.connect(srv.base, adv.id, alex);
  open.push(a);
  const alexId = a.state.me.playerId!;
  const make = async (name: string, x: number, owner: string | null = null, hidden = false) =>
    tokOf(
      await g.act(
        {
          type: 'token.create',
          sceneId,
          name,
          assetId: null,
          color: '#aa3333',
          x,
          y: 100,
          size: 1,
          hidden,
          ownerPlayerId: owner,
        },
        (m) => tokOf(m)?.name === name,
      ),
    )!;
  /** Aktion senden und nur die neuen Nachrichten liefern. */
  const run = async (c: Client, msg: ClientMessage) => {
    const since = c.messages.length;
    const other = c === g ? a : g;
    const otherSince = other.messages.length;
    c.send(msg);
    await c.settle(since);
    await other.settle(otherSince);
    return since;
  };
  const pasted = (c: Client, since: number, known: string[]) => {
    const fresh = c.messages.slice(since).map(tokOf);
    const byId = new Map(fresh.filter((t) => t && !known.includes(t.id)).map((t) => [t!.id, t!]));
    return [...byId.values()];
  };
  return { g, a, sceneId, alexId, make, run, pasted };
}

describe('Formation verschieben', () => {
  it('verschiebt alle Figuren und nimmt sie als einen Schritt zurück', async () => {
    const { g, a, make, run } = await setup();
    const one = await make('Ork', 100);
    const two = await make('Troll', 200);
    await run(g, {
      type: 'token.moveMany',
      moves: [
        { id: one.id, x: 400, y: 300 },
        { id: two.id, x: 500, y: 300 },
      ],
    });
    expect(lastToken(a, one.id)).toMatchObject({ x: 400, y: 300 });
    expect(lastToken(a, two.id)).toMatchObject({ x: 500, y: 300 });
    await run(g, { type: 'history.undo' });
    expect(lastToken(a, one.id)).toMatchObject({ x: 100, y: 100 });
    expect(lastToken(a, two.id)).toMatchObject({ x: 200, y: 100 });
  });

  it('lässt Spieler nur eigene Figuren ziehen: eine fremde hält alle auf', async () => {
    const { g, a, alexId, make, run } = await setup();
    const own = await make('Ada', 100, alexId);
    const pet = await make('Wolf', 200, alexId);
    const foe = await make('Ork', 300);
    const since = await run(a, {
      type: 'token.moveMany',
      moves: [
        { id: own.id, x: 100, y: 400 },
        { id: foe.id, x: 300, y: 400 },
      ],
    });
    expect(errorOf(a, since)).toBeTruthy();
    expect(lastToken(g, own.id)).toMatchObject({ y: 100 });
    expect(lastToken(g, foe.id)).toMatchObject({ y: 100 });
    await run(a, {
      type: 'token.moveMany',
      moves: [
        { id: own.id, x: 100, y: 400 },
        { id: pet.id, x: 200, y: 400 },
      ],
    });
    expect(lastToken(g, own.id)).toMatchObject({ y: 400 });
    expect(lastToken(g, pet.id)).toMatchObject({ y: 400 });
  });

  it('hält die ganze Gruppe an, wenn einer Figur eine Wand im Weg ist', async () => {
    const { g, a, sceneId, alexId, make, run } = await setup();
    const own = await make('Ada', 100, alexId);
    const pet = await make('Wolf', 300, alexId);
    await run(g, { type: 'walls.update', sceneId, add: [250, 200, 350, 200] });
    const since = await run(a, {
      type: 'token.moveMany',
      moves: [
        { id: own.id, x: 100, y: 400 },
        { id: pet.id, x: 300, y: 400 },
      ],
    });
    expect(errorOf(a, since)).toMatchObject({ code: 'blockedByWall' });
    expect(lastToken(a, own.id)).toMatchObject({ y: 100 });
    expect(lastToken(g, own.id)).toMatchObject({ y: 100 });
  });
});

describe('Figuren einfügen', () => {
  it('kopiert Figuren mit neuer Nummer; Rückgängig entfernt sie', async () => {
    const { g, a, sceneId, make, run, pasted } = await setup();
    const ork = await make('Ork', 100);
    await run(g, { type: 'token.update', id: ork.id, hp: 7, hpMax: 15, light: 2, locked: true });
    const copies = [
      { id: ork.id, x: 300, y: 300 },
      { id: ork.id, x: 400, y: 300 },
    ];
    const since = await run(g, { type: 'token.paste', sceneId, copies });
    const fresh = pasted(g, since, [ork.id]);
    expect(fresh.map((t) => t.name)).toEqual(['Ork 2', 'Ork 3']);
    expect(fresh[0]).toMatchObject({ x: 300, y: 300, hp: 7, hpMax: 15, light: 2, locked: false });
    await run(g, { type: 'history.undo' });
    const gone = a.messages.flatMap((m) =>
      m.type === 'remove' && m.kind === 'token' ? [m.id] : [],
    );
    expect(gone).toEqual(expect.arrayContaining(fresh.map((t) => t.id)));
  });

  it('gibt NSC-Kopien einen eigenen Bogen', async () => {
    const { g, sceneId, make, run, pasted } = await setup();
    const ork = await make('Ork', 100);
    const sheet = charOf(
      await g.act(
        { type: 'character.create', name: 'Ork', templateId: 'dnd5e', ownerPlayerId: null },
        (m) => !!charOf(m),
      ),
    )!;
    await run(g, { type: 'token.update', id: ork.id, characterId: sheet.id });
    const since = await run(g, {
      type: 'token.paste',
      sceneId,
      copies: [{ id: ork.id, x: 300, y: 300 }],
    });
    const [copy] = pasted(g, since, [ork.id]);
    expect(copy!.characterId).toBeTruthy();
    expect(copy!.characterId).not.toBe(sheet.id);
    const made = g.messages.map(charOf).findLast((c) => c?.id === copy!.characterId);
    expect(made?.name).toBe('Ork 2');

    // Namenlose Figur (unbekanntes Monster): Kopie verrät den Bogennamen nicht.
    await run(g, { type: 'token.update', id: ork.id, name: '' });
    const again = await run(g, {
      type: 'token.paste',
      sceneId,
      copies: [{ id: ork.id, x: 500, y: 300 }],
    });
    expect(pasted(g, again, [ork.id, copy!.id])).toMatchObject([{ name: '' }]);
  });

  it('verdoppelt Spielercharaktere nicht: Abbild ohne Bogen, in neuer Szene verknüpft', async () => {
    const { g, sceneId, alexId, make, run, pasted } = await setup();
    await g.act(
      { type: 'character.create', name: 'Ada', templateId: 'dnd5e', ownerPlayerId: alexId },
      (m) => !!charOf(m),
    );
    const ada = await make('Ada', 100, alexId);
    expect(ada.characterId).toBeTruthy();
    const copies = [{ id: ada.id, x: 300, y: 300 }];
    let since = await run(g, { type: 'token.paste', sceneId, copies });
    expect(pasted(g, since, [ada.id])).toMatchObject([
      { name: 'Ada 2', characterId: null, ownerPlayerId: null },
    ]);
    since = await run(g, { type: 'scene.create', name: 'Wald' });
    const wald = g.messages
      .slice(since)
      .flatMap((m) => (m.type === 'upsert' && m.kind === 'scene' ? [m.item.id] : []))[0]!;
    since = await run(g, { type: 'token.paste', sceneId: wald, copies });
    expect(pasted(g, since, [ada.id])).toMatchObject([
      { name: 'Ada', sceneId: wald, characterId: ada.characterId, ownerPlayerId: alexId },
    ]);
  });

  it('verrät verdeckte Kopien nicht und verbietet Spielern das Einfügen', async () => {
    const { g, a, sceneId, make, run, pasted } = await setup();
    const spy = await make('Spion', 100, null, true);
    const copies = [{ id: spy.id, x: 300, y: 300 }];
    const seen = a.messages.length;
    await run(g, { type: 'token.paste', sceneId, copies });
    expect(pasted(a, seen, [])).toEqual([]);
    const since = await run(a, { type: 'token.paste', sceneId, copies });
    expect(errorOf(a, since)).toMatchObject({ code: 'forbidden' });
  });
});
