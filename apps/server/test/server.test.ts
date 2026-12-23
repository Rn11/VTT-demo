import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { strToU8, zipSync } from 'fflate';
import type { ClientMessage, ServerMessage } from '@vtt/shared';

type Segment = [number, number, number, number];
import { attackD20 } from '@vtt/shared';
import {
  Agent,
  Client,
  createAdventure,
  joinPlayer,
  setupGm,
  startServer,
  type Server,
} from './helpers';
import { CHARACTER_MAX_PER_PLAYER } from '../src/actions';
import { WS_MAX_PER_VIEWER } from '../src/rooms';

let srv: Server;
const open: Client[] = [];
const connect = async (...args: Parameters<typeof Client.connect>) => {
  const c = await Client.connect(...args);
  open.push(c);
  return c;
};

beforeEach(async () => {
  srv = await startServer();
});
afterEach(async () => {
  open.splice(0).forEach((c) => c.close());
  await srv.close();
});

const isError = (m: ServerMessage) => m.type === 'error';
/** Figuren, die ein Client gerade kennt: letzter Gesamtzustand plus spätere upsert/remove. */
const knownTokens = (c: Client): string[] => {
  const last = c.messages.map((m) => m.type).lastIndexOf('snapshot');
  const ids = new Set(c.state.tokens.map((t) => t.id));
  for (const m of c.messages.slice(last + 1)) {
    if (m.type === 'upsert' && m.kind === 'token') ids.add(m.item.id);
    if (m.type === 'remove' && m.kind === 'token') ids.delete(m.id);
  }
  return [...ids];
};

describe('Konten', () => {
  it('erlaubt die Einrichtung nur einmal und prüft Passwörter', async () => {
    const me = await new Agent(srv.base).get('/api/me');
    expect(me.json.needsSetup).toBe(true);
    await setupGm(srv.base);
    expect(
      (await new Agent(srv.base).post('/api/setup', { name: 'B', password: 'geheim123' })).status,
    ).toBe(403);
    expect(
      (await new Agent(srv.base).post('/api/login', { name: 'Leitung', password: 'falsch!!' }))
        .status,
    ).toBe(401);
    const ok = new Agent(srv.base);
    expect((await ok.post('/api/login', { name: 'leitung', password: 'geheim123' })).status).toBe(
      200,
    );
    expect((await ok.get('/api/me')).json.gm.name).toBe('Leitung');
  });

  it('verweigert Abenteuer ohne Anmeldung und fremde Abenteuer', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm);
    const anon = await new Agent(srv.base).get('/api/adventures');
    expect(anon.status).toBe(401);
    expect(anon.json).toMatchObject({
      code: 'loginRequired',
      error: 'Bitte als Spielleiter anmelden.',
    });
    await gm.post('/api/gms', { name: 'Zweite', password: 'geheim456' });
    const other = new Agent(srv.base);
    await other.post('/api/login', { name: 'Zweite', password: 'geheim456' });
    expect((await other.request('DELETE', `/api/adventures/${adv.id}`)).status).toBe(404);
    expect((await other.get(`/api/adventures/${adv.id}/export`)).status).toBe(404);
  });
});

describe('Sichtbarkeit', () => {
  it('gibt Spielern keine Geheimnisse des Spielleiters', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm, true);
    const player = await joinPlayer(srv.base, adv.inviteToken, 'Alex');

    const g = await connect(srv.base, adv.id, gm);
    const p = await connect(srv.base, adv.id, player);

    expect(g.state.me.role).toBe('gm');
    expect(g.state.tokens.some((t) => t.hidden)).toBe(true);
    expect(g.state.notes.length).toBe(1);
    expect(g.state.handouts.length).toBe(1);
    expect(g.state.adventure.inviteToken).toBeTruthy();

    expect(p.state.me.role).toBe('player');
    expect(p.state.tokens.length).toBe(g.state.tokens.length - 1);
    expect(p.state.tokens.some((t) => t.hidden)).toBe(false);
    expect(p.state.notes).toEqual([]);
    expect(p.state.handouts).toEqual([]);
    expect(p.state.assets).toEqual([]);
    expect(p.state.adventure.inviteToken).toBeUndefined();
    const raw = JSON.stringify(p.messages);
    expect(raw).not.toContain('Lauerndes Ungeheuer');
    expect(raw).not.toContain('Was hier passiert');
    expect(raw).not.toContain(adv.inviteToken);
  });

  it('deckt Handouts gezielt auf und wieder zu', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm, true);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const kim = await joinPlayer(srv.base, adv.inviteToken, 'Kim');
    const g = await connect(srv.base, adv.id, gm);
    const a = await connect(srv.base, adv.id, alex);
    const k = await connect(srv.base, adv.id, kim);
    const handout = g.state.handouts[0]!;
    const alexId = a.state.me.playerId!;

    const kSince = k.messages.length;
    // Spieler dürfen Handouts nicht selbst aufdecken …
    const denied = await a.act(
      { type: 'handout.update', id: handout.id, visibility: 'all' },
      isError,
    );
    expect(denied.type).toBe('error');
    expect(denied.type === 'error' && denied.code).toBe('forbidden');

    // … der Spielleiter darf.
    const revealed = a.next((m) => m.type === 'upsert' && m.kind === 'handout');
    g.send({ type: 'handout.update', id: handout.id, visibility: 'some', playerIds: [alexId] });
    const m = (await revealed) as Extract<ServerMessage, { type: 'upsert'; kind: 'handout' }>;
    expect(m.item.title).toBe('Ein zerknitterter Brief');
    expect(m.item.playerIds).toEqual([]);
    const kimMsgs = await k.settle(kSince);
    expect(kimMsgs.some((x) => x.type === 'upsert' && x.kind === 'handout')).toBe(false);

    const hidden = a.next((x) => x.type === 'remove' && x.kind === 'handout');
    g.send({ type: 'handout.update', id: handout.id, visibility: 'none' });
    await expect(hidden).resolves.toMatchObject({ id: handout.id });
  });

  it('zeigt verdeckte Würfe nur Spielleiter und Werfendem', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const kim = await joinPlayer(srv.base, adv.inviteToken, 'Kim');
    const g = await connect(srv.base, adv.id, gm);
    const a = await connect(srv.base, adv.id, alex);
    const k = await connect(srv.base, adv.id, kim);

    const kSince = k.messages.length;
    const gmGot = g.next((m) => m.type === 'message');
    const mine = await a.act(
      { type: 'dice.roll', expression: '2W6+1', hidden: true, label: 'Heimlich' },
      (m) => m.type === 'message',
    );
    expect(mine.type === 'message' && mine.item.roll?.total).toBeGreaterThanOrEqual(3);
    expect((await gmGot).type).toBe('message');
    expect((await k.settle(kSince)).some((m) => m.type === 'message')).toBe(false);

    const err = await a.act({ type: 'dice.roll', expression: '1000d6' }, isError);
    expect(err.type === 'error' && err.message).toContain('Würfel');
    expect(err.type === 'error' && err.code).toBe('diceExpression');
  });
});

describe('Flüstern', () => {
  it('zeigt Geflüstertes nur Empfänger, Absender und Spielleitung', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const kim = await joinPlayer(srv.base, adv.inviteToken, 'Kim');
    const jo = await joinPlayer(srv.base, adv.inviteToken, 'Jo');
    const g = await connect(srv.base, adv.id, gm);
    const a = await connect(srv.base, adv.id, alex);
    const k = await connect(srv.base, adv.id, kim);
    const j = await connect(srv.base, adv.id, jo);
    const kimId = k.state.me.playerId ?? '';

    const jSince = j.messages.length;
    const gmGot = g.next((m) => m.type === 'message');
    const kimGot = k.next((m) => m.type === 'message');
    const sent = await a.act(
      { type: 'chat.send', text: 'Psst, Falle!', to: [kimId] },
      (m) => m.type === 'message',
    );
    expect(sent.type === 'message' && sent.item.whisperTo).toEqual([kimId]);
    expect((await kimGot).type).toBe('message');
    expect((await gmGot).type).toBe('message');
    expect(JSON.stringify(await j.settle(jSince))).not.toContain('Falle');

    // Nach Neuverbinden bleibt es geheim (Snapshot).
    const j2 = await connect(srv.base, adv.id, jo);
    expect(JSON.stringify(j2.state.messages)).not.toContain('Falle');
    const k2 = await connect(srv.base, adv.id, kim);
    expect(JSON.stringify(k2.state.messages)).toContain('Falle');

    // An die Spielleitung: andere Spieler sehen nichts.
    const kSince = k.messages.length;
    await a.act({ type: 'chat.send', text: 'Nur SL', to: ['gm'] }, (m) => m.type === 'message');
    expect(JSON.stringify(await k.settle(kSince))).not.toContain('Nur SL');

    // Unbekannte Empfänger werden abgelehnt.
    const err = await a.act({ type: 'chat.send', text: 'x', to: ['gibtsnicht'] }, isError);
    expect(err.type === 'error' && err.code).toBe('notFound');
  });
});

describe('Spielfiguren und Szenen', () => {
  it('lässt Spieler nur eigene Figuren bewegen', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm, true);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const g = await connect(srv.base, adv.id, gm);
    const a = await connect(srv.base, adv.id, alex);
    const token = a.state.tokens[0]!;

    const denied = await a.act({ type: 'token.move', id: token.id, x: 10, y: 10 }, isError);
    expect(denied.type).toBe('error');

    await a.act(
      { type: 'token.update', id: token.id, ownerPlayerId: a.state.me.playerId },
      isError,
    );
    const owned = a.next((m) => m.type === 'upsert' && m.kind === 'token');
    g.send({ type: 'token.update', id: token.id, ownerPlayerId: a.state.me.playerId });
    await owned;

    const seen = g.next((m) => m.type === 'upsert' && m.kind === 'token' && m.item.x === 105);
    a.send({ type: 'token.move', id: token.id, x: 105, y: 210 });
    await expect(seen).resolves.toBeTruthy();
  });

  it('versteckt Figuren beim Verbergen und zeigt beim Szenenwechsel nur die aktive Szene', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm, true);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const g = await connect(srv.base, adv.id, gm);
    const a = await connect(srv.base, adv.id, alex);
    const token = a.state.tokens[0]!;

    const gone = a.next((m) => m.type === 'remove' && m.kind === 'token');
    g.send({ type: 'token.update', id: token.id, hidden: true });
    await expect(gone).resolves.toMatchObject({ id: token.id });

    const created = await g.act(
      { type: 'scene.create', name: 'Taverne' },
      (m) => m.type === 'upsert' && m.kind === 'scene' && m.item.name === 'Taverne',
    );
    const sceneId = created.type === 'upsert' ? created.item.id : '';
    const resync = a.next((m) => m.type === 'snapshot');
    g.send({ type: 'scene.activate', id: sceneId });
    const snap = await resync;
    expect(snap.type === 'snapshot' && snap.state.scenes.map((s) => s.name)).toEqual(['Taverne']);
    expect(snap.type === 'snapshot' && snap.state.tokens).toEqual([]);

    // Maßstab der Szene erreicht die Spieler
    const scaled = a.next((m) => m.type === 'upsert' && m.kind === 'scene');
    g.send({ type: 'scene.update', id: sceneId, gridDistance: 5, gridUnit: 'ft' });
    await expect(scaled).resolves.toMatchObject({ item: { gridDistance: 5, gridUnit: 'ft' } });
  });
});

describe('Nebel des Krieges', () => {
  it('Pinselstrich deckt fremde Figuren für Spieler auf', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm, true);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const g = await connect(srv.base, adv.id, gm);
    const a = await connect(srv.base, adv.id, alex);
    const sceneId = g.state.adventure.activeSceneId!;
    const token = a.state.tokens[0]!;
    g.send({ type: 'fog.update', sceneId, enabled: true });
    await a.settle(a.messages.length);
    expect(knownTokens(a)).toEqual([]);

    const { x, y } = token;
    g.send({
      type: 'fog.update',
      sceneId,
      add: { op: 'reveal', points: [x - 200, y + 20, x + 200, y + 20], brush: 30 },
    });
    await a.settle(a.messages.length);
    expect(knownTokens(a)).toEqual([token.id]);

    g.send({ type: 'fog.update', sceneId, add: { op: 'hide', points: [x, y], brush: 10 } });
    await a.settle(a.messages.length);
    expect(knownTokens(a)).toEqual([]);
  });

  it('verbirgt fremde Figuren unter dem Nebel und zeigt aufgedeckte', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm, true);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const g = await connect(srv.base, adv.id, gm);
    const a = await connect(srv.base, adv.id, alex);
    const sceneId = g.state.adventure.activeSceneId!;
    const token = a.state.tokens[0]!;
    expect(token).toBeTruthy();

    // Spieler dürfen den Nebel nicht ändern.
    const denied = await a.act({ type: 'fog.update', sceneId, enabled: true }, isError);
    expect(denied.type).toBe('error');

    // Kein kompletter Gesamtzustand je Pinselstrich: nur Entfernen bzw. Auftauchen von Figuren.
    const sinceFog = a.messages.length;
    const fogOn = a.next((m) => m.type === 'upsert' && m.kind === 'scene');
    g.send({ type: 'fog.update', sceneId, enabled: true });
    await expect(fogOn).resolves.toMatchObject({ item: { fog: { enabled: true } } });
    const afterFog = await a.settle(sinceFog);
    expect(afterFog.some((m) => m.type === 'snapshot')).toBe(false);
    expect(knownTokens(a)).toEqual([]);
    expect(g.state.tokens.length).toBeGreaterThan(0);

    const { x, y } = token;
    g.send({
      type: 'fog.update',
      sceneId,
      add: {
        op: 'reveal',
        points: [x - 10, y - 10, x + 10, y - 10, x + 10, y + 10, x - 10, y + 10],
      },
    });
    // Auf die Figur warten statt feste Zeit: unter Last braucht der Server länger.
    await expect.poll(() => knownTokens(a), { timeout: 5000 }).toEqual([token.id]);

    // Figur wandert in den Nebel → verschwindet beim Spieler.
    const gone = a.next((m) => m.type === 'remove' && m.kind === 'token');
    g.send({ type: 'token.move', id: token.id, x: x + 500, y });
    await expect(gone).resolves.toMatchObject({ id: token.id });

    // Eigene Figuren bleiben im Nebel sichtbar.
    const own = a.next((m) => m.type === 'upsert' && m.kind === 'token');
    g.send({ type: 'token.update', id: token.id, ownerPlayerId: a.state.me.playerId });
    await expect(own).resolves.toMatchObject({ item: { id: token.id } });

    const all = a.next((m) => m.type === 'upsert' && m.kind === 'scene');
    g.send({ type: 'fog.update', sceneId, reset: 'reveal' });
    const s3 = await all;
    expect(s3.type === 'upsert' && s3.kind === 'scene' && s3.item.fog.shapes).toHaveLength(1);
    const visible = g.state.tokens.filter((t) => !t.hidden).length;
    await expect.poll(() => knownTokens(a).length, { timeout: 5000 }).toBe(visible);

    // Rückgängig nimmt den letzten Bereich weg; leerer Nebel bleibt leer.
    const undone = a.next((m) => m.type === 'upsert' && m.kind === 'scene');
    g.send({ type: 'fog.update', sceneId, undo: true });
    const s4 = await undone;
    expect(s4.type === 'upsert' && s4.kind === 'scene' && s4.item.fog.shapes).toHaveLength(0);
    await expect.poll(() => knownTokens(a), { timeout: 5000 }).toEqual([token.id]);
  });
});

