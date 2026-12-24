import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Character, Player, ServerMessage, Token } from '@vtt/shared';
import { serverCtx } from '../src/actions';
import { endAbsences } from '../src/standIn';
import { moveToFloor } from '../src/floors';
import { getOne, toScene, toToken } from '../src/repo';
import {
  Client,
  createAdventure,
  joinPlayer,
  setupGm,
  startServer,
  type Agent,
  type Server,
} from './helpers';

/* Vertretung für fehlende Spieler (#209). Ben fehlt, Alex springt ein, Cem schaut als Dritter zu. */

let srv: Server;
const open: Client[] = [];

beforeEach(async () => {
  srv = await startServer();
});
afterEach(async () => {
  open.splice(0).forEach((c) => c.close());
  await srv.close();
});

const isError = (m: ServerMessage) => m.type === 'error';
const isSnapshot = (m: ServerMessage) => m.type === 'snapshot';
const up = (kind: string) => (m: ServerMessage) => m.type === 'upsert' && m.kind === kind;
const itemOf = <T>(m: ServerMessage) => (m as unknown as { item: T }).item;
const code = (m: ServerMessage) => (m as { code?: string }).code;

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const agents: Record<string, Agent> = {};
  for (const name of ['Alex', 'Ben', 'Cem'])
    agents[name] = await joinPlayer(srv.base, adv.inviteToken, name);
  const connect = async (agent: Agent, as?: string) => {
    const c = await Client.connect(srv.base, adv.id, agent, as);
    open.push(c);
    return c;
  };
  const g = await connect(gm);
  const pid = (name: string) => g.state.players.find((p) => p.name === name)!.id;
  const active = g.next(up('adventure'));
  const sceneId = itemOf<{ id: string }>(
    await g.act({ type: 'scene.create', name: 'Gruft' }, up('scene')),
  ).id;
  await active;
  const sheet = async (name: string, ownerPlayerId: string | null) =>
    itemOf<Character>(
      await g.act(
        { type: 'character.create', name, templateId: 'dnd5e', ownerPlayerId },
        up('character'),
      ),
    ).id;
  const token = async (name: string, x: number, ownerPlayerId: string | null) =>
    itemOf<Token>(
      await g.act(
        {
          type: 'token.create',
          sceneId,
          name,
          assetId: null,
          color: '#666666',
          x,
          y: 100,
          size: 1,
          hidden: false,
          ownerPlayerId,
        },
        up('token'),
      ),
    ).id;
  const hero = await sheet('Brom', pid('Ben'));
  const heroToken = await token('Brom', 300, pid('Ben'));
  const absence = (id: string, value: string | null) =>
    g.act(
      { type: 'player.absence', id, absence: value },
      (m) => up('player')(m) && itemOf<Player>(m).id === id,
    );
  return { gm, adv, agents, connect, g, pid, sceneId, sheet, token, hero, heroToken, absence };
}

type Setup = Awaited<ReturnType<typeof setup>>;

/** Alex vertritt Ben; liefert Alex' frische Verbindung. */
async function standIn(s: Setup): Promise<Client> {
  const a = await s.connect(s.agents['Alex']!);
  const fresh = a.next(isSnapshot);
  await s.absence(s.pid('Ben'), s.pid('Alex'));
  await fresh;
  return a;
}

const char = (c: Client, id: string) => c.state.characters.find((x) => x.id === id)!;
const tok = (c: Client, id: string) => c.state.tokens.find((x) => x.id === id);

