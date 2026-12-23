import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  HOUR,
  type Character,
  type ClientMessage,
  type Message,
  type ServerMessage,
  type SpellLight,
  type Token,
} from '@vtt/shared';
import { Client, createAdventure, joinPlayer, setupGm, startServer, type Server } from './helpers';
import { serverCtx } from '../src/actions';
import { sweepTorches } from '../src/torches';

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
const msgOf = (m: ServerMessage): Message | null => (m.type === 'message' ? m.item : null);
const failed = (code: string) => (m: ServerMessage) => m.type === 'error' && m.code === code;

const sweep = (seconds: number) =>
  sweepTorches(srv.db, srv.rooms, seconds, (id) => serverCtx(srv.db, srv.rooms, id));

async function setup(templateId: string, items: { name: string; qty: number }[]) {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const bea = await joinPlayer(srv.base, adv.inviteToken, 'Bea');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  const b = await Client.connect(srv.base, adv.id, bea);
  open.push(g, a, b);
  const newScene = async (name: string) => {
    const m = await g.act(
      { type: 'scene.create', name },
      (x) =>
        x.type === 'upsert' && x.kind === 'scene' && (x.item as { name: string }).name === name,
    );
    const id = (m as { item: { id: string } }).item.id;
    // Die erste Szene ist gleich aktiv.
    const active = srv.db.prepare('SELECT active_scene_id AS id FROM adventures').get();
    if ((active as { id: string }).id !== id) {
      const shown = a.next(
        (x) => x.type === 'snapshot' || (x.type === 'upsert' && x.item.id === id),
      );
      g.send({ type: 'scene.activate', id });
      await shown;
    }
    await g.act(
      { type: 'fog.update', sceneId: id, enabled: false },
      (x) => x.type === 'upsert' && x.kind === 'scene' && x.item.id === id,
    );
    return id;
  };
  await newScene('Gruft');
  const sheet = charOf(
    await a.act(
      { type: 'character.create', name: 'Alrik', templateId, ownerPlayerId: null },
      (m) => charOf(m)?.name === 'Alrik',
    ),
  )!;
  // Direkt in die Datenbank: hier zählt nur der Vorrat, nicht das Bearbeiten des Bogens.
  srv.db
    .prepare('UPDATE characters SET items = ? WHERE id = ?')
    .run(
      JSON.stringify(
        items.map((i) => ({ kind: 'item', note: '', roll: '', uses: null, usesMax: null, ...i })),
      ),
      sheet.id,
    );
  const place = async () =>
    tokOf(
      await a.act(
        { type: 'character.place', id: sheet.id, x: 100, y: 100 },
        (m) => tokOf(m)?.name === 'Alrik',
      ),
    )!;
  const tok = await place();
  const light = (c: Client, source: 'torch' | 'lantern' | 'candle' = 'torch', id = tok.id) =>
    c.act({ type: 'torch.light', id, source }, (m) => !!tokOf(m)?.burn?.lit);
  const npc = tokOf(
    await g.act(
      {
        type: 'token.create',
        sceneId: tok.sceneId,
        name: 'Wache',
        assetId: null,
        color: '#aa3333',
        x: 200,
        y: 200,
        size: 1,
        hidden: false,
        ownerPlayerId: null,
      },
      (m) => tokOf(m)?.name === 'Wache',
    ),
  )!;
  return { gm, g, a, b, adv, tok, npc, sheet, light, newScene, place };
}

const rowOf = (id: string) => {
  const r = srv.db.prepare('SELECT light, burn FROM tokens WHERE id = ?').get(id) as {
    light: number;
    burn: string | null;
  };
  return { light: r.light, burn: r.burn ? (JSON.parse(r.burn) as Token['burn']) : null };
};