describe('Zeichnen', () => {
  it('zeigt SL-Zeichnungen nur der SL und lässt Spieler nur eigene löschen', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm, true);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const kim = await joinPlayer(srv.base, adv.inviteToken, 'Kim');
    const g = await connect(srv.base, adv.id, gm);
    const a = await connect(srv.base, adv.id, alex);
    const k = await connect(srv.base, adv.id, kim);
    const sceneId = g.state.adventure.activeSceneId!;
    const base = { sceneId, color: '#ff0000', width: 3, text: '' };

    const kSince = k.messages.length;
    const secret = await g.act(
      { type: 'drawing.create', ...base, kind: 'line', points: [0, 0, 50, 50], gmOnly: true },
      (m) => m.type === 'upsert' && m.kind === 'drawing',
    );
    const secretId = secret.type === 'upsert' ? secret.item.id : '';
    const kMsgs = await k.settle(kSince);
    expect(kMsgs.some((m) => m.type === 'upsert' && m.kind === 'drawing')).toBe(false);

    // Spieler dürfen keine SL-Zeichnungen anlegen …
    const denied = await a.act(
      { type: 'drawing.create', ...base, kind: 'rect', points: [0, 0, 9, 9], gmOnly: true },
      isError,
    );
    expect(denied.type).toBe('error');

    const broken = await a.act(
      { type: 'drawing.create', ...base, kind: 'free', points: [1, 1, 2], gmOnly: false },
      isError,
    );
    expect(broken.type).toBe('error');

    // … aber eigene, die alle sehen.
    const seen = k.next((m) => m.type === 'upsert' && m.kind === 'drawing');
    a.send({
      type: 'drawing.create',
      ...base,
      kind: 'free',
      points: [1, 1, 2, 2, 3, 3],
      gmOnly: false,
    });
    const mine = await seen;
    const mineId = mine.type === 'upsert' ? mine.item.id : '';

    const notYours = await k.act({ type: 'drawing.delete', id: mineId }, isError);
    expect(notYours.type).toBe('error');
    const gone = k.next((m) => m.type === 'remove' && m.kind === 'drawing');
    a.send({ type: 'drawing.delete', id: mineId });
    await expect(gone).resolves.toMatchObject({ id: mineId });

    // Aufräumen verrät die geheime Zeichnung nicht.
    const kBefore = k.messages.length;
    const cleared = g.next((m) => m.type === 'remove' && m.kind === 'drawing');
    g.send({ type: 'drawing.clear', sceneId });
    await expect(cleared).resolves.toMatchObject({ id: secretId });
    expect((await k.settle(kBefore)).length).toBe(0);
  });
});

describe('Zauber-Schablonen', () => {
  it('Kegel und Explosion sind Zeichnungen: Spieler-Schablone sehen alle, SL-geheime nur die SL', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm, true);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const g = await connect(srv.base, adv.id, gm);
    const a = await connect(srv.base, adv.id, alex);
    const sceneId = g.state.adventure.activeSceneId!;
    const base = { sceneId, color: '#ff8800', width: 4, text: '' };

    const seen = g.next((m) => m.type === 'upsert' && m.kind === 'drawing');
    const echo = a.next((m) => m.type === 'upsert' && m.kind === 'drawing');
    a.send({ type: 'drawing.create', ...base, kind: 'cone', points: [0, 0, 90, 0], gmOnly: false });
    await expect(seen).resolves.toMatchObject({ item: { kind: 'cone', points: [0, 0, 90, 0] } });
    await echo;

    const aSince = a.messages.length;
    await g.act(
      { type: 'drawing.create', ...base, kind: 'burst', points: [5, 5, 45, 5], gmOnly: true },
      (m) => m.type === 'upsert' && m.kind === 'drawing' && m.item.kind === 'burst',
    );
    const aMsgs = await a.settle(aSince);
    expect(aMsgs.some((m) => m.type === 'upsert' && m.kind === 'drawing')).toBe(false);

    const broken = await a.act(
      { type: 'drawing.create', ...base, kind: 'burst', points: [1, 1], gmOnly: false },
      isError,
    );
    expect(broken.type).toBe('error');

    const huge = await a.act(
      { type: 'drawing.create', ...base, kind: 'burst', points: [0, 0, 90_000, 0], gmOnly: false },
      isError,
    );
    expect(huge.type).toBe('error');
  });
});

describe('Wände', () => {
  it('Spieler laufen nicht durch Wände oder geschlossene Türen, die SL schon', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm, true);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const g = await connect(srv.base, adv.id, gm);
    const a = await connect(srv.base, adv.id, alex);
    const sceneId = g.state.adventure.activeSceneId!;
    const token = a.state.tokens[0]!;
    const isScene = (m: ServerMessage) => m.type === 'upsert' && m.kind === 'scene';
    const movedTo = (x: number) => (m: ServerMessage) =>
      m.type === 'upsert' && m.kind === 'token' && m.item.x === x;
    await g.act(
      { type: 'token.update', id: token.id, ownerPlayerId: a.state.me.playerId },
      (m) => m.type === 'upsert' && m.kind === 'token',
    );
    // Wand rechts der Figur, darin eine Tür.
    const wx = token.x + 50;
    await g.act(
      { type: 'walls.update', sceneId, add: [wx, token.y - 300, wx, token.y - 20] },
      isScene,
    );
    const withDoor = await g.act(
      { type: 'walls.update', sceneId, addDoor: [wx, token.y - 20, wx, token.y + 300] },
      (m) => isScene(m) && m.kind === 'scene' && m.item.doors.length === 1,
    );
    if (withDoor.type !== 'upsert' || withDoor.kind !== 'scene') throw new Error('Szene erwartet');
    const door = withDoor.item.doors[0]!;

    const blocked = await a.act(
      { type: 'token.move', id: token.id, x: token.x + 100, y: token.y },
      isError,
    );
    expect(blocked.type === 'error' && blocked.code).toBe('blockedByWall');
    // Diesseits der Wand geht es.
    await a.act(
      { type: 'token.move', id: token.id, x: token.x + 20, y: token.y },
      movedTo(token.x + 20),
    );
    // Tür auf → durch.
    await g.act({ type: 'door.toggle', sceneId, id: door.id, open: true }, isScene);
    await a.act(
      { type: 'token.move', id: token.id, x: token.x + 100, y: token.y },
      movedTo(token.x + 100),
    );
    // Tür zu: zurück nur für die SL.
    await g.act({ type: 'door.toggle', sceneId, id: door.id, open: false }, isScene);
    const back = await a.act({ type: 'token.move', id: token.id, x: token.x, y: token.y }, isError);
    expect(back.type === 'error' && back.code).toBe('blockedByWall');
    await g.act({ type: 'token.move', id: token.id, x: token.x, y: token.y }, movedTo(token.x));
  });

  it('nur die SL zeichnet Wände; alle sehen sie für das Licht', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm, true);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const g = await connect(srv.base, adv.id, gm);
    const a = await connect(srv.base, adv.id, alex);
    const sceneId = g.state.adventure.activeSceneId!;
    const wallsOf = (m: ServerMessage) =>
      m.type === 'upsert' && m.kind === 'scene' ? m.item.walls : undefined;

    const seen = a.next((m) => (wallsOf(m)?.length ?? 0) === 2);
    g.send({ type: 'walls.update', sceneId, add: [0, 0, 100, 0, 100, 100] });
    expect(wallsOf(await seen)).toEqual([
      [0, 0, 100, 0],
      [100, 0, 100, 100],
    ]);

    const undone = await g.act(
      { type: 'walls.update', sceneId, undo: 1 },
      (m) => wallsOf(m)?.length === 1,
    );
    expect(wallsOf(undone)).toEqual([[0, 0, 100, 0]]);

    const denied = await a.act({ type: 'walls.update', sceneId, clear: true }, isError);
    expect(denied.type === 'error' && denied.code).toBe('forbidden');

    const odd = await g.act({ type: 'walls.update', sceneId, add: [0, 0, 5] }, isError);
    expect(odd.type).toBe('error');

    const cleared = await g.act(
      { type: 'walls.update', sceneId, clear: true },
      (m) => wallsOf(m)?.length === 0,
    );
    expect(wallsOf(cleared)).toEqual([]);
  });
});

describe('Türen', () => {
  it('SL setzt Türen; Spieler öffnen sie nur in der laufenden Szene', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm, true);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const g = await connect(srv.base, adv.id, gm);
    const a = await connect(srv.base, adv.id, alex);
    const sceneId = g.state.adventure.activeSceneId!;
    const doorsOf = (m: ServerMessage) =>
      m.type === 'upsert' && m.kind === 'scene' && m.item.id === sceneId ? m.item.doors : undefined;

    const seen = a.next((m) => doorsOf(m)?.length === 1);
    g.send({ type: 'walls.update', sceneId, addDoor: [10, 10, 10, 60] });
    const [door] = doorsOf(await seen)!;
    expect(door).toMatchObject({ x1: 10, y1: 10, x2: 10, y2: 60, open: false });

    // Ohne eigene Figur in der Nähe: zu weit weg.
    const far = await a.act({ type: 'door.toggle', sceneId, id: door!.id, open: true }, isError);
    expect(far.type === 'error' && far.code).toBe('doorTooFar');
    const tok = a.state.tokens[0]!;
    await g.act(
      { type: 'token.update', id: tok.id, ownerPlayerId: a.state.me.playerId },
      (m) => m.type === 'upsert' && m.kind === 'token',
    );
    await g.act(
      { type: 'token.move', id: tok.id, x: 30, y: 35 },
      (m) => m.type === 'upsert' && m.kind === 'token' && m.item.x === 30,
    );

    const opened = await a.act(
      { type: 'door.toggle', sceneId, id: door!.id, open: true },
      (m) => doorsOf(m)?.[0]?.open === true,
    );
    expect(doorsOf(opened)?.[0]?.open).toBe(true);

    // Wiederverbinden: Zustand bleibt erhalten.
    const a2 = await connect(srv.base, adv.id, alex);
    expect(a2.state.scenes.find((x) => x.id === sceneId)!.doors[0]!.open).toBe(true);

    const noDoor = await a.act(
      { type: 'door.toggle', sceneId, id: 'gibt-es-nicht', open: true },
      isError,
    );
    expect(noDoor.type === 'error' && noDoor.code).toBe('notFound');

    for (const bad of [
      { type: 'walls.update', sceneId, addDoor: [0, 0, 50, 5] },
      { type: 'walls.update', sceneId, removeDoor: door!.id },
    ] satisfies ClientMessage[]) {
      const denied = await a.act(bad, isError);
      expect(denied.type === 'error' && denied.code).toBe('forbidden');
    }
    const tiny = await g.act({ type: 'walls.update', sceneId, addDoor: [0, 0, 2, 2] }, isError);
    expect(tiny.type).toBe('error');

    // Andere Szene: Spieler dürfen dort keine Türen bedienen.
    const other = (await g.act(
      { type: 'scene.create', name: 'Keller' },
      (m) => m.type === 'upsert' && m.kind === 'scene' && m.item.name === 'Keller',
    )) as Extract<ServerMessage, { type: 'upsert' }>;
    const otherId = (other.item as { id: string }).id;
    const otherDoor = await g.act(
      { type: 'walls.update', sceneId: otherId, addDoor: [0, 0, 0, 40] },
      (m) => m.type === 'upsert' && m.kind === 'scene' && m.item.id === otherId,
    );
    const otherDoorId =
      otherDoor.type === 'upsert' && otherDoor.kind === 'scene' ? otherDoor.item.doors[0]!.id : '';
    const elsewhere = await a.act(
      { type: 'door.toggle', sceneId: otherId, id: otherDoorId, open: true },
      isError,
    );
    expect(elsewhere.type === 'error' && elsewhere.code).toBe('forbidden');

    const removed = await g.act(
      { type: 'walls.update', sceneId, removeDoor: door!.id },
      (m) => doorsOf(m)?.length === 0,
    );
    expect(doorsOf(removed)).toEqual([]);

    // Alles löschen nimmt auch Türen mit.
    await g.act(
      { type: 'walls.update', sceneId, addDoor: [0, 0, 0, 40] },
      (m) => doorsOf(m)?.length === 1,
    );
    const cleared = await g.act(
      { type: 'walls.update', sceneId, clear: true },
      (m) => doorsOf(m)?.length === 0,
    );
    expect(doorsOf(cleared)).toEqual([]);
  });
});

describe('Licht und Dunkelheit', () => {
  it('speichert Dunkelheit und Lichtradius; Licht versteckter Figuren erreicht Spieler nicht', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm, true);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const g = await connect(srv.base, adv.id, gm);
    const a = await connect(srv.base, adv.id, alex);
    const sceneId = g.state.adventure.activeSceneId!;

    const dark = a.next((m) => m.type === 'upsert' && m.kind === 'scene');
    g.send({ type: 'scene.update', id: sceneId, darkness: 0.8 });
    await expect(dark).resolves.toMatchObject({ item: { darkness: 0.8 } });

    const rain = a.next((m) => m.type === 'upsert' && m.kind === 'scene');
    g.send({ type: 'scene.update', id: sceneId, weather: 'rain' });
    await expect(rain).resolves.toMatchObject({ item: { weather: 'rain', darkness: 0.8 } });
    const badWeather = await g.act(
      { type: 'scene.update', id: sceneId, weather: 'hail' } as never,
      isError,
    );
    expect(badWeather.type).toBe('error');

    const flies = a.next((m) => m.type === 'upsert' && m.kind === 'scene');
    g.send({ type: 'scene.update', id: sceneId, particles: 'fireflies' });
    await expect(flies).resolves.toMatchObject({
      item: { particles: 'fireflies', weather: 'rain' },
    });
    const badParticles = await g.act(
      { type: 'scene.update', id: sceneId, particles: 'confetti' } as never,
      isError,
    );
    expect(badParticles.type).toBe('error');
    const playerTry = await a.act({ type: 'scene.update', id: sceneId, particles: 'ash' }, isError);
    expect(playerTry.type).toBe('error');

    const torch = g.state.tokens.find((t) => !t.hidden && t.sceneId === sceneId)!;
    const lit = a.next((m) => m.type === 'upsert' && m.kind === 'token');
    g.send({ type: 'token.update', id: torch.id, light: 4 });
    await expect(lit).resolves.toMatchObject({ item: { id: torch.id, light: 4 } });

    const secret = g.state.tokens.find((t) => t.hidden)!;
    const aSince = a.messages.length;
    await g.act(
      { type: 'token.update', id: secret.id, light: 6 },
      (m) => m.type === 'upsert' && m.kind === 'token' && m.item.id === secret.id,
    );
    const aMsgs = await a.settle(aSince);
    expect(aMsgs.some((m) => m.type === 'upsert' && m.kind === 'token')).toBe(false);

    const denied = await a.act({ type: 'token.update', id: torch.id, light: 1 }, isError);
    expect(denied.type).toBe('error');
    const tooBright = await g.act({ type: 'token.update', id: torch.id, light: 99 }, isError);
    expect(tooBright.type).toBe('error');

    // Dunkelsicht: SL setzt sie, Spieler nicht; Grenze wie beim Licht.
    // Fremde Dunkelsicht bleibt SL-Wissen (Spieler sehen 0).
    const dv = a.next((m) => m.type === 'upsert' && m.kind === 'token');
    const dvGm = g.next((m) => m.type === 'upsert' && m.kind === 'token');
    g.send({ type: 'token.update', id: torch.id, darkvision: 12 });
    await expect(dvGm).resolves.toMatchObject({ item: { id: torch.id, darkvision: 12 } });
    await expect(dv).resolves.toMatchObject({ item: { id: torch.id, darkvision: 0 } });
    const dvDenied = await a.act({ type: 'token.update', id: torch.id, darkvision: 6 }, isError);
    expect(dvDenied.type).toBe('error');
    const dvTooFar = await g.act({ type: 'token.update', id: torch.id, darkvision: 99 }, isError);
    expect(dvTooFar.type).toBe('error');
  });
});

describe('Kartensignal', () => {
  it('verteilt Pings der aktiven Szene an alle, andere Szenen nur an die SL', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm, true);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const g = await connect(srv.base, adv.id, gm);
    const a = await connect(srv.base, adv.id, alex);
    const sceneId = g.state.adventure.activeSceneId!;

    const seen = g.next((m) => m.type === 'ping');
    a.send({ type: 'map.ping', sceneId, x: 10, y: 20, focus: true });
    await expect(seen).resolves.toMatchObject({ x: 10, y: 20, focus: false });

    const other = await g.act(
      { type: 'scene.create', name: 'Vorbereitung' },
      (m) => m.type === 'upsert' && m.kind === 'scene' && m.item.name === 'Vorbereitung',
    );
    const otherId = other.type === 'upsert' ? other.item.id : '';
    const since = a.messages.length;
    const gSince = g.messages.length;
    g.send({ type: 'map.ruler', sceneId: otherId, line: { ax: 0, ay: 0, bx: 5, by: 5 } });
    g.send({ type: 'map.ping', sceneId: otherId, x: 1, y: 1 });
    await g.next((m) => m.type === 'ping' && m.sceneId === otherId);
    expect((await a.settle(since)).some((m) => m.type === 'ping' || m.type === 'ruler')).toBe(
      false,
    );
    // Eigenes Lineal kommt nicht zurück; die SL sieht nur fremde.
    expect((await g.settle(gSince)).some((m) => m.type === 'ruler')).toBe(false);

    const denied = await a.act({ type: 'map.ping', sceneId: otherId, x: 1, y: 1 }, isError);
    expect(denied.type).toBe('error');
  });
});