describe('Vertretung', () => {
  it('gibt dem Vertreter Bogen, Figur und Würfe, der Platz bleibt beim Besitzer', async () => {
    const s = await setup();
    const a = await standIn(s);
    expect(char(a, s.hero)).toMatchObject({
      ownerPlayerId: s.pid('Alex'),
      standInFor: s.pid('Ben'),
    });
    expect(tok(a, s.heroToken)).toMatchObject({
      ownerPlayerId: s.pid('Alex'),
      characterId: s.hero,
    });
    // Alle anderen sehen weiter den echten Besitzer.
    const c = await s.connect(s.agents['Cem']!);
    expect(char(c, s.hero).ownerPlayerId).toBe(s.pid('Ben'));
    expect(char(c, s.hero).standInFor).toBeUndefined();

    const moved = s.g.next(up('token'));
    a.send({ type: 'token.move', id: s.heroToken, x: 350, y: 100 });
    expect(itemOf<Token>(await moved)).toMatchObject({ x: 350, ownerPlayerId: s.pid('Ben') });

    const saved = s.g.next(up('character'));
    a.send({ type: 'character.update', id: s.hero, values: { str: 16 } });
    expect(itemOf<Character>(await saved)).toMatchObject({
      values: { str: 16 },
      ownerPlayerId: s.pid('Ben'),
    });
    const rolled = await a.act(
      { type: 'dice.roll', expression: '1d20', as: s.hero },
      (m) => m.type === 'message' || isError(m),
    );
    expect(rolled).toMatchObject({ item: { characterName: 'Brom', authorName: 'Alex' } });
    expect(
      srv.db.prepare('SELECT owner_player_id AS o FROM characters WHERE id = ?').get(s.hero),
    ).toEqual({ o: s.pid('Ben') });
  });

  it('gilt für beide: Der Besitzer behält seine Rechte', async () => {
    const s = await setup();
    const b = await s.connect(s.agents['Ben']!);
    await standIn(s);
    expect(char(b, s.hero).ownerPlayerId).toBe(s.pid('Ben'));
    const saved = s.g.next(up('character'));
    b.send({ type: 'character.update', id: s.hero, name: 'Brom II' });
    expect(itemOf<Character>(await saved).name).toBe('Brom II');
  });

  it('verschenkt den Charakter nicht und lässt Dritte weiter außen vor', async () => {
    const s = await setup();
    const a = await standIn(s);
    const c = await s.connect(s.agents['Cem']!);
    const give = { type: 'character.update', id: s.hero, ownerPlayerId: s.pid('Alex') } as const;
    expect(code(await a.act(give, isError))).toBe('forbidden');
    expect(code(await a.act({ type: 'character.delete', id: s.hero }, isError))).toBe('forbidden');
    const move = { type: 'token.move', id: s.heroToken, x: 10, y: 10 } as const;
    expect(code(await c.act(move, isError))).toBe('forbidden');
  });

  it('endet sofort, wenn der Besitzer zurück ist', async () => {
    const s = await setup();
    const a = await standIn(s);
    const b = await s.connect(s.agents['Ben']!);
    const fresh = a.next(isSnapshot);
    b.send({ type: 'player.absence', id: s.pid('Ben'), absence: null });
    await fresh;
    expect(char(a, s.hero).ownerPlayerId).toBe(s.pid('Ben'));
    const move = { type: 'token.move', id: s.heroToken, x: 10, y: 10 } as const;
    expect(code(await a.act(move, isError))).toBe('forbidden');
  });

  it('lässt den Vertreter abgeben, aber niemanden sich selbst einsetzen', async () => {
    const s = await setup();
    const c = await s.connect(s.agents['Cem']!);
    const b = await s.connect(s.agents['Ben']!);
    const set = (id: string, absence: string | null) =>
      ({ type: 'player.absence', id, absence }) as const;
    // Dritter für sich, Besitzer für einen anderen, unbekannter Platz.
    expect(code(await c.act(set(s.pid('Ben'), s.pid('Cem')), isError))).toBe('forbidden');
    expect(code(await b.act(set(s.pid('Ben'), s.pid('Cem')), isError))).toBe('forbidden');
    expect(code(await c.act(set('gibtsnicht', null), isError))).toBe('forbidden');
    const a = await standIn(s);
    expect(code(await c.act(set(s.pid('Ben'), 'out'), isError))).toBe('forbidden');
    expect(code(await a.act(set(s.pid('Ben'), null), isError))).toBe('forbidden');
    const told = s.g.next(up('player'));
    a.send(set(s.pid('Ben'), 'out'));
    expect(itemOf<Player>(await told).absence).toBe('out');
  });

  it('nimmt nur anwesende Mitspieler und löst Ketten auf', async () => {
    const s = await setup();
    const g = s.g;
    const set = (id: string, absence: string) =>
      g.act({ type: 'player.absence', id, absence }, isError);
    expect(code(await set(s.pid('Ben'), s.pid('Ben')))).toBe('standInUnfit');
    expect(code(await set(s.pid('Ben'), 'fremd'))).toBe('notFound');
    await s.absence(s.pid('Cem'), 'out');
    expect(code(await set(s.pid('Ben'), s.pid('Cem')))).toBe('standInUnfit');

    const a = await standIn(s);
    const ben = () =>
      srv.db.prepare('SELECT absence FROM players WHERE id = ?').get(s.pid('Ben')) as {
        absence: string | null;
      };
    // Alex sieht nur noch zu: Ben ist unvertreten, seine Figur nicht mehr in Alex' Hand.
    g.send({ type: 'player.update', id: s.pid('Alex'), spectator: true });
    await a.settle(0);
    expect(ben().absence).toBe('out');
    await g.act({ type: 'player.update', id: s.pid('Alex'), spectator: false }, up('player'));
    await s.absence(s.pid('Ben'), s.pid('Alex'));
    // Alex fehlt selbst.
    await s.absence(s.pid('Alex'), 'out');
    await g.settle(0);
    expect(ben().absence).toBe('out');
    await s.absence(s.pid('Alex'), null);
    await s.absence(s.pid('Ben'), s.pid('Alex'));
    g.send({ type: 'player.remove', id: s.pid('Alex') });
    await g.settle(0);
    expect(ben().absence).toBe('out');
  });

  it('hält Geflüstertes, Handouts und eigene Würfe des Besitzers zurück', async () => {
    const s = await setup();
    const b = await s.connect(s.agents['Ben']!);
    const a = await standIn(s);
    const before = a.messages.length;
    const got = b.next((m) => m.type === 'message');
    s.g.send({ type: 'chat.send', text: 'Nur für Ben', to: [s.pid('Ben')] });
    await got;
    const made = itemOf<{ id: string }>(
      await s.g.act(
        { type: 'handout.create', title: 'Bens Brief', body: 'geheim', assetId: null },
        up('handout'),
      ),
    );
    const shown = b.next(up('handout'));
    s.g.send({
      type: 'handout.update',
      id: made.id,
      visibility: 'some',
      playerIds: [s.pid('Ben')],
    });
    await shown;
    expect(JSON.stringify(await a.settle(before))).not.toMatch(/Nur für Ben|Bens Brief/);
    // Auch der Gesamtzustand nach dem Neuladen verrät nichts.
    const again = await s.connect(s.agents['Alex']!);
    expect(char(again, s.hero).standInFor).toBe(s.pid('Ben'));
    expect(JSON.stringify(again.state)).not.toMatch(/Nur für Ben|Bens Brief/);
  });

  it('leiht dem Vertreter die Augen im Dunkeln, nur solange er vertritt', async () => {
    const s = await setup();
    await s.token('Alrik', 5000, s.pid('Alex'));
    const foe = await s.token('Ghul', 340, null);
    s.g.send({ type: 'token.update', id: s.heroToken, light: 5 });
    await s.g.act({ type: 'scene.update', id: s.sceneId, darkness: 1 }, up('scene'));
    // Zwischen Alrik und dem Ghul steht eine Mauer.
    await s.g.act(
      { type: 'walls.update', sceneId: s.sceneId, add: [1000, 0, 1000, 3000] },
      up('scene'),
    );
    const alone = await s.connect(s.agents['Alex']!);
    expect(tok(alone, foe)).toBeUndefined();
    const a = await standIn(s);
    expect(tok(a, foe)?.name).toBe('Ghul');
    // Die Spieleransicht der SL zeigt dasselbe.
    expect(tok(await s.connect(s.gm, s.pid('Alex')), foe)?.name).toBe('Ghul');
    const fresh = a.next(isSnapshot);
    await s.absence(s.pid('Ben'), 'gm');
    await fresh;
    expect(tok(a, foe)).toBeUndefined();
  });

  it('beantwortet angeforderte Proben und Angebote für den Vertretenen', async () => {
    const s = await setup();
    const a = await standIn(s);
    const asked = a.next((m) => m.type === 'message');
    s.g.send({ type: 'check.request', field: 'perception', characterIds: [s.hero], dc: 10 });
    const { item: message } = (await asked) as Extract<ServerMessage, { type: 'message' }>;
    await a.act(
      { type: 'check.roll', messageId: message.id, characterIds: [s.hero] },
      (m) => (m.type === 'message' && m.item.id === message.id) || isError(m),
    );
    const row = srv.db
      .prepare('SELECT check_req AS c FROM messages WHERE id = ?')
      .get(message.id) as { c: string };
    expect(JSON.parse(row.c).targets[0].outcome).not.toBe('pending');

    const cemHero = await s.sheet('Cira', s.pid('Cem'));
    await s.g.act(
      {
        type: 'character.update',
        id: cemHero,
        items: [
          { kind: 'item', name: 'Seil', qty: 1, note: '', roll: '', uses: null, usesMax: null },
        ],
      },
      up('character'),
    );
    const c = await s.connect(s.agents['Cem']!);
    const offered = a.next((m) => m.type === 'offers' && m.state.length > 0);
    c.send({ type: 'item.give', characterId: cemHero, index: 0, name: 'Seil', qty: 1, to: s.hero });
    const { state } = (await offered) as Extract<ServerMessage, { type: 'offers' }>;
    const taken = a.next((m) => up('character')(m) && itemOf<Character>(m).id === s.hero);
    a.send({ type: 'item.accept', id: state[0]!.id });
    expect(itemOf<Character>(await taken).items).toMatchObject([{ name: 'Seil' }]);
  });
});