describe('Fackeln brennen ab', () => {
  it('anzünden verbraucht die Fackel, Spielzeit brennt sie ab', async () => {
    const { g, a, b, tok, light } = await setup('dnd5e', [{ name: 'Fackel', qty: 1 }]);
    const used = a.next((m) => charOf(m)?.items[0]?.qty === 0);
    const lit = tokOf(await light(a))!;
    expect(lit).toMatchObject({
      light: 4,
      burn: { source: 'torch', clock: 'game', left: HOUR, lit: true },
    });
    await used;

    const warned = b.next((m) => msgOf(m)?.i18n?.key === 'logBurnWarn_torch');
    g.send({ type: 'time.advance', seconds: 50 * 60 });
    expect(msgOf(await warned)!.i18n!.params).toEqual({ name: 'Alrik', n: 10 });

    // Echte Zeit lässt diese Fackel in Ruhe.
    sweep(HOUR);
    expect(rowOf(tok.id).burn?.left).toBe(600);

    const out = b.next((m) => msgOf(m)?.i18n?.key === 'logBurnOut_torch');
    const dark = b.next((m) => tokOf(m)?.id === tok.id && tokOf(m)!.light === 0);
    g.send({ type: 'time.advance', seconds: 600 });
    await out;
    expect(tokOf(await dark)!.burn).toBeUndefined();
    // Kein Vorrat mehr.
    await a.act({ type: 'torch.light', id: tok.id, source: 'torch' }, failed('noLightSource'));
  });

  it('löschen behält die Restzeit, wieder anzünden kostet nichts', async () => {
    const { g, a, tok, light } = await setup('dnd5e', [{ name: 'Fackel', qty: 1 }]);
    await light(a);
    await g.act({ type: 'time.advance', seconds: 1200 }, (m) => tokOf(m)?.burn?.left === 2400);
    const off = tokOf(
      await a.act({ type: 'torch.out', id: tok.id }, (m) => tokOf(m)?.burn?.lit === false),
    )!;
    expect(off.light).toBe(0);
    await g.act({ type: 'time.advance', seconds: HOUR }, (m) => m.type === 'time');
    expect(tokOf(await light(a))!.burn?.left).toBe(2400);
  });

  it('Shadowdark: echte Zeit, ruht bei Pause und leerem Tisch', async () => {
    const { g, a, b, tok, light } = await setup('shadowdark', [{ name: 'Fackel', qty: 2 }]);
    expect(tokOf(await light(a))).toMatchObject({ light: 6, burn: { clock: 'real' } });
    const left = () => rowOf(tok.id).burn!.left;
    const start = left();
    await g.act({ type: 'time.advance', seconds: HOUR }, (m) => m.type === 'time');
    expect(left()).toBeGreaterThan(start - 60);

    const before = left();
    const minute = b.next((m) => tokOf(m)?.id === tok.id);
    sweep(600);
    expect(left()).toBe(before - 600);
    await minute;

    await g.act({ type: 'game.pause', paused: true }, (m) => m.type === 'upsert');
    await a.act({ type: 'torch.light', id: tok.id, source: 'torch' }, failed('gamePaused'));
    sweep(600);
    expect(left()).toBe(before - 600);
    await g.act({ type: 'game.pause', paused: false }, (m) => m.type === 'upsert');

    // Ohne Spieler am Tisch bereitet die SL nur vor.
    const alone = g.next((m) => m.type === 'presence' && m.online.length === 1);
    a.close();
    b.close();
    await alone;
    sweep(600);
    expect(left()).toBe(before - 600);
  });

  it('Rechte: fremde Figuren nicht, SL auch ohne Vorrat; NSC-Restzeit bleibt geheim', async () => {
    const { g, a, b, tok, npc, light } = await setup('dnd5e', []);
    const deny = (c: Client, msg: ClientMessage) => c.act(msg, failed('notFound'));
    await deny(b, { type: 'torch.light', id: tok.id, source: 'torch' });
    await deny(a, { type: 'torch.light', id: npc.id, source: 'torch' });
    await a.act({ type: 'torch.light', id: tok.id, source: 'lantern' }, failed('noLanternOil'));

    const seen = a.next((m) => tokOf(m)?.id === npc.id && tokOf(m)!.light === 4);
    await light(g, 'torch', npc.id);
    expect(tokOf(await seen)!.burn).toBeUndefined();
    const since = a.messages.length;
    await g.act(
      { type: 'time.advance', seconds: HOUR },
      (m) => msgOf(m)?.i18n?.key === 'logBurnOut_torch',
    );
    const got = await a.settle(since);
    expect(got.some((m) => msgOf(m)?.i18n?.key?.startsWith('logBurn'))).toBe(false);
  });

  it('Licht von Hand beendet das Abbrennen; Rückgängig holt keine Fackel zurück', async () => {
    const { g, a, tok, light } = await setup('dnd5e', [{ name: 'Fackel', qty: 2 }]);
    await light(a);
    await g.act({ type: 'token.move', id: tok.id, x: 150, y: 100 }, (m) => tokOf(m)?.x === 150);
    await g.act({ type: 'time.advance', seconds: HOUR }, (m) => tokOf(m)?.light === 0);
    await g.act({ type: 'history.undo' }, (m) => tokOf(m)?.x === 100);
    expect(rowOf(tok.id)).toEqual({ light: 0, burn: null });

    await light(a);
    await g.act({ type: 'token.update', id: tok.id, light: 12 }, (m) => tokOf(m)?.light === 12);
    expect(rowOf(tok.id)).toEqual({ light: 12, burn: null });
    await a.act({ type: 'torch.light', id: tok.id, source: 'torch' }, failed('lightFixed'));

    // Versehentlich gestellt: Rückgängig bringt die brennende Fackel zurück, Wiederholen das Licht.
    await g.act({ type: 'history.undo' }, (m) => tokOf(m)?.light === 4);
    expect(rowOf(tok.id)).toMatchObject({ light: 4, burn: { lit: true } });
    await g.act({ type: 'history.redo' }, (m) => tokOf(m)?.light === 12);
    expect(rowOf(tok.id)).toEqual({ light: 12, burn: null });
  });

  it('Fackel geht auf die neue Szene mit', async () => {
    const { a, tok, light, newScene, place } = await setup('dnd5e', [{ name: 'Fackel', qty: 1 }]);
    await light(a);
    await newScene('Keller');
    const next = await place();
    expect(next.id).not.toBe(tok.id);
    expect(next).toMatchObject({ light: 4, burn: { left: HOUR, lit: true } });
    expect(rowOf(tok.id)).toEqual({ light: 0, burn: null });
  });

  it('Platzieren zurücknehmen und wiederholen: genau eine Fackel', async () => {
    const { g, a, tok, sheet, light, newScene } = await setup('dnd5e', [
      { name: 'Fackel', qty: 1 },
    ]);
    await light(a);
    const sceneId = await newScene('Keller');
    const placed = tokOf(
      await g.act(
        { type: 'character.place', id: sheet.id, x: 100, y: 100 },
        (m) => tokOf(m)?.sceneId === sceneId,
      ),
    )!;
    expect(rowOf(tok.id).burn).toBeNull();
    await g.act({ type: 'history.undo' }, (m) => m.type === 'remove' && m.id === placed.id);
    expect(rowOf(tok.id)).toMatchObject({ light: 4, burn: { lit: true } });
    await g.act({ type: 'history.redo' }, (m) => tokOf(m)?.id === placed.id);
    expect(rowOf(tok.id)).toEqual({ light: 0, burn: null });
    expect(rowOf(placed.id)).toMatchObject({ light: 4, burn: { lit: true } });
  });

  it('Export und Import behalten die Restzeit', async () => {
    const { gm, g, a, adv, tok, light } = await setup('dnd5e', [{ name: 'Fackel', qty: 1 }]);
    await light(a);
    await g.act({ type: 'time.advance', seconds: 600 }, (m) => tokOf(m)?.burn?.left === 3000);
    const exp = await gm.get(`/api/adventures/${adv.id}/export`);
    const form = new FormData();
    form.append('file', new Blob([await exp.raw.arrayBuffer()]), 'a.zip');
    const imp = await gm.request('POST', '/api/import', form);
    expect(imp.json).toHaveProperty('adventure');
    const copy = srv.db
      .prepare("SELECT id FROM tokens WHERE name = 'Alrik' AND id != ?")
      .get(tok.id) as { id: string };
    expect(rowOf(copy.id)).toMatchObject({ light: 4, burn: { left: 3000, lit: true } });
  });
});