describe('Figuren-Extras', () => {
  it('zeigt Lebenspunkte nur freigegeben und sperrt Figuren', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm, true);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const g = await connect(srv.base, adv.id, gm);
    const a = await connect(srv.base, adv.id, alex);
    const token = a.state.tokens[0]!;
    const isTok = (m: ServerMessage) => m.type === 'upsert' && m.kind === 'token';

    const secret = a.next(isTok);
    g.send({
      type: 'token.update',
      id: token.id,
      hp: 7,
      hpMax: 12,
      hpTemp: 4,
      conditions: ['poisoned'],
    });
    await expect(secret).resolves.toMatchObject({
      item: { hp: null, hpMax: null, hpTemp: null, conditions: ['poisoned'] },
    });

    const shown = a.next(isTok);
    g.send({ type: 'token.update', id: token.id, hpVisible: true });
    await expect(shown).resolves.toMatchObject({ item: { hp: 7, hpMax: 12, hpTemp: 4 } });

    const owned = a.next(isTok);
    g.send({
      type: 'token.update',
      id: token.id,
      ownerPlayerId: a.state.me.playerId,
      locked: true,
    });
    await owned;
    const denied = await a.act({ type: 'token.move', id: token.id, x: 1, y: 1 }, isError);
    expect(denied.type).toBe('error');
  });
});

describe('Nebel im Kartenbild', () => {
  const pixel = async (res: { raw: Response }, x: number, y: number) => {
    const buf = Buffer.from(await res.raw.arrayBuffer());
    const { data, info } = await sharp(buf)
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const i = (Math.floor(y) * info.width + Math.floor(x)) * info.channels;
    return { rgb: [data[i]!, data[i + 1]!, data[i + 2]!], width: info.width, height: info.height };
  };

  it('brennt den Nebel für Spieler ins Kartenbild, SL sieht das Original', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm, true);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const g = await connect(srv.base, adv.id, gm);
    const scene = g.state.scenes.find((sc) => sc.id === g.state.adventure.activeSceneId)!;
    const mapId = scene.mapAssetId!;
    expect(mapId).toBeTruthy();

    const fogOn = g.next((m) => m.type === 'upsert' && m.kind === 'scene');
    g.send({
      type: 'fog.update',
      sceneId: scene.id,
      enabled: true,
      add: {
        op: 'reveal',
        points: [
          0,
          0,
          scene.mapWidth / 2,
          0,
          scene.mapWidth / 2,
          scene.mapHeight,
          0,
          scene.mapHeight,
        ],
      },
    });
    await fogOn;

    const orig = await gm.get(`/api/assets/${mapId}`);
    const fogged = await alex.get(`/api/assets/${mapId}`);
    expect(fogged.raw.headers.get('cache-control')).toContain('no-cache');
    const o = await pixel(orig, 0, 0);
    // Rechte Hälfte (verdeckt) ist schwarz, linke Hälfte (aufgedeckt) wie im Original.
    const right = await pixel(await alex.get(`/api/assets/${mapId}`), o.width * 0.75, o.height / 2);
    expect(right.rgb).toEqual([0, 0, 0]);
    const rightOrig = await pixel(
      await gm.get(`/api/assets/${mapId}`),
      o.width * 0.75,
      o.height / 2,
    );
    expect(rightOrig.rgb).not.toEqual([0, 0, 0]);
    const leftOrig = await pixel(
      await gm.get(`/api/assets/${mapId}`),
      o.width * 0.25,
      o.height / 2,
    );
    const leftFog = await pixel(fogged, o.width * 0.25, o.height / 2);
    for (let c = 0; c < 3; c++)
      expect(Math.abs(leftFog.rgb[c]! - leftOrig.rgb[c]!)).toBeLessThan(12);
    // Auch die Vorschau verrät nichts.
    const thumb = await pixel(
      await alex.get(`/api/assets/${mapId}?thumb=1`),
      o.width * 0.75,
      o.height / 2,
    );
    expect(thumb.rgb).toEqual([0, 0, 0]);
  });

  it('gibt die Karte einer vernebelten Szene nach dem Szenenwechsel nicht unverhüllt heraus', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm, true);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const g = await connect(srv.base, adv.id, gm);
    const scene = g.state.scenes.find((sc) => sc.id === g.state.adventure.activeSceneId)!;
    const mapId = scene.mapAssetId!;
    const fogOn = g.next((m) => m.type === 'upsert' && m.kind === 'scene');
    g.send({ type: 'fog.update', sceneId: scene.id, enabled: true });
    await fogOn;
    // Antwortkörper lesen, sonst bleibt die Verbindung offen und der Server schließt nicht.
    const status = async (r: Promise<{ status: number; raw: Response }>) => {
      const res = await r;
      if (!res.raw.bodyUsed) await res.raw.arrayBuffer();
      return res.status;
    };
    expect(await status(alex.get(`/api/assets/${mapId}`))).toBe(200);

    const created = g.next(
      (m) => m.type === 'upsert' && m.kind === 'scene' && m.item.id !== scene.id,
    );
    g.send({ type: 'scene.create', name: 'Taverne' });
    const other = (await created) as Extract<ServerMessage, { type: 'upsert' }>;
    const switched = g.next(
      (m) => m.type === 'snapshot' || (m.type === 'upsert' && m.kind === 'adventure'),
    );
    g.send({ type: 'scene.activate', id: other.item.id });
    await switched;

    // Spieler kennt die ID noch, bekommt das Original aber weder ganz noch als Vorschau.
    expect(await status(alex.get(`/api/assets/${mapId}`))).toBe(404);
    expect(await status(alex.get(`/api/assets/${mapId}?thumb=1`))).toBe(404);
    expect(await status(gm.get(`/api/assets/${mapId}`))).toBe(200);
  });
});

describe('Dunkelheit im Kartenbild', () => {
  const pixelAt = async (res: { raw: Response }, x: number, y: number) => {
    const { data, info } = await sharp(Buffer.from(await res.raw.arrayBuffer()))
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const i = (Math.floor(y) * info.width + Math.floor(x)) * info.channels;
    return [data[i]!, data[i + 1]!, data[i + 2]!];
  };

  it('brennt tiefe Dunkelheit für Spieler ein, nur Lichtkreise bleiben sichtbar', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm, true);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const g = await connect(srv.base, adv.id, gm);
    const scene = g.state.scenes.find((sc) => sc.id === g.state.adventure.activeSceneId)!;
    const mapId = scene.mapAssetId!;
    // Eine sichtbare Figur mit Licht, alle anderen ohne.
    const torch = g.state.tokens.find((t) => !t.hidden)!;
    const isUp = (m: ServerMessage) => m.type === 'upsert';
    for (const t of g.state.tokens)
      await g.act({ type: 'token.update', id: t.id, light: t.id === torch.id ? 1 : 0 }, isUp);
    // Ohne Figur der Gruppe bliebe alles schwarz (`sightEyes`).
    const ownerPlayerId = g.state.players.find((p) => p.name === 'Alex')!.id;
    await g.act({ type: 'token.update', id: torch.id, ownerPlayerId }, isUp);
    await g.act({ type: 'scene.update', id: scene.id, darkness: 1 }, isUp);

    const res = await alex.get(`/api/assets/${mapId}`);
    expect(res.raw.headers.get('cache-control')).toContain('no-cache');
    const lit = await pixelAt(res, torch.x, torch.y);
    expect(lit).not.toEqual([0, 0, 0]);
    // Weit weg vom Licht: schwarz. Die Spielleitung sieht das Original.
    const fx = torch.x > scene.mapWidth / 2 ? 5 : scene.mapWidth - 5;
    const fy = torch.y > scene.mapHeight / 2 ? 5 : scene.mapHeight - 5;
    expect(await pixelAt(await alex.get(`/api/assets/${mapId}?d=1`), fx, fy)).toEqual([0, 0, 0]);
    expect(await pixelAt(await gm.get(`/api/assets/${mapId}`), fx, fy)).not.toEqual([0, 0, 0]);

    // Wand zwischen Licht und Nachbarfeld: dahinter bleibt es schwarz (wie im Browser).
    const dir = torch.x > scene.mapWidth / 2 ? -1 : 1;
    const behind = torch.x + dir * 50;
    expect(await pixelAt(await alex.get(`/api/assets/${mapId}?d=w0`), behind, torch.y)).not.toEqual(
      [0, 0, 0],
    );
    const wx = torch.x + dir * 30;
    await g.act(
      { type: 'walls.update', sceneId: scene.id, add: [wx, torch.y - 400, wx, torch.y + 400] },
      isUp,
    );
    // Schon Erkundetes bliebe sichtbar: vergessen, dann zählt nur die Sicht von jetzt.
    g.send({ type: 'explored.reset', sceneId: scene.id });
    await g.settle(g.messages.length);
    const walled = await alex.get(`/api/assets/${mapId}?d=w1`);
    expect(await pixelAt(walled, behind, torch.y)).toEqual([0, 0, 0]);
    await g.act({ type: 'walls.update', sceneId: scene.id, clear: true }, isUp);

    // Dämmerung (unter der Schwelle) bleibt unverändert.
    await g.act({ type: 'scene.update', id: scene.id, darkness: 0.5 }, isUp);
    const dusk = await alex.get(`/api/assets/${mapId}?d=2`);
    expect(dusk.raw.headers.get('cache-control')).toContain('immutable');
    await dusk.raw.arrayBuffer();

    // Tiefe Dunkelheit einer nicht aktiven Szene: Karte gar nicht für Spieler.
    await g.act({ type: 'scene.update', id: scene.id, darkness: 1 }, isUp);
    const other = (await g.act(
      { type: 'scene.create', name: 'Lichtung' },
      (m) => m.type === 'upsert' && m.kind === 'scene' && m.item.id !== scene.id,
    )) as Extract<ServerMessage, { type: 'upsert'; kind: 'scene' }>;
    await g.act({ type: 'scene.activate', id: other.item.id }, isUp);
    expect((await alex.get(`/api/assets/${mapId}?d=3`)).status).toBe(404);
  });
});