describe('Vertretung hinterlässt nichts', () => {
  it('gibt magische Dunkelheit des Vertreters an den Besitzer zurück', async () => {
    const s = await setup();
    const a = await standIn(s);
    const zones = () =>
      JSON.parse(
        (
          srv.db.prepare('SELECT dark_zones AS z FROM scenes WHERE id = ?').get(s.sceneId) as {
            z: string;
          }
        ).z,
      ) as { id: string; authorId: string }[];
    await a.act(
      { type: 'darkzone.add', sceneId: s.sceneId, x: 100, y: 100, r: 50, as: s.hero },
      (m) => up('scene')(m) || isError(m),
    );
    const [zone] = zones();
    expect(zone?.authorId).toBe(s.pid('Ben'));
    await s.absence(s.pid('Ben'), null);
    const remove = { type: 'darkzone.remove', sceneId: s.sceneId, id: zone!.id } as const;
    expect(code(await a.act(remove, isError))).toBe('forbidden');
    const b = await s.connect(s.agents['Ben']!);
    await b.act(remove, up('scene'));
    expect(zones()).toEqual([]);
  });

  it('zieht den Vertreter erst aufs nächste Stockwerk, wenn alle seine Figuren dort sind', async () => {
    const s = await setup();
    const own = await s.token('Alrik', 100, s.pid('Alex'));
    await standIn(s);
    const cellar = itemOf<{ id: string }>(
      await s.g.act({ type: 'scene.create', name: 'Keller' }, up('scene')),
    ).id;
    const sceneOf = (name: string) =>
      (
        srv.db.prepare('SELECT scene_id AS i FROM players WHERE id = ?').get(s.pid(name)) as {
          i: string | null;
        }
      ).i;
    const move = (id: string) => {
      const t = getOne(srv.db, 'tokens', toToken, id, s.adv.id)!;
      const target = getOne(srv.db, 'scenes', toScene, cellar, s.adv.id)!;
      moveToFloor({ db: srv.db, rooms: srv.rooms, advId: s.adv.id }, t, target, { x: 50, y: 50 });
    };
    move(own);
    expect(sceneOf('Alex')).toBeNull();
    move(s.heroToken);
    expect([sceneOf('Alex'), sceneOf('Ben')]).toEqual([cellar, cellar]);
  });
});