describe('Licht-Zauber', () => {
  const cast = (
    c: Client,
    as: string,
    targetId: string,
    light: SpellLight = 'light',
  ): Promise<ServerMessage[]> => {
    const since = c.messages.length;
    c.send({ type: 'spell.light', label: 'Licht', as, light, targetId });
    return c.settle(since);
  };
  const run = (c: Client, msg: ClientMessage) => {
    const since = c.messages.length;
    c.send(msg);
    return c.settle(since);
  };

  it('leuchtet, läuft auch abgedeckt weiter und erlischt nach einer Stunde', async () => {
    const { g, a, b, tok, sheet } = await setup('dnd5e', []);
    await cast(a, sheet.id, tok.id);
    expect(rowOf(tok.id)).toMatchObject({
      light: 4,
      burn: { source: 'light', clock: 'game', left: HOUR, lit: true, caster: sheet.id },
    });
    // Den Wirker erfährt nur die SL.
    const seen = b.messages.map(tokOf).filter((t) => t?.burn);
    expect(seen.at(-1)!.burn).not.toHaveProperty('caster');

    await run(a, { type: 'torch.out', id: tok.id });
    expect(rowOf(tok.id).light).toBe(0);
    await run(g, { type: 'time.advance', seconds: HOUR / 2 });
    await run(a, { type: 'torch.light', id: tok.id, source: 'light' });
    expect(rowOf(tok.id)).toMatchObject({ light: 4, burn: { left: HOUR / 2, lit: true } });

    const out = b.next((m) => msgOf(m)?.i18n?.key === 'logBurnOut_light');
    await run(g, { type: 'time.advance', seconds: HOUR / 2 });
    await out;
    expect(rowOf(tok.id)).toEqual({ light: 0, burn: null });
  });

  it('erneut gewirkt endet das alte Licht, Dauerhafte Flamme brennt ewig', async () => {
    const { g, a, tok, npc, sheet } = await setup('dnd5e', []);
    await cast(a, sheet.id, tok.id);
    await cast(a, sheet.id, npc.id);
    expect(rowOf(tok.id)).toEqual({ light: 0, burn: null });
    expect(rowOf(npc.id).light).toBe(4);

    await cast(a, sheet.id, tok.id, 'continualFlame');
    await run(g, { type: 'time.advance', seconds: 100 * HOUR });
    expect(rowOf(tok.id)).toMatchObject({ light: 4, burn: { clock: 'never', lit: true } });
    expect(rowOf(npc.id).light).toBe(0);
  });

  it('lehnt Unerlaubtes ab: fremder Wirker, SL-Licht, helleres Licht, nur am Wirker', async () => {
    const { g, a, b, tok, npc, sheet, light } = await setup('dnd5e', [{ name: 'Fackel', qty: 1 }]);
    await cast(b, sheet.id, tok.id);
    expect(rowOf(tok.id).burn).toBeNull();
    // Ohne gewirkten Zauber gibt es nichts freizugeben.
    const none = await run(a, { type: 'torch.light', id: tok.id, source: 'daylight' });
    expect(none.some(failed('noLightSource'))).toBe(true);
    expect((await cast(a, sheet.id, npc.id, 'fireShield')).some(failed('lightSelf'))).toBe(true);
    await light(a);
    expect((await cast(a, sheet.id, tok.id)).some(failed('lightBrighter'))).toBe(true);
    await cast(a, sheet.id, tok.id, 'daylight');
    expect(rowOf(tok.id)).toMatchObject({ light: 12, burn: { source: 'daylight' } });
    await run(a, { type: 'torch.out', id: tok.id });
    expect((await cast(a, sheet.id, tok.id)).some(failed('lightCovered'))).toBe(true);
    expect(rowOf(tok.id).burn).toMatchObject({ source: 'daylight', lit: false });
    await run(g, { type: 'token.update', id: npc.id, light: 3 });
    expect((await cast(a, sheet.id, npc.id)).some(failed('lightFixed'))).toBe(true);
    await run(g, { type: 'game.pause', paused: true });
    expect((await cast(a, sheet.id, tok.id)).some(failed('gamePaused'))).toBe(true);
  });

  it('Shadowdark: eine Stunde echte Zeit', async () => {
    const { a, tok, sheet } = await setup('shadowdark', []);
    await cast(a, sheet.id, tok.id);
    expect(rowOf(tok.id)).toMatchObject({ light: 6, burn: { clock: 'real', left: HOUR } });
    sweep(HOUR);
    expect(rowOf(tok.id)).toEqual({ light: 0, burn: null });
  });
});