describe('Dunkelheit im Datenverkehr', () => {
  it('schickt Spielern keine Figuren und Wände aus der Dunkelheit', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm, true);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const g = await connect(srv.base, adv.id, gm);
    const scene = g.state.scenes.find((sc) => sc.id === g.state.adventure.activeSceneId)!;
    const cell = scene.gridSize;
    const isUp = (m: ServerMessage) => m.type === 'upsert';
    g.send({ type: 'fog.update', sceneId: scene.id, enabled: false });
    for (const t of g.state.tokens) g.send({ type: 'token.update', id: t.id, light: 0 });
    await g.settle(g.messages.length);
    const created = async (name: string, x: number, ownerPlayerId: string | null) => {
      const m = (await g.act(
        {
          type: 'token.create',
          sceneId: scene.id,
          name,
          assetId: null,
          color: '#aa3333',
          x,
          y: 2 * cell,
          size: 1,
          hidden: false,
          ownerPlayerId,
        },
        (x) => x.type === 'upsert' && x.kind === 'token' && x.item.name === name,
      )) as Extract<ServerMessage, { type: 'upsert'; kind: 'token' }>;
      return m.item;
    };
    const a0 = await connect(srv.base, adv.id, alex);
    const alexId = a0.state.me.playerId!;
    a0.close();
    const own = await created('Alex', 2 * cell, alexId);
    const ork = await created('Ork', 8 * cell, null);
    const near: Segment = [4 * cell, 0, 4 * cell, 4 * cell];
    const far: Segment = [
      scene.mapWidth - 100,
      scene.mapHeight - 50,
      scene.mapWidth - 20,
      scene.mapHeight - 50,
    ];
    await g.act({ type: 'walls.update', sceneId: scene.id, add: [...near] }, isUp);
    await g.act({ type: 'walls.update', sceneId: scene.id, add: [...far] }, isUp);
    await g.act({ type: 'scene.update', id: scene.id, darkness: 1 }, isUp);

    // Stockfinster, kein Licht: eigene Figur ja, Ork nein; nur ertastete Wand nah an der Figur.
    const a = await connect(srv.base, adv.id, alex);
    expect(knownTokens(a)).toContain(own.id);
    expect(knownTokens(a)).not.toContain(ork.id);
    const playerScene = () => {
      const last = [...a.messages]
        .reverse()
        .find((m) => m.type === 'upsert' && m.kind === 'scene' && m.item.id === scene.id);
      return last && last.type === 'upsert' && last.kind === 'scene'
        ? last.item
        : a.state.scenes.find((sc) => sc.id === scene.id)!;
    };
    expect(playerScene().walls).toEqual([near]);

    // Fackel an der eigenen Figur: die Wand verdeckt den Ork weiterhin.
    await g.act({ type: 'token.update', id: own.id, light: 8 }, isUp);
    await a.settle(a.messages.length);
    expect(knownTokens(a)).not.toContain(ork.id);

    // Wand weg: Ork steht im Licht und taucht auf; ferne Wand bleibt unbekannt.
    await g.act({ type: 'walls.update', sceneId: scene.id, clear: true }, isUp);
    await g.act({ type: 'walls.update', sceneId: scene.id, add: [...far] }, isUp);
    await a.settle(a.messages.length);
    expect(knownTokens(a)).toContain(ork.id);
    expect(playerScene().walls).toEqual([]);

    // Fackel aus: Ork verschwindet wieder. Leuchtender Ork bleibt sichtbar (man sieht das Licht).
    await g.act({ type: 'token.update', id: own.id, light: 0 }, isUp);
    await a.settle(a.messages.length);
    expect(knownTokens(a)).not.toContain(ork.id);
    await g.act({ type: 'token.update', id: ork.id, light: 1 }, isUp);
    await a.settle(a.messages.length);
    expect(knownTokens(a)).toContain(ork.id);
    // … aber nicht durch eine Wand (keine Sichtlinie).
    await g.act({ type: 'walls.update', sceneId: scene.id, add: [...near] }, isUp);
    await a.settle(a.messages.length);
    expect(knownTokens(a)).not.toContain(ork.id);
    await g.act({ type: 'walls.update', sceneId: scene.id, undo: 1 }, isUp);

    // Dämmerung: alles wie ohne Dunkelheit.
    await g.act({ type: 'token.update', id: ork.id, light: 0 }, isUp);
    await g.act({ type: 'scene.update', id: scene.id, darkness: 0.5 }, isUp);
    await a.settle(a.messages.length);
    expect(knownTokens(a)).toContain(ork.id);
    expect(playerScene().walls).toEqual([far]);
  });

  it('verbirgt Kampfteilnehmer im Dunkeln in Initiative-Leiste und Protokoll', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm, true);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const g = await connect(srv.base, adv.id, gm);
    const scene = g.state.scenes.find((sc) => sc.id === g.state.adventure.activeSceneId)!;
    const cell = scene.gridSize;
    const isUp = (m: ServerMessage) => m.type === 'upsert';
    const isCombat = (m: ServerMessage) => m.type === 'combat';
    g.send({ type: 'fog.update', sceneId: scene.id, enabled: false });
    for (const t of g.state.tokens) g.send({ type: 'token.update', id: t.id, light: 0 });
    await g.settle(g.messages.length);
    const a0 = await connect(srv.base, adv.id, alex);
    const alexId = a0.state.me.playerId!;
    a0.close();
    const make = async (name: string, x: number, ownerPlayerId: string | null) => {
      const m = (await g.act(
        {
          type: 'token.create',
          sceneId: scene.id,
          name,
          assetId: null,
          color: '#aa3333',
          x,
          y: 2 * cell,
          size: 1,
          hidden: false,
          ownerPlayerId,
        },
        (x) => x.type === 'upsert' && x.kind === 'token' && x.item.name === name,
      )) as Extract<ServerMessage, { type: 'upsert'; kind: 'token' }>;
      return m.item;
    };
    const own = await make('Alex', 2 * cell, alexId);
    const ork = await make('Schattenork', 9 * cell, null);
    await g.act({ type: 'scene.update', id: scene.id, darkness: 1 }, isUp);
    const added = await g.act(
      {
        type: 'combat.add',
        entries: [
          { name: 'Alex', tokenId: own.id, characterId: null, hidden: false, initiative: 12 },
          { name: 'Schattenork', tokenId: ork.id, characterId: null, hidden: false },
        ],
      },
      isCombat,
    );
    const ids = added.type === 'combat' ? added.state.combatants.map((c) => c.id) : [];
    const lastCombat = (c: Client) => {
      const m = [...c.messages].reverse().find((x) => x.type === 'combat');
      return m && m.type === 'combat' ? m.state : c.state.combat;
    };
    const names = (c: Client) => lastCombat(c).combatants.map((x) => x.name);

    // Im Dunkeln: Spieler sieht nur sich, auch nicht den Initiative-Wurf des Orks.
    const a = await connect(srv.base, adv.id, alex);
    expect(names(a)).toEqual(['Alex']);
    const before = a.messages.length;
    await g.act({ type: 'combat.roll', ids }, isCombat);
    await g.act({ type: 'combat.start' }, isCombat);
    await a.settle(before);
    expect(JSON.stringify(a.messages.slice(before))).not.toContain('Schattenork');

    // Fackel: Ork taucht in der Leiste auf; Fackel aus: wieder weg.
    await g.act({ type: 'token.update', id: own.id, light: 12 }, isUp);
    await a.settle(a.messages.length);
    expect(names(a)).toContain('Schattenork');
    await g.act({ type: 'token.update', id: own.id, light: 0 }, isUp);
    await a.settle(a.messages.length);
    expect(names(a)).toEqual(['Alex']);
    // SL sieht immer alle.
    expect(lastCombat(g).combatants).toHaveLength(2);
  });

  it('lässt Spieler mehrere Ziele angreifen/verzaubern, aber keine im Dunkeln', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm, true);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const g = await connect(srv.base, adv.id, gm);
    const scene = g.state.scenes.find((sc) => sc.id === g.state.adventure.activeSceneId)!;
    const cell = scene.gridSize;
    const isUp = (m: ServerMessage) => m.type === 'upsert';
    const msgOf = (m: ServerMessage) => (m.type === 'message' ? m.item : null);
    g.send({ type: 'fog.update', sceneId: scene.id, enabled: false });
    for (const t of g.state.tokens) g.send({ type: 'token.update', id: t.id, light: 0 });
    await g.settle(g.messages.length);
    const a0 = await connect(srv.base, adv.id, alex);
    const alexId = a0.state.me.playerId!;
    a0.close();
    const make = async (name: string, x: number, ownerPlayerId: string | null) => {
      const m = (await g.act(
        {
          type: 'token.create',
          sceneId: scene.id,
          name,
          assetId: null,
          color: '#aa3333',
          x,
          y: 2 * cell,
          size: 1,
          hidden: false,
          ownerPlayerId,
        },
        (x) => x.type === 'upsert' && x.kind === 'token' && x.item.name === name,
      )) as Extract<ServerMessage, { type: 'upsert'; kind: 'token' }>;
      return m.item;
    };
    const own = await make('Alex', 2 * cell, alexId);
    const near = await make('Goblin', 4 * cell, null);
    const far = await make('Schattenork', 20 * cell, null);
    await g.act({ type: 'scene.update', id: scene.id, darkness: 1 }, isUp);
    // Fackel: 3 Felder hell, der Ork bleibt im Dunkeln.
    await g.act({ type: 'token.update', id: own.id, light: 3 }, isUp);
    const a = await connect(srv.base, adv.id, alex);

    const attack = (targetIds: string[]) =>
      a.act(
        { type: 'dice.roll', expression: 'd20+2', attack: { targetIds } },
        (m) => isError(m) || !!msgOf(m)?.attack,
      );
    const both = await attack([near.id, far.id]);
    expect(both.type === 'error' && both.code).toBe('notFound');
    const cast = (targetIds: string[]) =>
      a.act(
        { type: 'spell.cast', label: 'Feuerball', targetIds, ability: 'dex', dc: 12, half: true },
        (m) => isError(m) || !!msgOf(m)?.save,
      );
    const castDark = await cast([near.id, far.id]);
    expect(castDark.type === 'error' && castDark.code).toBe('notFound');

    // Ork im Licht: beide Ziele gelten (Angriff und Zauber).
    await g.act({ type: 'token.update', id: far.id, light: 2 }, isUp);
    await a.settle(a.messages.length);
    const ok = msgOf(await attack([near.id, far.id]))!;
    expect(ok.attack!.targets.map((x) => x.name)).toEqual(['Goblin', 'Schattenork']);
    const spell = msgOf(await cast([near.id, far.id]))!;
    expect(spell.save!.targets.map((x) => x.name)).toEqual(['Goblin', 'Schattenork']);
  });

  it('setzt die Figur zurück, wenn sie an einer unbekannten Wand hängen bleibt', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm, true);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const g = await connect(srv.base, adv.id, gm);
    const a = await connect(srv.base, adv.id, alex);
    const scene = g.state.scenes.find((sc) => sc.id === g.state.adventure.activeSceneId)!;
    const cell = scene.gridSize;
    const isUp = (m: ServerMessage) => m.type === 'upsert';
    const own = (
      (await g.act(
        {
          type: 'token.create',
          sceneId: scene.id,
          name: 'Alex',
          assetId: null,
          color: '#3333aa',
          x: 2 * cell,
          y: 2 * cell,
          size: 1,
          hidden: false,
          ownerPlayerId: a.state.me.playerId,
        },
        (m) => m.type === 'upsert' && m.kind === 'token' && m.item.name === 'Alex',
      )) as Extract<ServerMessage, { type: 'upsert'; kind: 'token' }>
    ).item;
    const wx = 10 * cell;
    await g.act({ type: 'walls.update', sceneId: scene.id, add: [wx, 0, wx, 4 * cell] }, isUp);
    await g.act({ type: 'scene.update', id: scene.id, darkness: 1 }, isUp);
    await a.settle(a.messages.length);
    const back = a.next((m) => m.type === 'upsert' && m.kind === 'token' && m.item.id === own.id);
    const err = a.next(isError);
    a.send({ type: 'token.move', id: own.id, x: 12 * cell, y: 2 * cell });
    await expect(back).resolves.toMatchObject({ item: { x: own.x, y: own.y } });
    await expect(err).resolves.toMatchObject({ code: 'blockedByWall' });
  });
});

describe('Dateien', () => {
  it('liefert große Karten auf Wunsch verkleinert (schwache Geräte), auch vernebelt', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm, true);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const g = await connect(srv.base, adv.id, gm);
    const scene = g.state.scenes.find((sc) => sc.id === g.state.adventure.activeSceneId)!;
    const mapId = scene.mapAssetId!;
    const size = async (r: Promise<{ status: number; raw: Response }>) => {
      const res = await r;
      expect(res.status).toBe(200);
      const meta = await sharp(Buffer.from(await res.raw.arrayBuffer())).metadata();
      return Math.max(meta.width!, meta.height!);
    };
    const full = await size(gm.get(`/api/assets/${mapId}`));
    expect(full).toBeGreaterThan(1024);
    expect(await size(gm.get(`/api/assets/${mapId}?max=1024`))).toBe(1024);
    // Größer als das Original: unverändert.
    expect(await size(gm.get(`/api/assets/${mapId}?max=8192`))).toBe(full);
    // Unsinnige Werte werden abgelehnt.
    expect((await gm.get(`/api/assets/${mapId}?max=1000`)).status).toBe(400);

    const fogOn = g.next((m) => m.type === 'upsert' && m.kind === 'scene');
    g.send({ type: 'fog.update', sceneId: scene.id, enabled: true });
    await fogOn;
    expect(await size(alex.get(`/api/assets/${mapId}?f=x&max=1024`))).toBe(1024);
  });

  it('liefert Dateien nur an Mitglieder des Abenteuers', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm, true);
    const g = await connect(srv.base, adv.id, gm);
    const assetId = g.state.assets[0]!.id;
    expect((await gm.get(`/api/assets/${assetId}`)).status).toBe(200);
    expect((await new Agent(srv.base).get(`/api/assets/${assetId}`)).status).toBe(404);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const r = await alex.get(`/api/assets/${assetId}?thumb=1`);
    expect(r.status).toBe(200);
    expect(r.raw.headers.get('content-type')).toContain('image/webp');
  });

  it('lehnt unbekannte Dateitypen ab', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm);
    const form = new FormData();
    form.append(
      'file',
      new Blob(['<script>alert(1)</script>'], { type: 'text/html' }),
      'boese.html',
    );
    const r = await gm.request('POST', `/api/adventures/${adv.id}/assets`, form);
    expect(r.status).toBe(400);
  });
});

describe('Musik-Playlisten', () => {
  const wav = () => {
    const buf = Buffer.alloc(44 + 800);
    buf.write('RIFF', 0);
    buf.writeUInt32LE(36 + 800, 4);
    buf.write('WAVEfmt ', 8);
    buf.writeUInt32LE(16, 16);
    buf.writeUInt16LE(1, 20);
    buf.writeUInt16LE(1, 22);
    buf.writeUInt32LE(8000, 24);
    buf.writeUInt32LE(8000, 28);
    buf.writeUInt16LE(1, 32);
    buf.writeUInt16LE(8, 34);
    buf.write('data', 36);
    buf.writeUInt32LE(800, 40);
    return new Blob([buf], { type: 'audio/wav' });
  };

  it('spielt Musik und Ambiente gleichzeitig, verrät Spielern keine kommenden Titel', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm);
    const ids: string[] = [];
    for (const name of ['eins', 'zwei', 'drei']) {
      const form = new FormData();
      form.append('file', wav(), `${name}.wav`);
      const r = await gm.request('POST', `/api/adventures/${adv.id}/assets`, form);
      expect(r.status).toBe(200);
      ids.push((r.json as { asset: { id: string } }).asset.id);
    }
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const g = await connect(srv.base, adv.id, gm);
    const p = await connect(srv.base, adv.id, alex);

    const isAudio = (m: ServerMessage) => m.type === 'audio';
    const seen = p.next(isAudio);
    await g.act({ type: 'audio.playlist', channel: 'music', assetIds: ids, loop: false }, isAudio);
    const pm = await seen;
    if (pm.type !== 'audio') throw new Error('erwartet audio');
    expect(pm.state.music.playlist).toEqual([ids[0]]);
    expect(JSON.stringify(pm)).not.toContain(ids[1]);
    expect(JSON.stringify(pm)).not.toContain(ids[2]);

    await g.act({ type: 'audio.play', channel: 'ambience', assetId: ids[2]!, loop: true }, isAudio);
    const both = await g.act({ type: 'audio.next', channel: 'music', from: 0 }, isAudio);
    if (both.type !== 'audio') throw new Error('erwartet audio');
    expect(both.state.music).toMatchObject({ assetId: ids[1], index: 1, playing: true });
    expect(both.state.ambience).toMatchObject({ assetId: ids[2], playing: true });

    // Doppelte Endmeldung für Titel 0 ändert nichts; Spieler dürfen nicht weiterschalten
    const since = g.messages.length;
    g.send({ type: 'audio.next', channel: 'music', from: 0 });
    p.send({ type: 'audio.next', channel: 'music' });
    const after = await g.settle(since);
    expect(after.filter(isAudio)).toEqual([]);

    // Neuer Spieler-Snapshot zeigt ebenfalls nur den laufenden Titel
    const p2 = await connect(srv.base, adv.id, alex);
    expect(p2.state.audio.music.playlist).toEqual([ids[1]]);
  });
});

describe('Bibliothek', () => {
  it('übernimmt Bilder aus eigenen Abenteuern, nie aus fremden', async () => {
    const gm = await setupGm(srv.base);
    const source = await createAdventure(gm, true);
    const target = await createAdventure(gm);
    const lib = await gm.get(`/api/adventures/${target.id}/library`);
    expect(lib.status).toBe(200);
    const entries = (lib.json as { assets: { id: string; adventureName: string }[] }).assets;
    expect(entries.length).toBeGreaterThan(0);
    expect(entries.every((a) => a.adventureName === 'Testabenteuer')).toBe(true);
    expect(source.id).not.toBe(target.id);

    const g = await connect(srv.base, target.id, gm);
    const seen = g.next((m) => m.type === 'upsert' && m.kind === 'asset');
    const r = await gm.post(`/api/adventures/${target.id}/library/${entries[0]!.id}`);
    expect(r.status).toBe(200);
    const copy = (r.json as { asset: { id: string } }).asset;
    expect(copy.id).not.toBe(entries[0]!.id);
    await seen;
    expect((await gm.get(`/api/assets/${copy.id}?thumb=1`)).status).toBe(200);

    // Fremde Spielleitung und Spieler kommen nicht heran
    await gm.post('/api/gms', { name: 'Zweite', password: 'geheim456' });
    const other = new Agent(srv.base);
    await other.post('/api/login', { name: 'Zweite', password: 'geheim456' });
    const foreign = await createAdventure(other);
    expect((await other.get(`/api/adventures/${target.id}/library`)).status).toBe(404);
    const steal = await other.post(`/api/adventures/${foreign.id}/library/${entries[0]!.id}`);
    expect(steal.status).toBe(404);
    const foreignLib = await other.get(`/api/adventures/${foreign.id}/library`);
    expect((foreignLib.json as { assets: unknown[] }).assets).toEqual([]);
    const alex = await joinPlayer(srv.base, target.inviteToken, 'Alex');
    expect((await alex.get(`/api/adventures/${target.id}/library`)).status).toBe(401);
  });
});

describe('Export und Import', () => {
  it('überträgt ein Abenteuer vollständig mit neuen IDs', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm, true);
    const before = await connect(srv.base, adv.id, gm);
    await before.act(
      { type: 'clock.create', name: 'Alarm', segments: 6, visible: false, playersCanEdit: true },
      (m) => m.type === 'upsert' && m.kind === 'clock',
    );
    const deckMsg = await before.act(
      { type: 'deck.create', name: 'Omen', cards: ['A', 'B', 'C'], visible: true },
      (m) => m.type === 'upsert' && m.kind === 'deck',
    );
    const deckId = deckMsg.type === 'upsert' ? deckMsg.item.id : '';
    await before.act(
      { type: 'deck.draw', id: deckId },
      (m) => m.type === 'upsert' && m.kind === 'deck' && m.item.remaining === 2,
    );
    const firstScene = before.state.scenes[0]!.id;
    await before.act(
      { type: 'scene.update', id: firstScene, weather: 'snow', darkness: 0.4, particles: 'dust' },
      (m) => m.type === 'upsert' && m.kind === 'scene' && m.item.weather === 'snow',
    );
    await before.act(
      { type: 'walls.update', sceneId: firstScene, add: [10, 10, 50, 10] },
      (m) => m.type === 'upsert' && m.kind === 'scene' && m.item.walls.length === 1,
    );
    await before.act(
      { type: 'walls.update', sceneId: firstScene, addDoor: [50, 10, 50, 60] },
      (m) => m.type === 'upsert' && m.kind === 'scene' && m.item.doors.length === 1,
    );

    await before.act(
      { type: 'journal.create', title: 'Questlog', body: 'Drache' },
      (m) => m.type === 'upsert' && m.kind === 'journal',
    );

    const exp = await gm.get(`/api/adventures/${adv.id}/export`);
    expect(exp.status).toBe(200);
    const zip = new Uint8Array(await exp.raw.arrayBuffer());
    const form = new FormData();
    form.append('file', new Blob([zip], { type: 'application/zip' }), 'export.zip');
    const imp = await gm.request('POST', '/api/import', form);
    expect(imp.status).toBe(200);
    const after = await connect(srv.base, imp.json.adventure.id, gm);

    const count = (s: typeof before.state) => [
      s.scenes.length,
      s.tokens.length,
      s.handouts.length,
      s.notes.length,
      s.assets.length,
    ];
    expect(count(after.state)).toEqual(count(before.state));
    expect(after.state.clocks).toMatchObject([
      { name: 'Alarm', segments: 6, filled: 0, visible: false, playersCanEdit: true },
    ]);
    expect(after.state.decks).toMatchObject([{ name: 'Omen', size: 3, remaining: 2 }]);
    expect(after.state.scenes[0]).toMatchObject({
      weather: 'snow',
      particles: 'dust',
      darkness: 0.4,
      walls: [[10, 10, 50, 10]],
      doors: [{ x1: 50, y1: 10, x2: 50, y2: 60, open: false }],
    });
    expect(after.state.journal).toMatchObject([{ title: 'Questlog', body: 'Drache' }]);
    expect(after.state.adventure.activeSceneId).toBeTruthy();
    expect(after.state.adventure.activeSceneId).not.toBe(before.state.adventure.activeSceneId);
    expect(after.state.scenes[0]!.mapAssetId).toBe(
      after.state.assets.find((x) => x.name === 'Beispiel-Gewölbe')!.id,
    );

    const bad = new FormData();
    bad.append('file', new Blob(['kein zip'], { type: 'application/zip' }), 'x.zip');
    expect((await gm.request('POST', '/api/import', bad)).status).toBe(400);
  });

  it('lehnt ZIP-Bomben ab, bevor sie entpackt werden', async () => {
    const gm = await setupGm(srv.base);
    // 80 MB Nullen packen sich auf wenige KB, entpackt sprengen sie die Grenze je Datei.
    const zip = zipSync({
      'adventure.json': strToU8('{}'),
      'files/x.bin': new Uint8Array(80 * 1024 * 1024),
    });
    expect(zip.length).toBeLessThan(1024 * 1024);
    const form = new FormData();
    form.append('file', new Blob([zip], { type: 'application/zip' }), 'bombe.zip');
    const res = await gm.request('POST', '/api/import', form);
    expect(res.status).toBe(400);
    expect(res.json.code).toBe('importTooLarge');
  });
});