describe('Vertretung im Kampfrausch', () => {
  it('sperrt Zauber auch für den Vertreter', async () => {
    const s = await setup();
    const a = await standIn(s);
    await s.g.act({ type: 'character.update', id: s.hero, values: { rage: 5 } }, up('character'));
    const refused = a.next(isError);
    a.send({
      type: 'spell.buff',
      label: 'Segnen',
      as: s.hero,
      buff: 'bless',
      targetIds: [s.heroToken],
    });
    expect(code(await refused)).toBe('rageSpell');
  });
});

describe('Heute nicht dabei', () => {
  it('rastet nicht mit, vertreten aber schon', async () => {
    const s = await setup();
    const hurt = () =>
      s.g.act(
        { type: 'character.update', id: s.hero, values: { hp: 3, hpMax: 20 } },
        up('character'),
      );
    const hp = () =>
      JSON.parse(
        (srv.db.prepare('SELECT data FROM characters WHERE id = ?').get(s.hero) as { data: string })
          .data,
      ).hp;
    await s.sheet('Alrik', s.pid('Alex'));
    await hurt();
    await s.absence(s.pid('Ben'), 'out');
    s.g.send({ type: 'party.rest', kind: 'long' });
    await s.g.settle(0);
    expect(hp()).toBe(3);
    await s.absence(s.pid('Ben'), 'gm');
    s.g.send({ type: 'party.rest', kind: 'long' });
    await s.g.settle(0);
    expect(hp()).toBe(20);
  });
});

