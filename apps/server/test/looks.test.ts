import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Character, ClientMessage, Combat, ServerMessage, Token } from '@vtt/shared';
import sharp from 'sharp';
import {
  Client,
  createAdventure,
  joinPlayer,
  setupGm,
  startServer,
  type Agent,
  type Server,
} from './helpers';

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
  m.type === 'upsert' && m.kind === 'token' ? m.item : null;
const charOf = (m: ServerMessage): Character | null =>
  m.type === 'upsert' && m.kind === 'character' ? m.item : null;
const errorOf = (seen: readonly ServerMessage[]) =>
  seen.flatMap((m) => (m.type === 'error' ? [m.code] : []))[0];
const combatOf = (seen: readonly ServerMessage[]) =>
  seen.flatMap((m) => (m.type === 'combat' ? [m.state as Combat] : [])).at(-1);

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const bea = await joinPlayer(srv.base, adv.inviteToken, 'Bea');
  const connect = async (agent: Agent) => {
    const c = await Client.connect(srv.base, adv.id, agent);
    open.push(c);
    return c;
  };
  const [g, a, b] = [await connect(gm), await connect(alex), await connect(bea)];
  const run = async (c: Client, msg: ClientMessage) => {
    const [from, fromGm] = [c.messages.length, g.messages.length];
    c.send(msg);
    const own = await c.settle(from);
    const seen = c === g ? own : await g.settle(fromGm);
    return { gm: seen, error: errorOf(own) };
  };
  const upload = async (color: string): Promise<string> => {
    const data = await sharp({ create: { width: 20, height: 20, channels: 3, background: color } })
      .png()
      .toBuffer();
    const f = new FormData();
    f.append('file', new Blob([new Uint8Array(data)], { type: 'image/png' }), `${color}.png`);
    return (await gm.request('POST', `/api/adventures/${adv.id}/assets`, f)).json.asset.id;
  };
  const [awake, asleep, unmasked] = [
    await upload('red'),
    await upload('blue'),
    await upload('tan'),
  ];
  const scene = await g.act(
    { type: 'scene.create', name: 'Tor' },
    (m) => m.type === 'upsert' && m.kind === 'scene',
  );
  const sceneId = (scene as { item: { id: string } }).item.id;
  await run(g, { type: 'fog.update', sceneId, enabled: false });
  await run(g, { type: 'scene.activate', id: sceneId });
  const make = async (name: string, over: object = {}) =>
    tokOf(
      await g.act(
        {
          ...{
            type: 'token.create',
            sceneId,
            name,
            assetId: awake,
            color: '#aa3333',
            x: 50,
            y: 50,
          },
          ...{ size: 1, hidden: false, ownerPlayerId: null },
          ...over,
        } as ClientMessage,
        (m) => tokOf(m)?.name === name,
      ),
    )!;
  /** Zeile in der Datenbank. */
  const now = (id: string) =>
    srv.db.prepare('SELECT * FROM tokens WHERE id = ?').get(id) as Record<string, unknown>;
  const looksOf = (id: string) =>
    JSON.parse(now(id).looks as string) as NonNullable<Token['looks']>;
  const dress = async (id: string) => {
    await run(g, {
      type: 'token.looks',
      id,
      list: [
        { label: 'Schläft', assetId: asleep },
        { label: 'Maske ab', assetId: unmasked, name: 'Graf', size: 2 },
      ],
    });
    const [sleep, mask] = looksOf(id).list;
    return { sleep: sleep!.id, mask: mask!.id };
  };
  const look = (c: Client, id: string, to: string | null) =>
    run(c, { type: 'token.look', id, look: to });
  return {
    ...{ gm, adv, g, a, b, run, make, now, looksOf, dress, look, connect, alex, bea },
    ...{ sceneId, awake, asleep, unmasked },
  };
}