describe('Charakter als Sprecher', () => {
  it('zeigt den Charakternamen und erlaubt nur eigene Charaktere', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const kim = await joinPlayer(srv.base, adv.inviteToken, 'Kim');
    const g = await connect(srv.base, adv.id, gm);
    const a = await connect(srv.base, adv.id, alex);
    const k = await connect(srv.base, adv.id, kim);

    const created = await a.act(
      { type: 'character.create', name: 'Grimm', templateId: 'coc7', ownerPlayerId: null },
      (m) => m.type === 'upsert' && m.kind === 'character',
    );
    const grimm = created.type === 'upsert' ? created.item.id : '';

    const roll = await g.act(
      { type: 'dice.roll', expression: 'd100', label: 'Horchen', as: null, target: 45 },
      (m) => m.type === 'message',
    );
    expect(roll.type === 'message' && [roll.item.characterName, roll.item.target]).toEqual([
      null,
      45,
    ]);

    const seen = g.next((m) => m.type === 'message');
    a.send({ type: 'chat.send', text: 'Ich lausche an der Tür.', as: grimm });
    const said = await seen;
    expect(said.type === 'message' && [said.item.characterName, said.item.authorName]).toEqual([
      'Grimm',
      'Alex',
    ]);

    const denied = await k.act({ type: 'chat.send', text: 'Ich bin Grimm!', as: grimm }, isError);
    expect(denied.type).toBe('error');

    // Die Spielleitung darf für jeden Charakter sprechen, z. B. für NSC.
    const npc = await g.act(
      { type: 'character.create', name: 'Wirtin', templateId: 'free', ownerPlayerId: null },
      (m) => m.type === 'upsert' && m.kind === 'character',
    );
    const npcId = npc.type === 'upsert' ? npc.item.id : '';
    const heard = a.next((m) => m.type === 'message');
    g.send({ type: 'chat.send', text: 'Was darf es sein?', as: npcId });
    const w = await heard;
    expect(w.type === 'message' && w.item.characterName).toBe('Wirtin');
  });

  it('Spielleitung würfelt als Figur (Monster), Spieler nicht', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm, true);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const g = await connect(srv.base, adv.id, gm);
    const a = await connect(srv.base, adv.id, alex);
    const monster = g.state.tokens.find((t) => t.name === 'Lauerndes Ungeheuer')!;
    const npc = g.state.tokens.find((t) => t.name === 'Händlerin')!;

    const heard = a.next((m) => m.type === 'message');
    g.send({ type: 'dice.roll', expression: 'd20+4', label: 'Biss', as: npc.id });
    const r = await heard;
    expect(r.type === 'message' && r.item.characterName).toBe('Händlerin');

    const own = await g.act(
      { type: 'dice.roll', expression: 'd20', as: monster.id },
      (m) => m.type === 'message',
    );
    expect(own.type === 'message' && own.item.characterName).toBe('Lauerndes Ungeheuer');

    const denied = await a.act({ type: 'dice.roll', expression: 'd20', as: npc.id }, isError);
    expect(denied.type).toBe('error');
  });
});

describe('Teilnehmerverwaltung', () => {
  it('benennt um und entfernt Spieler samt Zugang', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm, true);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const g = await connect(srv.base, adv.id, gm);
    const a = await connect(srv.base, adv.id, alex);
    const pid = a.state.me.playerId!;

    const denied = await a.act({ type: 'player.update', id: pid, name: 'Chef' }, isError);
    expect(denied.type).toBe('error');

    const renamed = a.next((m) => m.type === 'upsert' && m.kind === 'player');
    g.send({ type: 'player.update', id: pid, name: 'Alexandra', color: '#123456' });
    await expect(renamed).resolves.toMatchObject({ item: { name: 'Alexandra', color: '#123456' } });

    // Figur, Charakter und Handout-Freigabe zuweisen
    const token = g.state.tokens.find((t) => !t.hidden)!;
    const handout = g.state.handouts[0]!;
    g.send({ type: 'token.update', id: token.id, ownerPlayerId: pid });
    g.send({ type: 'handout.update', id: handout.id, visibility: 'some', playerIds: [pid] });
    await a.act(
      { type: 'character.create', name: 'Grimm', templateId: 'free', ownerPlayerId: null },
      (m) => m.type === 'upsert' && m.kind === 'character',
    );

    const gSince = g.messages.length;
    g.send({ type: 'player.remove', id: pid });
    expect(await a.closed).toBe(4403);
    const after = await g.settle(gSince, 300);
    expect(after.some((m) => m.type === 'remove' && m.kind === 'player' && m.id === pid)).toBe(
      true,
    );
    expect(
      after.some(
        (m) =>
          m.type === 'upsert' &&
          m.kind === 'token' &&
          m.item.id === token.id &&
          m.item.ownerPlayerId === null,
      ),
    ).toBe(true);
    expect(
      after.some(
        (m) => m.type === 'upsert' && m.kind === 'character' && m.item.ownerPlayerId === null,
      ),
    ).toBe(true);
    expect(
      after.some(
        (m) =>
          m.type === 'upsert' &&
          m.kind === 'handout' &&
          m.item.id === handout.id &&
          m.item.playerIds.length === 0,
      ),
    ).toBe(true);

    // Der alte Zugang funktioniert nicht mehr.
    await expect(Client.connect(srv.base, adv.id, alex)).rejects.toThrow('closed 4401');
  });

  it('macht gleiche Spielernamen beim Beitritt und Umbenennen eindeutig', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm);
    await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    await joinPlayer(srv.base, adv.inviteToken, 'alex');
    const bea = await joinPlayer(srv.base, adv.inviteToken, 'Bea');
    const g = await connect(srv.base, adv.id, gm);
    expect(g.state.players.map((p) => p.name).sort()).toEqual(['Alex', 'Bea', 'alex 2']);

    // Erneuter Beitritt mit eigenem Namen behält ihn (kein „Bea 2“).
    await bea.post(`/api/join/${adv.inviteToken}`, { name: 'Bea' });
    const b = await connect(srv.base, adv.id, bea);
    expect(b.state.players.find((p) => p.id === b.state.me.playerId)?.name).toBe('Bea');

    const renamed = g.next((m) => m.type === 'upsert' && m.kind === 'player');
    g.send({ type: 'player.update', id: b.state.me.playerId!, name: 'ALEX' });
    await expect(renamed).resolves.toMatchObject({ item: { name: 'ALEX 3' } });
  });

  it('nennt auf der Startseite die Tische, an denen der Browser als Spieler sitzt', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const me = await alex.get('/api/me');
    expect(me.json.gm).toBeNull();
    expect(me.json.tables).toEqual([{ id: adv.id, name: 'Testabenteuer', playerName: 'Alex' }]);

    // Gefälschtes oder fremdes Cookie verrät nichts.
    const stranger = new Agent(srv.base);
    stranger.cookies.set(`vtt_p_${adv.id}`, 'falsch');
    expect((await stranger.get('/api/me')).json.tables).toEqual([]);
  });

  it('lässt Spieler per persönlichem Link einmalig zurückkehren', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const a = await connect(srv.base, adv.id, alex);
    const pid = a.state.me.playerId!;

    expect((await alex.post(`/api/adventures/${adv.id}/players/${pid}/link`)).status).toBe(401);
    const link = await gm.post(`/api/adventures/${adv.id}/players/${pid}/link`);
    expect(link.status).toBe(200);
    const code = String(link.json.path).split('/').pop()!;

    const otherDevice = new Agent(srv.base);
    const used = await otherDevice.post(`/api/rejoin/${code}`);
    expect(used.json.adventureId).toBe(adv.id);
    const second = await connect(srv.base, adv.id, otherDevice);
    expect(second.state.me.playerId).toBe(pid);

    expect((await new Agent(srv.base).post(`/api/rejoin/${code}`)).status).toBe(404);
  });
});

describe('Fortschrittsuhren', () => {
  it('zeigt verdeckte Uhren nur der SL und lässt Spieler nur freigegebene füllen', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const g = await connect(srv.base, adv.id, gm);
    const a = await connect(srv.base, adv.id, alex);
    const isClock = (m: ServerMessage) => m.type === 'upsert' && m.kind === 'clock';
    const clockOf = (m: ServerMessage) =>
      m.type === 'upsert' && m.kind === 'clock' ? m.item : null;

    // Verdeckte Uhr: Spieler erfährt nichts.
    const aSince = a.messages.length;
    const secret = clockOf(
      await g.act({ type: 'clock.create', name: 'Ritual', segments: 4, visible: false }, isClock),
    )!;
    // Nicht einmal ein „remove“: Spieler erfährt nicht, dass es die Uhr gibt.
    const afterCreate = await a.settle(aSince);
    expect(afterCreate.some((m) => 'kind' in m && m.kind === 'clock')).toBe(false);
    const a2 = await connect(srv.base, adv.id, alex);
    expect(a2.state.clocks).toEqual([]);
    // … und kann sie auch nicht ticken (wirkt wie nicht vorhanden).
    const hiddenTick = await a.act({ type: 'clock.tick', id: secret.id, delta: 1 }, isError);
    expect(hiddenTick.type === 'error' && hiddenTick.code).toBe('notFound');

    // Aufdecken: Spieler bekommt sie.
    const shown = a.next(isClock);
    await g.act({ type: 'clock.update', id: secret.id, visible: true }, isClock);
    expect(clockOf(await shown)?.name).toBe('Ritual');

    // Spieler darf ohne Freigabe nicht füllen, Anlegen ist SL-Sache.
    const denied = await a.act({ type: 'clock.tick', id: secret.id, delta: 1 }, isError);
    expect(denied.type === 'error' && denied.code).toBe('forbidden');
    const noCreate = await a.act(
      { type: 'clock.create', name: 'X', segments: 4, visible: true },
      isError,
    );
    expect(noCreate.type).toBe('error');

    // Mit Freigabe: füllen, aber nie über die Felderzahl.
    await g.act({ type: 'clock.update', id: secret.id, playersCanEdit: true }, isClock);
    const full = (m: ServerMessage) => clockOf(m)?.filled === 4;
    const ticked = clockOf(await a.act({ type: 'clock.tick', id: secret.id, delta: 9 }, full));
    expect(ticked?.filled).toBe(4);
    const shrunk = clockOf(
      await g.act({ type: 'clock.update', id: secret.id, segments: 3 }, isClock),
    );
    expect(shrunk?.filled).toBe(3);

    // Wieder verbergen: Spieler bekommt „remove“.
    const removed = a.next((m) => m.type === 'remove' && m.kind === 'clock');
    await g.act({ type: 'clock.update', id: secret.id, visible: false }, isClock);
    expect((await removed).type).toBe('remove');
  });
});

describe('Gemeinsames Tagebuch', () => {
  it('alle am Tisch lesen und schreiben, Bearbeiter wird vermerkt', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const kim = await joinPlayer(srv.base, adv.inviteToken, 'Kim');
    const g = await connect(srv.base, adv.id, gm);
    const a = await connect(srv.base, adv.id, alex);
    const k = await connect(srv.base, adv.id, kim);
    const entryOf = (m: ServerMessage) =>
      m.type === 'upsert' && m.kind === 'journal' ? m.item : null;
    const isEntry = (m: ServerMessage) => entryOf(m) !== null;

    const kimSees = k.next(isEntry);
    const created = entryOf(
      await a.act(
        { type: 'journal.create', title: 'Questlog', body: 'Finde den Schlüssel' },
        isEntry,
      ),
    )!;
    expect(created).toMatchObject({ title: 'Questlog', editedBy: 'Alex' });
    expect(entryOf(await kimSees)?.body).toBe('Finde den Schlüssel');

    const edited = entryOf(
      await g.act(
        { type: 'journal.update', id: created.id, body: 'Schlüssel gefunden' },
        (m) => entryOf(m)?.body === 'Schlüssel gefunden',
      ),
    );
    expect(edited?.title).toBe('Questlog');
    const k2 = await connect(srv.base, adv.id, kim);
    expect(k2.state.journal.map((j) => j.body)).toEqual(['Schlüssel gefunden']);

    // Unveränderte Änderung schreibt nichts und überschreibt den Bearbeiter nicht.
    const editor = k2.state.journal[0]!.editedBy;
    k.send({ type: 'journal.update', id: created.id, body: 'Schlüssel gefunden' });
    await k.act({ type: 'journal.update', id: 'gibt-es-nicht', body: '' }, isError); // Sperre: vorige Nachricht ist verarbeitet
    const k3 = await connect(srv.base, adv.id, kim);
    expect(k3.state.journal[0]!.editedBy).toBe(editor);

    // Fremdes Abenteuer kommt nicht an den Eintrag.
    const other = await createAdventure(gm);
    const o = await connect(srv.base, other.id, gm);
    const foreign = await o.act({ type: 'journal.delete', id: created.id }, isError);
    expect(foreign.type === 'error' && foreign.code).toBe('notFound');

    const gone = g.next((m) => m.type === 'remove' && m.kind === 'journal');
    k.send({ type: 'journal.delete', id: created.id });
    await expect(gone).resolves.toMatchObject({ id: created.id });
    const missing = await a.act({ type: 'journal.update', id: created.id, body: 'x' }, isError);
    expect(missing.type === 'error' && missing.code).toBe('notFound');
  });
});