describe('Vertretung endet mit dem Abend', () => {
  const HOUR = 60 * 60_000;
  const sweep = (now: number) =>
    endAbsences(srv.db, srv.rooms, now, (id) => serverCtx(srv.db, srv.rooms, id));

  const absenceOf = (id: string) =>
    (
      srv.db.prepare('SELECT absence FROM players WHERE id = ?').get(id) as {
        absence: string | null;
      }
    ).absence;
  const isRoll = (m: ServerMessage) => m.type === 'message' && !!m.item.roll;
  const roll = (c: Client) => c.act({ type: 'dice.roll', expression: 'd20' }, isRoll);

  it('ist nach der Pause vorbei, und nur die SL liest es', async () => {
    const s = await setup();
    const alex = await standIn(s);
    for (let i = 0; i < 3; i++) await roll(alex);
    const now = Date.now();
    sweep(now + 5 * HOUR);
    expect(absenceOf(s.pid('Ben'))).toBe(s.pid('Alex'));

    const back = s.g.next((m) => up('player')(m) && !itemOf<Player>(m).absence);
    sweep(now + 7 * HOUR);
    await back;
    expect(absenceOf(s.pid('Ben'))).toBeNull();
    const note = srv.db.prepare('SELECT text, hidden FROM messages ORDER BY rowid DESC').get();
    expect(note).toMatchObject({ text: 'Neuer Abend: Ben gilt wieder als da.', hidden: 1 });
    // Der Vertreter kommt am nächsten Abend und führt den Bogen nicht mehr.
    const again = await s.connect(s.agents['Alex']!);
    expect(again.state.characters.find((c) => c.id === s.hero)?.ownerPlayerId).not.toBe(
      s.pid('Alex'),
    );
  });

  it('vorab Eingestelltes wartet: frühere Würfe und ein einzelner danach zählen nicht', async () => {
    const s = await setup();
    const alex = await s.connect(s.agents['Alex']!);
    for (let i = 0; i < 3; i++) await roll(alex);
    await new Promise((r) => setTimeout(r, 5));
    await s.absence(s.pid('Ben'), 'out');
    await roll(alex);
    sweep(Date.now() + 48 * HOUR);
    expect(absenceOf(s.pid('Ben'))).toBe('out');
  });

  it('fällt der Vertreter nach dem Abend weg, endet auch die Abwesenheit', async () => {
    const s = await setup();
    const alex = await standIn(s);
    for (let i = 0; i < 3; i++) await roll(alex);
    await s.absence(s.pid('Alex'), 'out');
    expect(absenceOf(s.pid('Ben'))).toBe('out');
    sweep(Date.now() + 7 * HOUR);
    expect(absenceOf(s.pid('Ben'))).toBeNull();
    expect(absenceOf(s.pid('Alex'))).toBe('out');
  });
});