describe('Figur mit mehreren Bildern', () => {
  it('SL schaltet um; Mitspieler sehen nur das gezeigte Bild und erfahren nichts von weiteren', async () => {
    const { g, a, bea, connect, make, dress, look, now, awake, asleep, unmasked } = await setup();
    const from = a.messages.length;
    const guard = await make('Wache');
    const ids = await dress(guard.id);
    await look(g, guard.id, ids.sleep);
    const seen = await a.settle(from);
    const last = seen.map(tokOf).findLast((t) => t?.id === guard.id)!;
    expect(last).toMatchObject({ name: 'Wache', size: 1, assetId: asleep });
    expect(seen.some((m) => tokOf(m)?.looks)).toBe(false);
    for (const secret of [unmasked, 'Graf', 'Maske ab', 'Schläft', ids.mask])
      expect(JSON.stringify(seen)).not.toContain(secret);
    // Auch nicht beim Neuverbinden.
    const again = await connect(bea);
    expect(JSON.stringify(again.state)).not.toMatch(/Maske ab|Graf|looks/);

    await look(g, guard.id, ids.mask);
    expect(now(guard.id)).toMatchObject({ name: 'Graf', size: 2, asset_id: unmasked });
    await look(g, guard.id, null);
    expect(now(guard.id)).toMatchObject({ name: 'Wache', size: 1, asset_id: awake });
  });

  it('Besitzer schaltet seine Figur um; andere, versteckte und fremde Bilder nicht', async () => {
    const { g, a, b, run, make, dress, look, now, asleep } = await setup();
    const mine = await make('Ada', { ownerPlayerId: a.state.me.playerId });
    const from = a.messages.length;
    const ids = await dress(mine.id);
    const got = (await a.settle(from)).map(tokOf).findLast((t) => t?.id === mine.id)!;
    expect(got.looks?.list.map((l) => l.label)).toEqual(['Schläft', 'Maske ab']);
    expect(JSON.stringify(got)).not.toContain('Graf');
    expect((await look(a, mine.id, ids.sleep)).error).toBeUndefined();
    expect(now(mine.id).asset_id).toBe(asleep);
    expect((await look(b, mine.id, null)).error).toBeDefined();
    expect((await look(a, mine.id, 'gibtsnicht')).error).toBe('notFound');
    expect((await run(a, { type: 'token.looks', id: mine.id, list: [] })).error).toBeDefined();
    const npc = await make('Wache');
    const other = await dress(npc.id);
    expect((await look(a, npc.id, other.sleep)).error).toBeDefined();
    await run(g, { type: 'token.update', id: mine.id, hidden: true });
    expect((await look(a, mine.id, null)).error).toBeDefined();
    expect(now(mine.id).asset_id).toBe(asleep);
  });

  it('Bearbeiten trifft das gezeigte Bild; gelöschte Einträge und Dateien kehren sauber zurück', async () => {
    const { gm, adv, g, run, make, dress, look, now, looksOf, awake, asleep } = await setup();
    const guard = await make('Wache');
    const ids = await dress(guard.id);
    await look(g, guard.id, ids.mask);
    await run(g, { type: 'token.update', id: guard.id, name: 'Fürst', size: 3 });
    await look(g, guard.id, ids.sleep);
    await run(g, { type: 'token.update', id: guard.id, name: 'Posten' });
    expect(now(guard.id)).toMatchObject({ name: 'Posten', size: 1 });
    expect(looksOf(guard.id).list[1]).toMatchObject({ name: 'Fürst', size: 3 });

    await gm.request('DELETE', `/api/adventures/${adv.id}/assets/${asleep}`);
    expect(now(guard.id).asset_id).toBeNull();
    expect(looksOf(guard.id).list[0]!.assetId).toBeNull();
    // Gezeigtes Bild entfernt: zurück zum Grundbild.
    await run(g, { type: 'token.looks', id: guard.id, list: [] });
    expect(now(guard.id)).toMatchObject({ name: 'Posten', asset_id: awake, looks: null });
  });

  it('schnelle Einzeländerungen aus demselben Stand überschreiben sich nicht', async () => {
    const { g, a, run, make, dress, looksOf } = await setup();
    const guard = await make('Wache');
    const ids = await dress(guard.id);
    const edit = { type: 'token.look.edit' as const, id: guard.id, look: ids.sleep };
    await run(g, { ...edit, patch: { name: 'Gräfin' } });
    await run(g, { ...edit, patch: { size: 2 } });
    await run(g, { type: 'token.look.add', id: guard.id, label: 'Neu' });
    expect(looksOf(guard.id).list[0]).toMatchObject({ label: 'Schläft', name: 'Gräfin', size: 2 });
    expect(looksOf(guard.id).list).toHaveLength(3);
    await run(g, { ...edit, patch: { name: null } });
    expect(looksOf(guard.id).list[0]).not.toHaveProperty('name');
    await run(g, { type: 'token.look.remove', id: guard.id, look: ids.mask });
    expect(looksOf(guard.id).list.map((l) => l.label)).toEqual(['Schläft', 'Neu']);
    expect((await run(g, { ...edit, look: 'weg', patch: {} })).error).toBe('notFound');
    expect((await run(a, { ...edit, patch: { name: 'X' } })).error).toBeDefined();
  });

  it('höchstens acht Bilder, nur Bilder aus diesem Abenteuer', async () => {
    const { g, run, make, now } = await setup();
    const guard = await make('Wache');
    const list = Array.from({ length: 8 }, (_, i) => ({ label: `B${i}`, assetId: null }));
    await run(g, { type: 'token.looks', id: guard.id, list });
    expect(now(guard.id).looks).toBeNull();
    const foreign = [{ label: 'Fremd', assetId: 'fremd' }];
    expect((await run(g, { type: 'token.looks', id: guard.id, list: foreign })).error).toBe(
      'notFound',
    );
  });

  it('Name wechselt in der Kampfliste mit, Rückgängig nimmt das Umschalten zurück', async () => {
    const { g, run, make, dress, look, now } = await setup();
    const guard = await make('Wache');
    const ids = await dress(guard.id);
    await run(g, {
      type: 'combat.add',
      entries: [{ name: 'Wache', tokenId: guard.id, characterId: null, hidden: false }],
    });
    const { gm } = await look(g, guard.id, ids.mask);
    expect(combatOf(gm)?.combatants.map((c) => c.name)).toEqual(['Graf']);
    const undone = await run(g, { type: 'history.undo' });
    expect(now(guard.id)).toMatchObject({ name: 'Wache', size: 1 });
    expect(combatOf(undone.gm)?.combatants.map((c) => c.name)).toEqual(['Wache']);
  });

  it('Rückgängig einer Bewegung lässt das Bild, das der Besitzer seither gewählt hat', async () => {
    const { g, a, run, make, dress, look, now } = await setup();
    const mine = await make('Ada', { ownerPlayerId: a.state.me.playerId });
    const ids = await dress(mine.id);
    await run(g, { type: 'token.move', id: mine.id, x: 250, y: 50 });
    await look(a, mine.id, ids.mask);
    await run(g, { type: 'history.undo' });
    expect(now(mine.id)).toMatchObject({ x: 50, name: 'Graf', size: 2 });
  });

  it('Kopien, Bausteine, Export und Kopie des Abenteuers nehmen alle Bilder mit', async () => {
    const { gm, adv, g, run, make, dress, look, looksOf, sceneId, awake } = await setup();
    const guard = await make('Wache');
    const ids = await dress(guard.id);
    await look(g, guard.id, ids.mask);
    const named = (advId: string, not: string[]) =>
      (
        srv.db
          .prepare('SELECT id, name, asset_id FROM tokens WHERE adventure_id = ?')
          .all(advId) as { id: string; name: string; asset_id: string }[]
      ).filter((t) => !not.includes(t.id));
    await run(g, {
      type: 'token.paste',
      sceneId,
      copies: [{ id: guard.id, x: 250, y: 250 }],
    });
    const [copy] = named(adv.id, [guard.id]);
    expect(copy!.name).toBe('Graf 2');
    expect(looksOf(copy!.id)).toMatchObject({
      base: { name: 'Wache 2', assetId: awake },
      list: [{}, { name: 'Graf 2' }],
    });

    await run(g, {
      ...{ type: 'prefab.create', name: 'Posten', sceneId, tokenIds: [guard.id] },
      ...{ drawingIds: [], regionIds: [], propIds: [], lightIds: [] },
      ...{ walls: [], doorIds: [], pinIds: [], lootIds: [] },
    });
    const { id: prefab } = srv.db.prepare('SELECT id FROM prefabs').get() as { id: string };
    await run(g, { type: 'prefab.place', id: prefab, sceneId, x: 400, y: 400 });
    const [placed] = named(adv.id, [guard.id, copy!.id]);
    expect(placed!.name).toBe('Graf 3');
    expect(looksOf(placed!.id).base).toMatchObject({ name: 'Wache 3', assetId: awake });

    const twin = await gm.post(`/api/adventures/${adv.id}/copy`, { name: 'Kopie' });
    const zip = await (await gm.get(`/api/adventures/${adv.id}/export`)).raw.arrayBuffer();
    const f = new FormData();
    f.append('file', new Blob([zip], { type: 'application/zip' }), 'x.zip');
    const imported = await gm.request('POST', '/api/import', f);
    for (const target of [twin.json.adventure.id, imported.json.adventure.id]) {
      const t = named(target, []).find((x) => x.name === 'Graf')!;
      const looks = looksOf(t.id);
      expect(looks.shown).toBe(ids.mask);
      expect(looks.list[1]!.assetId).toBe(t.asset_id);
      for (const image of [looks.base!.assetId, ...looks.list.map((l) => l.assetId)]) {
        expect(image).toBeTruthy();
        expect(image).not.toBe(awake);
        expect((await gm.get(`/api/assets/${image}`)).status).toBe(200);
      }
    }
  });

  it('neuer Bogen setzt aufs Grundbild zurück; neues Porträt kommt mit dem Grundbild', async () => {
    const { alex, adv, g, a, run, make, dress, look, now, asleep } = await setup();
    const made = await a.act(
      { type: 'character.create', name: 'Ada', templateId: 'free', ownerPlayerId: null },
      (m) => !!charOf(m),
    );
    const ada = charOf(made)!.id;
    const tok = await make('Figur', { assetId: null });
    const ids = await dress(tok.id);
    await run(g, { type: 'token.update', id: tok.id, characterId: ada });
    await look(g, tok.id, ids.sleep);
    const f = new FormData();
    const png = await sharp({ create: { width: 9, height: 9, channels: 3, background: 'lime' } })
      .png()
      .toBuffer();
    f.append('file', new Blob([new Uint8Array(png)], { type: 'image/png' }), 'ich.png');
    const r = await alex.request('POST', `/api/adventures/${adv.id}/characters/${ada}/portrait`, f);
    expect(now(tok.id).asset_id).toBe(asleep);
    await look(g, tok.id, null);
    expect(now(tok.id).asset_id).toBe(r.json.portrait);
    await look(g, tok.id, ids.sleep);
    // Gelöst oder Bogen gelöscht: Das Porträt bleibt wie bei jeder Figur sichtbar.
    await run(g, { type: 'token.update', id: tok.id, characterId: null });
    expect(now(tok.id).asset_id).toBe(r.json.portrait);
    await run(g, { type: 'token.update', id: tok.id, characterId: ada });
    await look(g, tok.id, ids.sleep);
    await run(g, { type: 'character.delete', id: ada });
    expect(now(tok.id).asset_id).toBe(r.json.portrait);
  });
});