describe('Kartenstapel', () => {
  it('verrät Spielern weder Karten noch Reihenfolge und regelt das Ziehen', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const kim = await joinPlayer(srv.base, adv.inviteToken, 'Kim');
    const g = await connect(srv.base, adv.id, gm);
    const a = await connect(srv.base, adv.id, alex);
    const k = await connect(srv.base, adv.id, kim);
    const isDeck = (m: ServerMessage) => m.type === 'upsert' && m.kind === 'deck';
    const deckOf = (m: ServerMessage) => (m.type === 'upsert' && m.kind === 'deck' ? m.item : null);
    const isMsg = (m: ServerMessage) => m.type === 'message';
    const cards = ['Drachenkarte', 'Schattenkarte', 'Sternkarte'];

    // Verdeckter Stapel: Spieler erfährt nichts, Ziehen wirkt wie nicht vorhanden.
    const aSince = a.messages.length;
    const secret = deckOf(
      await g.act({ type: 'deck.create', name: 'Omen', cards, visible: false }, isDeck),
    )!;
    expect(secret).toMatchObject({ size: 3, remaining: 3 });
    expect(JSON.stringify(secret)).not.toContain('Drachenkarte');
    const afterCreate = await a.settle(aSince);
    expect(afterCreate.some((m) => 'kind' in m && m.kind === 'deck')).toBe(false);
    const hiddenDraw = await a.act({ type: 'deck.draw', id: secret.id }, isError);
    expect(hiddenDraw.type === 'error' && hiddenDraw.code).toBe('notFound');
    // SL mischt/zieht im verdeckten Stapel: Spieler bekommt kein Ereignis.
    const aQuiet = a.messages.length;
    await g.act({ type: 'deck.shuffle', id: secret.id }, isDeck);
    await g.act({ type: 'deck.draw', id: secret.id }, isDeck);
    await g.act({ type: 'deck.shuffle', id: secret.id }, isDeck);
    const quiet = await a.settle(aQuiet);
    expect(quiet.some((m) => ('kind' in m && m.kind === 'deck') || m.type === 'message')).toBe(
      false,
    );

    // Aufgedeckt, aber ohne Freigabe: Spieler sieht Anzahl, darf nicht ziehen oder mischen.
    const shown = a.next(isDeck);
    await g.act({ type: 'deck.update', id: secret.id, visible: true }, isDeck);
    expect(deckOf(await shown)).toMatchObject({ remaining: 3 });
    const denied = await a.act({ type: 'deck.draw', id: secret.id }, isError);
    expect(denied.type === 'error' && denied.code).toBe('forbidden');
    const noShuffle = await a.act({ type: 'deck.shuffle', id: secret.id }, isError);
    expect(noShuffle.type === 'error' && noShuffle.code).toBe('forbidden');
    const a2 = await connect(srv.base, adv.id, alex);
    expect(JSON.stringify(a2.state.decks)).not.toMatch(/karte/);

    // Freigabe: verdeckt ziehen → nur Alex und SL sehen die Karte, Kim nicht.
    await g.act({ type: 'deck.update', id: secret.id, playersCanDraw: true }, isDeck);
    const kSince = k.messages.length;
    const gmSees = g.next(isMsg);
    const drawn = await a.act({ type: 'deck.draw', id: secret.id, hidden: true }, isMsg);
    const card = drawn.type === 'message' ? drawn.item.i18n?.params['card'] : undefined;
    expect(cards).toContain(card);
    expect((await gmSees).type === 'message').toBe(true);
    const kimGot = await k.settle(kSince);
    expect(JSON.stringify(kimGot)).not.toContain(String(card));
    expect(kimGot.some((m) => isDeck(m) && deckOf(m)?.remaining === 2)).toBe(true);

    // Offen ziehen: alle sehen es; leerer Stapel → Fehler; Mischen füllt auf.
    await a.act({ type: 'deck.draw', id: secret.id }, isMsg);
    await a.act({ type: 'deck.draw', id: secret.id }, isMsg);
    const empty = await a.act({ type: 'deck.draw', id: secret.id }, isError);
    expect(empty.type === 'error' && empty.code).toBe('deckEmpty');
    const full = await g.act(
      { type: 'deck.shuffle', id: secret.id },
      (m) => deckOf(m)?.remaining === 3,
    );
    expect(deckOf(full)?.remaining).toBe(3);

    // Löschen: Spieler bekommt „remove“.
    const removed = a.next((m) => m.type === 'remove' && m.kind === 'deck');
    g.send({ type: 'deck.delete', id: secret.id });
    expect((await removed).type).toBe('remove');
  });
});

describe('Inventar und Fähigkeiten', () => {
  it('speichert Einträge, prüft Würfe und Rechte', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const kim = await joinPlayer(srv.base, adv.inviteToken, 'Kim');
    const a = await connect(srv.base, adv.id, alex);
    const k = await connect(srv.base, adv.id, kim);
    const charOf = (m: ServerMessage) =>
      m.type === 'upsert' && m.kind === 'character' ? m.item : null;
    const c = charOf(
      await a.act(
        { type: 'character.create', name: 'Ada', templateId: 'dnd5e', ownerPlayerId: null },
        (m) => charOf(m)?.name === 'Ada',
      ),
    )!;
    const items = [
      {
        kind: 'item' as const,
        name: 'Heiltrank',
        qty: 2,
        note: '',
        roll: '2W4+2',
        uses: null,
        usesMax: null,
      },
      {
        kind: 'ability' as const,
        name: 'Feuerpfeil',
        qty: 1,
        note: 'Fernkampf',
        roll: 'd10',
        uses: 3,
        usesMax: 4,
      },
    ];
    const saved = charOf(
      await a.act(
        { type: 'character.update', id: c.id, items },
        (m) => (charOf(m)?.items.length ?? 0) === 2,
      ),
    )!;
    expect(saved.items[1]).toMatchObject({ name: 'Feuerpfeil', uses: 3, usesMax: 4 });

    const bad = await a.act(
      { type: 'character.update', id: c.id, items: [{ ...items[0]!, roll: 'quatsch' }] },
      isError,
    );
    expect(bad).toMatchObject({ type: 'error', code: 'quickRollInvalid' });
    const foreign = await k.act({ type: 'character.update', id: c.id, items: [] }, isError);
    expect(foreign.type).toBe('error');
  });
});

describe('Zustände Bogen und Figur', () => {
  it('laufen in beide Richtungen mit', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm, true);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const g = await connect(srv.base, adv.id, gm);
    const a = await connect(srv.base, adv.id, alex);
    const tokOf = (m: ServerMessage) => (m.type === 'upsert' && m.kind === 'token' ? m.item : null);
    const charOf = (m: ServerMessage) =>
      m.type === 'upsert' && m.kind === 'character' ? m.item : null;
    const c = charOf(
      await a.act(
        { type: 'character.create', name: 'Ada', templateId: 'dnd5e', ownerPlayerId: null },
        (m) => charOf(m)?.name === 'Ada',
      ),
    )!;
    const tok = tokOf(
      await a.act(
        { type: 'character.place', id: c.id, x: 100, y: 100 },
        (m) => tokOf(m)?.name === 'Ada',
      ),
    )!;

    const seen = g.next(
      (m) => tokOf(m)?.id === tok.id && tokOf(m)!.conditions.includes('poisoned'),
    );
    a.send({ type: 'character.update', id: c.id, conditions: ['poisoned'] });
    expect(tokOf(await seen)?.characterId).toBe(c.id);

    const sheet = a.next((m) => charOf(m)?.conditions.includes('prone') === true);
    g.send({ type: 'token.update', id: tok.id, conditions: ['poisoned', 'prone'] });
    expect(charOf(await sheet)?.conditions).toEqual(['poisoned', 'prone']);
  });
});

describe('Figur zum Bogen', () => {
  it('verknüpft SL-Figur automatisch und lässt Spieler eigene Figur setzen', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm, true);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const g = await connect(srv.base, adv.id, gm);
    const a = await connect(srv.base, adv.id, alex);
    const alexId = a.state.me.playerId!;
    const sceneId = g.state.adventure.activeSceneId!;
    const isChar = (m: ServerMessage) => m.type === 'upsert' && m.kind === 'character';
    const tokOf = (m: ServerMessage) => (m.type === 'upsert' && m.kind === 'token' ? m.item : null);
    const charOf = (m: ServerMessage) =>
      m.type === 'upsert' && m.kind === 'character' ? m.item : null;

    const c = charOf(
      await a.act(
        { type: 'character.create', name: 'Bo', templateId: 'dnd5e', ownerPlayerId: null },
        isChar,
      ),
    )!;
    await a.act({ type: 'character.update', id: c.id, values: { hp: 7, hpMax: 10 } }, isChar);

    // SL legt Figur für Alex an → mit seinem einzigen Bogen verknüpft, LP aus dem Bogen.
    const auto = tokOf(
      await g.act(
        {
          type: 'token.create',
          sceneId,
          name: 'Bo',
          assetId: null,
          color: '#3366aa',
          x: 50,
          y: 50,
          size: 1,
          hidden: false,
          ownerPlayerId: alexId,
        },
        (m) => tokOf(m)?.name === 'Bo',
      ),
    )!;
    expect(auto).toMatchObject({ characterId: c.id, hp: 7, hpMax: 10 });

    // Schon auf der Szene → Spieler kann ihn nicht ein zweites Mal setzen.
    const twice = await a.act({ type: 'character.place', id: c.id, x: 80, y: 80 }, isError);
    expect(twice).toMatchObject({ type: 'error', code: 'alreadyPlaced' });
    const tokRemoved = g.next((m) => m.type === 'remove' && m.kind === 'token');
    g.send({ type: 'token.delete', id: auto.id });
    await tokRemoved;

    // Nebel ganz zu → Spieler darf nicht hineinsetzen.
    await g.act(
      { type: 'fog.update', sceneId, enabled: true },
      (m) => m.type === 'upsert' && m.kind === 'scene',
    );
    const fogged = await a.act({ type: 'character.place', id: c.id, x: 80, y: 80 }, isError);
    expect(fogged).toMatchObject({ type: 'error', code: 'placeInFog' });
    await g.act(
      { type: 'fog.update', sceneId, enabled: false },
      (m) => m.type === 'upsert' && m.kind === 'scene',
    );

    // Spieler setzt eigene Figur: Name, Besitzer, LP und Verknüpfung aus dem eigenen Bogen.
    const mine = tokOf(
      await a.act(
        { type: 'character.place', id: c.id, x: 80, y: 80 },
        (m) => tokOf(m)?.name === 'Bo',
      ),
    )!;
    expect(mine).toMatchObject({
      ownerPlayerId: alexId,
      hp: 7,
      hpMax: 10,
      x: 80,
      y: 80,
      characterId: c.id,
    });

    // Mit Wänden: nur in gerader Linie von eigener Figur aus, nicht dahinter.
    const isScene = (m: ServerMessage) => m.type === 'upsert' && m.kind === 'scene';
    await g.act({ type: 'walls.update', sceneId, add: [200, 0, 200, 400] }, isScene);
    const c2 = charOf(
      await a.act(
        { type: 'character.create', name: 'Cy', templateId: 'free', ownerPlayerId: null },
        isChar,
      ),
    )!;
    const behind = await a.act({ type: 'character.place', id: c2.id, x: 300, y: 80 }, isError);
    expect(behind).toMatchObject({ type: 'error', code: 'placeBehindWall' });
    const near = tokOf(
      await a.act(
        { type: 'character.place', id: c2.id, x: 120, y: 80 },
        (m) => tokOf(m)?.name === 'Cy',
      ),
    )!;
    expect(near).toMatchObject({ x: 120, y: 80 });
    await g.act({ type: 'walls.update', sceneId, clear: true }, isScene);

    // Fremde Bögen (NSC des SL) darf der Spieler nicht setzen.
    const npc = charOf(
      await g.act(
        { type: 'character.create', name: 'Ork', templateId: 'free', ownerPlayerId: null },
        isChar,
      ),
    )!;
    const denied = await a.act({ type: 'character.place', id: npc.id, x: 10, y: 10 }, isError);
    expect(denied.type).toBe('error');
  });
});

describe('Lebenspunkte mit Bogen verknüpfen', () => {
  it('überträgt LP zwischen Figur und Bogen und verrät Spielern keine fremde Verknüpfung', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm, true);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const g = await connect(srv.base, adv.id, gm);
    const a = await connect(srv.base, adv.id, alex);
    const alexId = a.state.me.playerId!;
    const sceneId = g.state.adventure.activeSceneId!;
    const isChar = (m: ServerMessage) => m.type === 'upsert' && m.kind === 'character';
    const isTok = (m: ServerMessage) => m.type === 'upsert' && m.kind === 'token';
    const tokOf = (m: ServerMessage) => (m.type === 'upsert' && m.kind === 'token' ? m.item : null);
    const charOf = (m: ServerMessage) =>
      m.type === 'upsert' && m.kind === 'character' ? m.item : null;

    const c = charOf(
      await g.act(
        { type: 'character.create', name: 'Ada', templateId: 'dnd5e', ownerPlayerId: alexId },
        isChar,
      ),
    )!;
    await g.act({ type: 'character.update', id: c.id, values: { hp: 9, hpMax: 12 } }, isChar);
    const tok = tokOf(
      await g.act(
        {
          type: 'token.create',
          sceneId,
          name: 'Ada',
          assetId: null,
          color: '#aa3333',
          x: 100,
          y: 100,
          size: 1,
          hidden: false,
          ownerPlayerId: alexId,
        },
        isTok,
      ),
    )!;

    // Verknüpfen: Figur übernimmt die LP aus dem Bogen.
    const linked = tokOf(
      await g.act(
        { type: 'token.update', id: tok.id, characterId: c.id },
        (m) => tokOf(m)?.hp === 9,
      ),
    )!;
    expect(linked).toMatchObject({ hp: 9, hpMax: 12, characterId: c.id });

    // Spieler ändert eigenen Bogen → Figur folgt; die Verknüpfung zum eigenen Bogen kennt er.
    const seen = a.next((m) => tokOf(m)?.hp === 4);
    await a.act({ type: 'character.update', id: c.id, values: { hp: '4' } }, isChar);
    expect(tokOf(await seen)?.characterId).toBe(c.id);

    // Fremder Bogen an der eigenen Figur: Die Verknüpfung bleibt verborgen.
    const npc = charOf(
      await g.act(
        {
          type: 'character.create',
          name: 'Doppelgänger',
          templateId: 'dnd5e',
          ownerPlayerId: null,
        },
        isChar,
      ),
    )!;
    const hidden = a.next((m) => tokOf(m) !== null);
    await g.act({ type: 'token.update', id: tok.id, characterId: npc.id }, isTok);
    expect(tokOf(await hidden)?.characterId).toBeNull();
    await g.act({ type: 'token.update', id: tok.id, characterId: c.id }, isTok);

    // Bogen entzogen und zurückgegeben: Die Figur folgt sofort.
    const taken = a.next((m) => tokOf(m)?.characterId === null);
    await g.act({ type: 'character.update', id: c.id, ownerPlayerId: null }, isChar);
    expect(tokOf(await taken)?.id).toBe(tok.id);
    const given = a.next((m) => tokOf(m)?.characterId === c.id);
    await g.act({ type: 'character.update', id: c.id, ownerPlayerId: alexId }, isChar);
    expect(tokOf(await given)?.id).toBe(tok.id);

    // SL ändert LP an der Figur → Bogen folgt.
    const sheet = a.next((m) => charOf(m)?.values['hp'] === 2);
    await g.act({ type: 'token.update', id: tok.id, hp: 2 }, (m) => tokOf(m)?.hp === 2);
    expect(charOf(await sheet)?.values['hp']).toBe(2);

    // Spieler darf nicht verknüpfen; riesige Bogenwerte erreichen die Figur nicht.
    const denied = await a.act({ type: 'token.update', id: tok.id, characterId: null }, isError);
    expect(denied.type).toBe('error');
    await a.act({ type: 'character.update', id: c.id, values: { hp: 1e300 } }, isChar);
    const renamed = tokOf(
      await g.act(
        { type: 'token.update', id: tok.id, name: 'Ada!' },
        (m) => tokOf(m)?.name === 'Ada!',
      ),
    );
    expect(renamed?.hp).toBe(2);

    // Übergroße Bögen werden abgelehnt (Schutz vor Speicher-/Broadcast-Flut), auch stückweise.
    const chunk = (from: number) =>
      Object.fromEntries(
        Array.from({ length: 10 }, (_, i) => [`feld${from + i}`, 'x'.repeat(3500)]),
      );
    await a.act({ type: 'character.update', id: c.id, values: chunk(0) }, isChar);
    const tooBig = await a.act({ type: 'character.update', id: c.id, values: chunk(10) }, isError);
    expect(tooBig).toMatchObject({ type: 'error', code: 'sheetTooLarge' });

    // SL leert LP an der Figur → Bogenfeld leer.
    const cleared = a.next((m) => charOf(m)?.values['hp'] === '');
    await g.act({ type: 'token.update', id: tok.id, hp: null }, (m) => tokOf(m)?.hp === null);
    expect(charOf(await cleared)?.values['hp']).toBe('');

    // Bogen gelöscht → Verknüpfung weg, LP bleiben.
    const unlinked = g.next((m) => tokOf(m)?.id === tok.id && tokOf(m)?.characterId === null);
    g.send({ type: 'character.delete', id: c.id });
    expect(tokOf(await unlinked)?.hp).toBeNull();

    // Fremde Bögen lassen sich nicht verknüpfen.
    const bad = await g.act(
      { type: 'token.update', id: tok.id, characterId: 'gibtsnicht' },
      isError,
    );
    expect(bad.type === 'error' && bad.code).toBe('notFound');
  });
});

describe('Schaden und Heilung auf mehrere Figuren', () => {
  it('ändert LP aller Ziele, schreibt verknüpfte Bögen mit; Spieler nur eigene', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm, true);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const g = await connect(srv.base, adv.id, gm);
    const a = await connect(srv.base, adv.id, alex);
    const sceneId = g.state.adventure.activeSceneId!;
    const isChar = (m: ServerMessage) => m.type === 'upsert' && m.kind === 'character';
    const tokOf = (m: ServerMessage) => (m.type === 'upsert' && m.kind === 'token' ? m.item : null);
    const charOf = (m: ServerMessage) =>
      m.type === 'upsert' && m.kind === 'character' ? m.item : null;
    const hpOf = (id: string) =>
      g.messages
        .map(tokOf)
        .filter((t) => t?.id === id)
        .at(-1)?.hp;
    const makeToken = async (name: string) =>
      tokOf(
        await g.act(
          {
            type: 'token.create',
            sceneId,
            name,
            assetId: null,
            color: '#aa3333',
            x: 100,
            y: 100,
            size: 1,
            hidden: false,
            ownerPlayerId: null,
          },
          (m) => tokOf(m)?.name === name,
        ),
      )!;

    const orc = await makeToken('Ork');
    await g.act(
      { type: 'token.update', id: orc.id, hp: 10, hpMax: 12 },
      (m) => tokOf(m)?.hp === 10,
    );
    const plain = await makeToken('Fass');
    const hero = await makeToken('Ada');
    const c = charOf(
      await g.act(
        { type: 'character.create', name: 'Ada', templateId: 'dnd5e', ownerPlayerId: null },
        isChar,
      ),
    )!;
    await g.act({ type: 'character.update', id: c.id, values: { hp: 9, hpMax: 12 } }, isChar);
    await g.act(
      { type: 'token.update', id: hero.id, characterId: c.id },
      (m) => tokOf(m)?.hp === 9,
    );

    // Schaden: beide Ziele mit LP verlieren 5, Bogen folgt; Figur ohne LP bleibt leer.
    const sheet = g.next((m) => charOf(m)?.values['hp'] === 4);
    await g.act(
      { type: 'token.hpDelta', ids: [orc.id, hero.id, plain.id], delta: -5 },
      (m) => tokOf(m)?.id === hero.id && tokOf(m)?.hp === 4,
    );
    await sheet;
    expect(hpOf(orc.id)).toBe(5);
    expect(hpOf(plain.id)).toBeNull();

    // Heilung endet beim Maximum.
    await g.act(
      { type: 'token.hpDelta', ids: [orc.id], delta: 20 },
      (m) => tokOf(m)?.id === orc.id && tokOf(m)?.hp === 12,
    );

    // Temporäre LP: Bogen → Figur, Schaden zieht sie zuerst ab, Bogen folgt.
    await g.act(
      { type: 'character.update', id: c.id, values: { hpTemp: 6 } },
      (m) => tokOf(m)?.id === hero.id && tokOf(m)?.hpTemp === 6,
    );
    const tempSheet = g.next((m) => charOf(m)?.values['hpTemp'] === 2);
    await g.act(
      { type: 'token.hpDelta', ids: [hero.id], delta: -4 },
      (m) => tokOf(m)?.id === hero.id && tokOf(m)?.hpTemp === 2 && tokOf(m)?.hp === 4,
    );
    await tempSheet;
    // Figur ohne Bogen: temporäre LP direkt; Rest des Schadens geht auf die LP.
    await g.act(
      { type: 'token.update', id: orc.id, hpTemp: 3 },
      (m) => tokOf(m)?.id === orc.id && tokOf(m)?.hpTemp === 3,
    );
    await g.act(
      { type: 'token.hpDelta', ids: [orc.id], delta: -5 },
      (m) => tokOf(m)?.id === orc.id && tokOf(m)?.hp === 10 && tokOf(m)?.hpTemp === null,
    );
    // Temporäre LP an der Figur ändern schreibt den verknüpften Bogen.
    const tempBack = g.next((m) => charOf(m)?.values['hpTemp'] === 7);
    await g.act(
      { type: 'token.update', id: hero.id, hpTemp: 7 },
      (m) => tokOf(m)?.id === hero.id && tokOf(m)?.hpTemp === 7,
    );
    await tempBack;
    await g.act(
      { type: 'token.hpDelta', ids: [orc.id], delta: 2 },
      (m) => tokOf(m)?.id === orc.id && tokOf(m)?.hp === 12,
    );

    // Unbekannte ID: nichts ändert sich.
    const bad = await g.act(
      { type: 'token.hpDelta', ids: [orc.id, 'gibtsnicht'], delta: -3 },
      isError,
    );
    expect(bad.type === 'error' && bad.code).toBe('notFound');
    await g.settle(0);
    expect(hpOf(orc.id)).toBe(12);

    // Fremde Figuren: Spieler dürfen es nicht.
    const denied = await a.act({ type: 'token.hpDelta', ids: [orc.id], delta: -1 }, isError);
    expect(denied.type === 'error' && denied.code).toBe('forbidden');
  });
});

describe('Angriffe mit Ziel', () => {
  it('prüft RK, würfelt Schaden bei Treffer und verrät Spielern weder RK noch verborgene Ziele', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm, true);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const g = await connect(srv.base, adv.id, gm);
    const a = await connect(srv.base, adv.id, alex);
    const alexId = a.state.me.playerId!;
    const sceneId = g.state.adventure.activeSceneId!;
    const tokOf = (m: ServerMessage) => (m.type === 'upsert' && m.kind === 'token' ? m.item : null);
    const charOf = (m: ServerMessage) =>
      m.type === 'upsert' && m.kind === 'character' ? m.item : null;
    const msgOf = (m: ServerMessage) => (m.type === 'message' ? m.item : null);
    const makeToken = async (name: string, extra: Record<string, unknown> = {}) =>
      tokOf(
        await g.act(
          {
            type: 'token.create',
            sceneId,
            name,
            assetId: null,
            color: '#aa3333',
            x: 100,
            y: 100,
            size: 1,
            hidden: false,
            ownerPlayerId: null,
            ...extra,
          } as never,
          (m) => tokOf(m)?.name === name,
        ),
      )!;
    const sheetWithAc = async (name: string, ac: number) => {
      const c = charOf(
        await g.act(
          { type: 'character.create', name, templateId: 'dnd5e', ownerPlayerId: null },
          (m) => charOf(m)?.name === name,
        ),
      )!;
      await g.act(
        { type: 'character.update', id: c.id, values: { ac, hp: 20, hpMax: 20 } },
        (m) => charOf(m)?.id === c.id && charOf(m)?.values['ac'] === ac,
      );
      return c;
    };
    const weak = await makeToken('Goblin');
    const tough = await makeToken('Golem');
    const ghost = await makeToken('Geist', { hidden: true });
    const hero = await makeToken('Ada', { ownerPlayerId: alexId });
    for (const [tok, ac] of [
      [weak, 10],
      [tough, 99],
    ] as const) {
      const c = await sheetWithAc(tok.name, ac);
      await g.act(
        { type: 'token.update', id: tok.id, characterId: c.id },
        (m) => tokOf(m)?.id === tok.id && tokOf(m)?.characterId === c.id,
      );
    }

    // W20+60 (61–80): trifft RK 10, verfehlt RK 99; natürliche 20/1 entscheiden selbst.
    const alexSees = a.next((m) => !!msgOf(m)?.attack);
    const got = msgOf(
      await g.act(
        {
          type: 'dice.roll',
          expression: 'd20+60',
          label: 'Krummsäbel',
          attack: { targetIds: [weak.id, tough.id, ghost.id, hero.id], damage: '2d2+3' },
        },
        (m) => !!msgOf(m)?.attack,
      ),
    )!;
    const die = attackD20(got.roll!);
    const nat = (normal: string) => (die === 20 ? 'crit' : die === 1 ? 'miss' : normal);
    const byName = (n: string) => got.attack!.targets.find((x) => x.name === n);
    expect(byName('Goblin')).toMatchObject({ ac: 10, outcome: nat('hit') });
    expect(byName('Golem')).toMatchObject({ ac: 99, outcome: nat('miss') });
    expect(byName('Geist')).toMatchObject({ outcome: nat('unknown'), secret: true });
    expect(byName('Ada')).toMatchObject({ ac: null, outcome: nat('unknown') });
    expect(got.attack!.crit).toBe(die === 20);
    if (die === 1) expect(got.attack!.damage).toBeNull();
    else {
      expect(got.attack!.damage?.total).toBeGreaterThanOrEqual(die === 20 ? 7 : 5);
      expect(got.attack!.damage?.total).toBeLessThanOrEqual(die === 20 ? 11 : 7);
    }

    const forAlex = msgOf(await alexSees)!;
    expect(forAlex.attack!.targets.map((x) => x.name)).toEqual(['Goblin', 'Golem', 'Ada']);
    expect(forAlex.attack!.targets.every((x) => x.ac === null)).toBe(true);

    // Ohne echten W20 kein RK-Vergleich (sonst ließe sich die RK erfragen).
    const fixed = msgOf(
      await a.act(
        { type: 'dice.roll', expression: '15', attack: { targetIds: [weak.id, tough.id] } },
        (m) => !!msgOf(m)?.attack,
      ),
    )!;
    expect(fixed.attack!.targets.map((x) => x.outcome)).toEqual(['unknown', 'unknown']);

    // Treffer nur am verborgenen Ziel: Spieler sehen weder Ziel noch Schaden.
    const alexHidden = a.next((m) => !!msgOf(m)?.attack && msgOf(m)?.text === 'Geheim');
    const secretHit = msgOf(
      await g.act(
        {
          type: 'dice.roll',
          expression: 'd20',
          label: 'Geheim',
          attack: { targetIds: [ghost.id], damage: '1d6' },
        },
        (m) => msgOf(m)?.text === 'Geheim',
      ),
    )!;
    const hiddenForAlex = msgOf(await alexHidden)!;
    expect(hiddenForAlex.attack!.targets).toEqual([]);
    expect(hiddenForAlex.attack!.damage).toBeNull();
    expect(secretHit.attack!.damage === null).toBe(attackD20(secretHit.roll!) === 1);

    // Spieler: verborgene Figur ist kein Ziel; kaputter Schaden fällt vor dem Wurf auf.
    const hiddenTarget = await a.act(
      { type: 'dice.roll', expression: 'd20', attack: { targetIds: [ghost.id] } },
      isError,
    );
    expect(hiddenTarget.type === 'error' && hiddenTarget.code).toBe('notFound');
    const badDamage = await a.act(
      { type: 'dice.roll', expression: 'd20', attack: { targetIds: [weak.id], damage: 'x' } },
      isError,
    );
    expect(badDamage.type === 'error' && badDamage.code).toBe('diceExpression');

    // Spieler ändern LP der eigenen Figur.
    await g.act(
      { type: 'token.update', id: hero.id, hp: 8, hpMax: 10 },
      (m) => tokOf(m)?.id === hero.id && tokOf(m)?.hp === 8,
    );
    await a.act(
      { type: 'token.hpDelta', ids: [hero.id], delta: -3 },
      (m) => tokOf(m)?.id === hero.id && tokOf(m)?.hp === 5,
    );
    const mixed = await a.act(
      { type: 'token.hpDelta', ids: [hero.id, weak.id], delta: 2 },
      isError,
    );
    expect(mixed.type === 'error' && mixed.code).toBe('forbidden');
  });
});

describe('Zauber mit Rettungswurf', () => {
  it('würfelt Schaden einmal, Rettung je Ziel und verbirgt SL-Würfe und verborgene Ziele', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm, true);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const g = await connect(srv.base, adv.id, gm);
    const a = await connect(srv.base, adv.id, alex);
    const alexId = a.state.me.playerId!;
    const sceneId = g.state.adventure.activeSceneId!;
    const tokOf = (m: ServerMessage) => (m.type === 'upsert' && m.kind === 'token' ? m.item : null);
    const charOf = (m: ServerMessage) =>
      m.type === 'upsert' && m.kind === 'character' ? m.item : null;
    const msgOf = (m: ServerMessage) => (m.type === 'message' ? m.item : null);
    const makeToken = async (name: string, extra: Record<string, unknown> = {}) =>
      tokOf(
        await g.act(
          {
            type: 'token.create',
            sceneId,
            name,
            assetId: null,
            color: '#aa3333',
            x: 100,
            y: 100,
            size: 1,
            hidden: false,
            ownerPlayerId: null,
            ...extra,
          } as never,
          (m) => tokOf(m)?.name === name,
        ),
      )!;
    const goblin = await makeToken('Goblin');
    const ghost = await makeToken('Geist', { hidden: true });
    const ada = await makeToken('Ada', { ownerPlayerId: alexId });
    // Goblin-Bogen: GE 14 → Rettungswurf GE +2.
    const sheet = charOf(
      await g.act(
        { type: 'character.create', name: 'Goblin', templateId: 'dnd5e', ownerPlayerId: null },
        (m) => charOf(m)?.name === 'Goblin',
      ),
    )!;
    await g.act(
      { type: 'character.update', id: sheet.id, values: { dex: 14 } },
      (m) => charOf(m)?.id === sheet.id && charOf(m)?.values['dex'] === 14,
    );
    await g.act(
      { type: 'token.update', id: goblin.id, characterId: sheet.id },
      (m) => tokOf(m)?.id === goblin.id && tokOf(m)?.characterId === sheet.id,
    );

    // Spieler wirkt: Schaden einmal, beide Ziele offen.
    const cast = msgOf(
      await a.act(
        {
          type: 'spell.cast',
          label: 'Feuerball',
          damage: '8d6',
          targetIds: [goblin.id, ada.id],
          ability: 'dex',
          dc: 40,
          half: true,
        },
        (m) => !!msgOf(m)?.save,
      ),
    )!;
    expect(cast.roll!.total).toBeGreaterThanOrEqual(8);
    expect(cast.save).toMatchObject({ dc: 40, ability: 'dex', half: true });
    expect(cast.save!.targets.map((x) => x.outcome)).toEqual(['pending', 'pending']);

    // Fremde Figur: nur die SL würfelt.
    const foreign = await a.act(
      { type: 'save.roll', messageId: cast.id, tokenIds: [goblin.id] },
      isError,
    );
    expect(foreign.type === 'error' && foreign.code).toBe('forbidden');

    // Eigene Figur: Rettung misslingt gegen SG 40, gleiche Nachricht wird aktualisiert.
    const own = msgOf(
      await a.act(
        { type: 'save.roll', messageId: cast.id, tokenIds: [ada.id] },
        (m) => msgOf(m)?.id === cast.id && msgOf(m)?.save?.targets[1]?.outcome !== 'pending',
      ),
    )!;
    expect(own.save!.targets[1]).toMatchObject({ outcome: 'fail' });
    expect(own.save!.targets[1]!.roll!.total).toBeLessThanOrEqual(20);
    expect(own.roll!.total).toBe(cast.roll!.total);

    // SL wirkt auf verborgenes Ziel: Spieler sehen es nicht, SL-Würfe nur als Ergebnis.
    const alexSees = a.next(
      (m) =>
        msgOf(m)?.text === 'Kältekegel' &&
        !!msgOf(m)?.save?.targets[0]?.outcome &&
        msgOf(m)?.save?.targets[0]?.outcome !== 'pending',
    );
    const gmCast = msgOf(
      await g.act(
        {
          type: 'spell.cast',
          label: 'Kältekegel',
          targetIds: [goblin.id, ghost.id],
          ability: 'dex',
          dc: 3,
          half: false,
        },
        (m) => msgOf(m)?.text === 'Kältekegel',
      ),
    )!;
    expect(gmCast.roll).toBeNull();
    const rolled = msgOf(
      await g.act(
        { type: 'save.roll', messageId: gmCast.id, tokenIds: [goblin.id, ghost.id] },
        (m) => msgOf(m)?.id === gmCast.id && msgOf(m)?.save?.targets[0]?.outcome !== 'pending',
      ),
    )!;
    // W20+2 ≥ 3: Goblin gelingt immer; Geist ohne Bogen nur ab 3.
    expect(rolled.save!.targets[0]).toMatchObject({ outcome: 'success', byGm: true });
    expect(rolled.save!.targets[0]!.roll!.total).toBeGreaterThanOrEqual(3);
    expect(rolled.save!.targets[1]).toMatchObject({ secret: true });
    const forAlex = msgOf(await alexSees)!;
    expect(forAlex.save!.targets).toHaveLength(1);
    expect(forAlex.save!.targets[0]).toMatchObject({ name: 'Goblin', roll: null });

    const hidden = await a.act(
      { type: 'save.roll', messageId: gmCast.id, tokenIds: [ghost.id] },
      isError,
    );
    expect(hidden.type === 'error' && hidden.code).toBe('notFound');
  });
});

describe('Zustände aus Zaubern', () => {
  it('setzt Zustand bei Misserfolg, wiederholt die Rettung am Zugende und entfernt ihn', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm, true);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const g = await connect(srv.base, adv.id, gm);
    const a = await connect(srv.base, adv.id, alex);
    const sceneId = g.state.adventure.activeSceneId!;
    const tokOf = (m: ServerMessage) => (m.type === 'upsert' && m.kind === 'token' ? m.item : null);
    const charOf = (m: ServerMessage) =>
      m.type === 'upsert' && m.kind === 'character' ? m.item : null;
    const msgOf = (m: ServerMessage) => (m.type === 'message' ? m.item : null);
    const combatOf = (m: ServerMessage) => (m.type === 'combat' ? m.state : null);
    const orc = tokOf(
      await g.act(
        {
          type: 'token.create',
          sceneId,
          name: 'Ork',
          assetId: null,
          color: '#aa3333',
          x: 100,
          y: 100,
          size: 1,
          hidden: false,
          ownerPlayerId: null,
        },
        (m) => tokOf(m)?.name === 'Ork',
      ),
    )!;
    // Bogen mit WE-Rettung −5: gegen SG 40 misslingt jede Rettung, gegen SG 1 gelingt sie.
    const sheet = charOf(
      await g.act(
        { type: 'character.create', name: 'Ork', templateId: 'dnd5e', ownerPlayerId: null },
        (m) => charOf(m)?.name === 'Ork',
      ),
    )!;
    await g.act(
      { type: 'token.update', id: orc.id, characterId: sheet.id },
      (m) => tokOf(m)?.id === orc.id && tokOf(m)?.characterId === sheet.id,
    );
    await g.act(
      {
        type: 'combat.add',
        entries: [
          { name: 'Ork', tokenId: orc.id, characterId: null, hidden: false, initiative: 10 },
        ],
      },
      (m) => (combatOf(m)?.combatants.length ?? 0) === 1,
    );
    await g.act({ type: 'combat.start' }, (m) => !!combatOf(m)?.active);

    const cast = async (label: string, dc: number, rounds: number) => {
      const msg = msgOf(
        await g.act(
          {
            type: 'spell.cast',
            label,
            targetIds: [orc.id],
            ability: 'wis',
            dc,
            half: false,
            condition: 'paralyzed',
            rounds,
            repeat: true,
          },
          (m) => msgOf(m)?.text === label,
        ),
      )!;
      expect(msg.save).toMatchObject({ condition: 'paralyzed', rounds, repeat: true });
      return msg;
    };

    // Misserfolg: Zustand an Figur und Bogen, Effekt mit Dauer im Kampf; Spieler sieht beides.
    const held = await cast('Person festhalten', 40, 3);
    const alexToken = a.next((m) => !!tokOf(m)?.conditions.includes('paralyzed'));
    const effectSet = g.next(
      (m) => combatOf(m)?.combatants[0]?.effects[0]?.condition === 'paralyzed',
    );
    await g.act(
      { type: 'save.roll', messageId: held.id, tokenIds: [orc.id] },
      (m) => msgOf(m)?.id === held.id && msgOf(m)?.save?.targets[0]?.outcome === 'fail',
    );
    expect(tokOf(await alexToken)!.id).toBe(orc.id);
    const effect = combatOf(await effectSet)!.combatants[0]!.effects[0]!;
    expect(effect).toMatchObject({
      name: 'Person festhalten',
      rounds: 3,
      save: { ability: 'wis', dc: 40 },
    });

    // Zugende: Rettung misslingt gegen SG 40, Zustand bleibt.
    const repeat = msgOf(
      await g.act({ type: 'combat.next' }, (m) => msgOf(m)?.i18n?.key === 'logSaveRepeatFail'),
    )!;
    expect(repeat.roll).not.toBeNull();
    expect(repeat.i18n!.params).toMatchObject({ name: 'Ork', dc: 40 });

    // Manuell entfernen nimmt den Zustand von Figur und Bogen.
    const orcEntry = combatOf(await effectSet)!.combatants[0]!.id;
    const cleared = g.next(
      (m) => tokOf(m)?.id === orc.id && !tokOf(m)!.conditions.includes('paralyzed'),
    );
    const sheetCleared = g.next(
      (m) => charOf(m)?.id === sheet.id && charOf(m)!.conditions.length === 0,
    );
    await g.act(
      { type: 'combat.effect.remove', id: orcEntry, effectId: effect.id },
      (m) => combatOf(m)?.combatants[0]?.effects.length === 0,
    );
    await cleared;
    await sheetCleared;

    // Ohne Wiederholung, 1 Runde: läuft zu Beginn des nächsten eigenen Zugs ab.
    const short = msgOf(
      await g.act(
        {
          type: 'spell.cast',
          label: 'Kurz',
          targetIds: [orc.id],
          ability: 'wis',
          dc: 40,
          half: false,
          condition: 'stunned',
          rounds: 1,
        },
        (m) => msgOf(m)?.text === 'Kurz',
      ),
    )!;
    await g.act(
      { type: 'save.roll', messageId: short.id, tokenIds: [orc.id] },
      (m) => !!tokOf(m)?.conditions.includes('stunned'),
    );
    const expired = g.next((m) => msgOf(m)?.i18n?.key === 'logEffectEnded');
    await g.act(
      { type: 'combat.next' },
      (m) => tokOf(m)?.id === orc.id && !tokOf(m)!.conditions.includes('stunned'),
    );
    expect(msgOf(await expired)!.i18n!.params).toMatchObject({ effect: 'Kurz' });

    // Kampfende beendet Effekte samt Zuständen.
    const again = await cast('Person festhalten', 40, 10);
    await g.act(
      { type: 'save.roll', messageId: again.id, tokenIds: [orc.id] },
      (m) => !!combatOf(m)?.combatants[0]?.effects.length,
    );
    await g.act(
      { type: 'combat.end' },
      (m) => tokOf(m)?.id === orc.id && !tokOf(m)!.conditions.includes('paralyzed'),
    );
  });
});

describe('Angriffe mit Zusatzwirkung', () => {
  it('würfelt bei Treffer NSC-Rettung sofort, setzt Zustand und lässt Spieler selbst würfeln', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm, true);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const g = await connect(srv.base, adv.id, gm);
    const a = await connect(srv.base, adv.id, alex);
    const alexId = a.state.me.playerId!;
    const sceneId = g.state.adventure.activeSceneId!;
    const tokOf = (m: ServerMessage) => (m.type === 'upsert' && m.kind === 'token' ? m.item : null);
    const msgOf = (m: ServerMessage) => (m.type === 'message' ? m.item : null);
    const combatOf = (m: ServerMessage) => (m.type === 'combat' ? m.state : null);
    const makeToken = async (name: string, extra: Record<string, unknown> = {}) =>
      tokOf(
        await g.act(
          {
            type: 'token.create',
            sceneId,
            name,
            assetId: null,
            color: '#aa3333',
            x: 100,
            y: 100,
            size: 1,
            hidden: false,
            ownerPlayerId: null,
            ...extra,
          } as never,
          (m) => tokOf(m)?.name === name,
        ),
      )!;
    const orc = await makeToken('Ork');
    const ada = await makeToken('Ada', { ownerPlayerId: alexId });
    await g.act(
      {
        type: 'combat.add',
        entries: [
          { name: 'Ork', tokenId: orc.id, characterId: null, hidden: false, initiative: 10 },
        ],
      },
      (m) => (combatOf(m)?.combatants.length ?? 0) === 1,
    );
    await g.act({ type: 'combat.start' }, (m) => !!combatOf(m)?.active);

    // Fester Wurf ohne W20: kein RK-Vergleich, Ziele gelten als getroffen. SG 40 misslingt immer.
    const onHit = {
      ability: 'con',
      dc: 40,
      half: true,
      damage: '2d4',
      condition: 'paralyzed',
      rounds: 10,
      repeat: true,
    } as const;
    const alexRider = a.next((m) => !!msgOf(m)?.save && msgOf(m)?.text === 'Klauen');
    const orcParalyzed = g.next(
      (m) => tokOf(m)?.id === orc.id && !!tokOf(m)!.conditions.includes('paralyzed'),
    );
    const effectSet = g.next(
      (m) => combatOf(m)?.combatants[0]?.effects[0]?.condition === 'paralyzed',
    );
    const rolled = g.next(
      (m) =>
        msgOf(m)?.text === 'Klauen' &&
        msgOf(m)?.save?.targets.find((x) => x.tokenId === orc.id)?.outcome === 'fail',
    );
    await g.act(
      {
        type: 'dice.roll',
        expression: '15',
        label: 'Klauen',
        attack: { targetIds: [orc.id, ada.id], damage: '1d4', onHit },
      },
      (m) => !!msgOf(m)?.attack,
    );
    const rider = msgOf(await rolled)!;
    expect(rider.roll).not.toBeNull();
    expect(rider.save).toMatchObject({
      dc: 40,
      ability: 'con',
      half: true,
      condition: 'paralyzed',
    });
    const byId = (id: string) => rider.save!.targets.find((x) => x.tokenId === id)!;
    expect(byId(orc.id)).toMatchObject({ outcome: 'fail', byGm: true });
    expect(byId(ada.id)).toMatchObject({ outcome: 'pending' });
    await orcParalyzed;
    expect(combatOf(await effectSet)!.combatants[0]!.effects[0]).toMatchObject({
      name: 'Klauen',
      rounds: 10,
      save: { ability: 'con', dc: 40 },
    });

    // Spieler würfelt die Rettung der eigenen Figur selbst.
    const forAlex = msgOf(await alexRider)!;
    await a.act(
      { type: 'save.roll', messageId: forAlex.id, tokenIds: [ada.id] },
      (m) => tokOf(m)?.id === ada.id && !!tokOf(m)!.conditions.includes('paralyzed'),
    );

    // Angriff eines Spielers: NSC-Rettung bleibt offen, die SL würfelt sie selbst.
    const byPlayer = msgOf(
      await a.act(
        {
          type: 'dice.roll',
          expression: '15',
          label: 'Dolch',
          attack: { targetIds: [orc.id], onHit },
        },
        (m) => !!msgOf(m)?.save && msgOf(m)?.text === 'Dolch',
      ),
    )!;
    expect(byPlayer.save!.targets[0]).toMatchObject({ tokenId: orc.id, outcome: 'pending' });

    // Kaputter Zusatzschaden fällt vor dem Wurf auf.
    const bad = await g.act(
      {
        type: 'dice.roll',
        expression: '15',
        attack: { targetIds: [orc.id], onHit: { ...onHit, damage: 'x' } },
      },
      isError,
    );
    expect(bad.type === 'error' && bad.code).toBe('diceExpression');
  });
});

describe('Protokoll-Export', () => {
  it('liefert das ganze Protokoll, gefiltert wie live', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const kim = await joinPlayer(srv.base, adv.inviteToken, 'Kim');
    const g = await connect(srv.base, adv.id, gm);
    const k = await connect(srv.base, adv.id, kim);
    const isMsg = (m: ServerMessage) => m.type === 'message';
    await g.act({ type: 'chat.send', text: 'Offen' }, isMsg);
    await g.act({ type: 'dice.roll', expression: 'd6', label: 'Geheimwurf', hidden: true }, isMsg);
    await k.act({ type: 'chat.send', text: 'Nur SL', to: ['gm'] }, isMsg);

    const forAlex = await alex.get(`/api/adventures/${adv.id}/log`);
    expect(forAlex.status).toBe(200);
    expect(forAlex.raw.headers.get('cache-control')).toContain('no-store');
    expect((forAlex.json as { truncated: boolean }).truncated).toBe(false);
    const text = JSON.stringify(forAlex.json);
    expect(text).toContain('Offen');
    expect(text).not.toContain('Geheimwurf');
    expect(text).not.toContain('Nur SL');
    const forGm = JSON.stringify((await gm.get(`/api/adventures/${adv.id}/log`)).json);
    expect(forGm).toContain('Geheimwurf');
    expect(forGm).toContain('Nur SL');
    expect((await new Agent(srv.base).get(`/api/adventures/${adv.id}/log`)).status).toBe(404);
  });
});

describe('Herunterfahren', () => {
  it('beendet offene Verbindungen, statt beim Schließen zu hängen', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm);
    const g = await Client.connect(srv.base, adv.id, gm); // bewusst offen lassen

    const closed = Promise.race([
      srv.app.close().then(() => 'zu'),
      new Promise((resolve) => setTimeout(() => resolve('hängt'), 2000)),
    ]);
    expect(await closed).toBe('zu');
    expect(await g.closed).toBe(1006);
  });
});

describe('Grenzen gegen Missbrauch', () => {
  it('begrenzt die Zahl der Charaktere pro Spieler', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const a = await connect(srv.base, adv.id, alex);
    const isChar = (m: ServerMessage) => m.type === 'upsert' && m.kind === 'character';
    for (let i = 0; i < CHARACTER_MAX_PER_PLAYER; i++)
      await a.act(
        { type: 'character.create', name: `Held ${i}`, templateId: 'free', ownerPlayerId: null },
        isChar,
      );
    const err = await a.act(
      { type: 'character.create', name: 'Einer zu viel', templateId: 'free', ownerPlayerId: null },
      (m) => isChar(m) || isError(m),
    );
    expect(err).toMatchObject({ type: 'error', code: 'tooManyCharacters' });
  });

  it('begrenzt gleichzeitige Verbindungen pro Person', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    for (let i = 0; i < WS_MAX_PER_VIEWER; i++) await connect(srv.base, adv.id, alex);
    await expect(Client.connect(srv.base, adv.id, alex)).rejects.toThrow('closed 4429');
    // Die Spielleitung kommt trotzdem herein.
    await connect(srv.base, adv.id, gm);
  });
});

describe('Versteckte Figuren verraten sich nicht', () => {
  it('schickt Spielern weder Änderung noch Löschung einer nie gesehenen Figur', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm, true);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const g = await connect(srv.base, adv.id, gm);
    const a = await connect(srv.base, adv.id, alex);
    const sceneId = g.state.adventure.activeSceneId!;
    const isTok = (m: ServerMessage) => m.type === 'upsert' && m.kind === 'token';
    const created = (await g.act(
      {
        type: 'token.create',
        sceneId,
        name: 'Lauernder Ghul',
        assetId: null,
        color: '#335533',
        x: 100,
        y: 100,
        size: 1,
        hidden: true,
        ownerPlayerId: null,
      },
      isTok,
    )) as Extract<ServerMessage, { type: 'upsert'; kind: 'token' }>;
    const id = created.item.id;
    const since = a.messages.length;
    await g.act({ type: 'token.update', id, name: 'Ghul (wach)' }, isTok);
    await g.act({ type: 'token.delete', id }, (m) => m.type === 'remove');
    const seen = await a.settle(since);
    expect(JSON.stringify(seen)).not.toContain(id);

    // Sichtbare Figur: Löschen kommt weiterhin an.
    const aSees = a.next((m) => isTok(m) && 'item' in m && m.item.id !== id);
    g.send({
      type: 'token.create',
      sceneId,
      name: 'Wache',
      assetId: null,
      color: '#335533',
      x: 1,
      y: 1,
      size: 1,
      hidden: false,
      ownerPlayerId: null,
    });
    const shown = (await aSees) as Extract<ServerMessage, { type: 'upsert'; kind: 'token' }>;
    const removed = a.next((m) => m.type === 'remove' && m.id === shown.item.id);
    g.send({ type: 'token.delete', id: shown.item.id });
    await removed;
  });
});
