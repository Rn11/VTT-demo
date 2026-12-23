import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_TRAP,
  newRegionInput,
  type ClientMessage,
  type ServerMessage,
  type Snapshot,
} from '@vtt/shared';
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

const snap = (m: ServerMessage): Snapshot | null => (m.type === 'snapshot' ? m.state : null);
const idOf = (m: ServerMessage) => (m as { item: { id: string } }).item.id;

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const bea = await joinPlayer(srv.base, adv.inviteToken, 'Bea');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  const b = await Client.connect(srv.base, adv.id, bea);
  open.push(g, a, b);
  const pid = (name: string) => g.state.players.find((p) => p.name === name)!.id;
  const isScene = (m: ServerMessage) => m.type === 'upsert' && m.kind === 'scene';
  const activated = a.next((m) => !!snap(m)); // erste Szene wird aktiv
  const tavern = idOf(await g.act({ type: 'scene.create', name: 'Taverne' }, isScene));
  await activated;
  const crypt = idOf(await g.act({ type: 'scene.create', name: 'Gruft' }, isScene));
  const ghoul = idOf(
    await g.act(
      {
        type: 'token.create',
        sceneId: crypt,
        name: 'Ghul',
        assetId: null,
        color: '#666666',
        x: 100,
        y: 100,
        size: 1,
        hidden: false,
        ownerPlayerId: null,
      },
      (m) => m.type === 'upsert' && m.kind === 'token',
    ),
  );
  return { g, a, b, pid, tavern, crypt, ghoul, adv, alex };
}

describe('Gruppe aufteilen', () => {
  it('meldet der SL beim Zeigen erst die Szene, dann die Spieler', async () => {
    const { g, pid, crypt } = await setup();
    for (const name of ['Alex', 'Bea'])
      await g.act(
        { type: 'player.scene', id: pid(name), sceneId: crypt },
        (m) => m.type === 'upsert' && m.kind === 'player',
      );
    const since = g.messages.length;
    g.send({ type: 'scene.activate', id: crypt });
    const kinds = (await g.settle(since)).flatMap((m) =>
      m.type === 'upsert' && (m.kind === 'player' || m.kind === 'adventure') ? [m.kind] : [],
    );
    expect(kinds).toEqual(['adventure', 'player', 'player']);
  });

  it('schickt einen Spieler in eine andere Szene; nur er sieht deren Inhalt', async () => {
    const { g, a, b, pid, tavern, crypt, ghoul } = await setup();
    const sinceB = b.messages.length;
    const moved = a.next((m) => !!snap(m));
    g.send({ type: 'player.scene', id: pid('Alex'), sceneId: crypt });
    const s = snap(await moved)!;
    expect(s.adventure.activeSceneId).toBe(crypt);
    expect(s.scenes.map((x) => x.id)).toEqual([crypt]);
    expect(s.tokens.map((x) => x.id)).toContain(ghoul);
    expect(s.players.find((p) => p.name === 'Alex')!.sceneId).toBe(crypt);
    // Bea bleibt in der Taverne und erfährt nichts über Alex' Szene.
    const rest = await b.settle(sinceB);
    expect(rest.some((m) => m.type === 'snapshot')).toBe(false);
    const alexForBea = rest.find((m) => m.type === 'upsert' && m.kind === 'player');
    expect(alexForBea && 'sceneId' in (alexForBea as { item: object }).item).toBe(false);
    expect(b.state.adventure.activeSceneId).toBe(tavern);
  });

  it('Änderungen auf der Nebenszene gehen nur an Spieler dort', async () => {
    const { g, a, b, pid, crypt, ghoul } = await setup();
    const moved = a.next((m) => !!snap(m));
    g.send({ type: 'player.scene', id: pid('Alex'), sceneId: crypt });
    await moved;
    const sinceB = b.messages.length;
    const seen = a.next((m) => m.type === 'upsert' && m.kind === 'token' && idOf(m) === ghoul);
    g.send({ type: 'token.move', id: ghoul, x: 150, y: 150 });
    await seen;
    const rest = await b.settle(sinceB);
    expect(rest.some((m) => m.type === 'upsert' && m.kind === 'token')).toBe(false);
    // Ping auf der Gruft: nur Alex.
    const ping = a.next((m) => m.type === 'ping');
    const sinceB2 = b.messages.length;
    g.send({ type: 'map.ping', sceneId: crypt, x: 1, y: 1 });
    await ping;
    expect((await b.settle(sinceB2)).some((m) => m.type === 'ping')).toBe(false);
  });

  it('Zeigestock: nur wer auf derselben Szene ist, sieht ihn; fremde Szene still verworfen', async () => {
    const { g, a, b, pid, tavern, crypt } = await setup();
    const moved = a.next((m) => !!snap(m));
    g.send({ type: 'player.scene', id: pid('Alex'), sceneId: crypt });
    await moved;
    const isPointer = (m: { type: string }) => m.type === 'pointer';
    const [sinceA, sinceB] = [a.messages.length, b.messages.length];
    a.send({ type: 'map.pointer', sceneId: tavern, at: { x: 9, y: 9 } });
    const seen = g.next(isPointer);
    a.send({ type: 'map.pointer', sceneId: crypt, at: { x: 1, y: 2 } });
    expect(await seen).toEqual({
      type: 'pointer',
      from: pid('Alex'),
      sceneId: crypt,
      at: { x: 1, y: 2 },
    });
    // Wegnehmen kommt trotz Drosselung sofort durch.
    const gone = g.next((m) => m.type === 'pointer' && m.at === null);
    a.send({ type: 'map.pointer', sceneId: crypt, at: null });
    await gone;
    expect((await b.settle(sinceB)).some(isPointer)).toBe(false);
    // Kein Echo und keine Fehlermeldung an den Absender.
    expect((await a.settle(sinceA)).some((m) => isPointer(m) || m.type === 'error')).toBe(false);
  });

  it('Spieler dürfen nur auf ihrer eigenen Szene handeln', async () => {
    const { g, a, b, pid, tavern, crypt } = await setup();
    const moved = a.next((m) => !!snap(m));
    g.send({ type: 'player.scene', id: pid('Alex'), sceneId: crypt });
    await moved;
    const err = a.next((m) => m.type === 'error');
    a.send({ type: 'map.ping', sceneId: tavern, x: 1, y: 1 });
    expect(await err).toMatchObject({ code: 'forbidden' });
    const ok = g.next((m) => m.type === 'ping');
    a.send({ type: 'map.ping', sceneId: crypt, x: 1, y: 1 });
    await ok;
    // Bea (Taverne) darf nicht in die Gruft pingen.
    const err2 = b.next((m) => m.type === 'error');
    b.send({ type: 'map.ping', sceneId: crypt, x: 1, y: 1 });
    expect(await err2).toMatchObject({ code: 'forbidden' });
  });

  it('Szene aktivieren holt alle zurück; Nebenszene löschen schickt zur Gruppe', async () => {
    const { g, a, pid, tavern, crypt } = await setup();
    let moved = a.next((m) => !!snap(m));
    g.send({ type: 'player.scene', id: pid('Alex'), sceneId: crypt });
    await moved;
    moved = a.next((m) => !!snap(m));
    g.send({ type: 'scene.activate', id: tavern });
    expect(snap(await moved)!.adventure.activeSceneId).toBe(tavern);
    expect(a.state.players.find((p) => p.name === 'Alex')!.sceneId ?? null).toBeNull();

    moved = a.next((m) => !!snap(m));
    g.send({ type: 'player.scene', id: pid('Alex'), sceneId: crypt });
    await moved;
    moved = a.next((m) => !!snap(m));
    g.send({ type: 'scene.delete', id: crypt });
    expect(snap(await moved)!.adventure.activeSceneId).toBe(tavern);
  });

  it('nur die SL darf Spieler verschieben; aktive Szene heißt „mit der Gruppe“', async () => {
    const { g, a, pid, tavern, crypt } = await setup();
    const err = a.next((m) => m.type === 'error');
    a.send({ type: 'player.scene', id: pid('Alex'), sceneId: crypt });
    expect(await err).toMatchObject({ code: 'forbidden' });
    const up = g.next((m) => m.type === 'upsert' && m.kind === 'player');
    g.send({ type: 'player.scene', id: pid('Bea'), sceneId: crypt });
    expect(((await up) as { item: { sceneId: string } }).item.sceneId).toBe(crypt);
    const back = g.next((m) => m.type === 'upsert' && m.kind === 'player');
    g.send({ type: 'player.scene', id: pid('Bea'), sceneId: tavern });
    expect(((await back) as { item: { sceneId: string | null } }).item.sceneId).toBeNull();
  });

  /** Alex in der Gruft, Bea in der Taverne; liefert Hilfen fürs Protokoll. */
  async function splitUp() {
    const t = await setup();
    const moved = t.a.next((m) => !!snap(m));
    t.g.send({ type: 'player.scene', id: t.pid('Alex'), sceneId: t.crypt });
    await moved;
    const token = async (sceneId: string, name: string, ownerPlayerId: string | null) =>
      idOf(
        await t.g.act(
          {
            type: 'token.create',
            sceneId,
            name,
            assetId: null,
            color: '#666666',
            x: 300,
            y: 100,
            size: 1,
            hidden: false,
            ownerPlayerId,
          },
          (m) => m.type === 'upsert' && m.kind === 'token',
        ),
      );
    return { ...t, token };
  }
  const texts = (msgs: ServerMessage[]) =>
    msgs.flatMap((m) => (m.type === 'message' ? [m.item.text] : []));
  const isMsg = (text: string) => (m: ServerMessage) =>
    m.type === 'message' && m.item.text === text;

  it('Angriff auf der Nebenszene steht nur im Protokoll der Spieler dort', async () => {
    const { g, a, b, ghoul, crypt, pid, token, adv, alex } = await splitUp();
    const hero = await token(crypt, 'Alrik', pid('Alex'));
    const sinceB = b.messages.length;
    const seen = a.next(isMsg('Klaue'));
    const attack = { targetIds: [hero] };
    g.send({ type: 'dice.roll', expression: 'd20+4', label: 'Klaue', as: ghoul, attack });
    const m = (await seen) as { item: object };
    // Empfängerkreis verrät Spielern nicht, wer woanders ist.
    expect('audience' in m.item).toBe(false);
    expect(texts(await b.settle(sinceB))).toEqual([]);

    // Nach dem Zurückholen bleibt es getrennt: Gesamtzustand und Protokoll-Export.
    const back = b.next((x) => !!snap(x));
    g.send({ type: 'scene.activate', id: crypt });
    expect(snap(await back)!.messages.map((x) => x.text)).not.toContain('Klaue');
    const log = await alex.get(`/api/adventures/${adv.id}/log`);
    expect((log.json.messages as { text: string }[]).map((x) => x.text)).toContain('Klaue');
    expect(JSON.stringify(log.json)).not.toContain('audience');
  });

  it('Angriff in der Taverne bleibt Alex in der Gruft verborgen', async () => {
    const { g, a, b, tavern, pid, token } = await splitUp();
    const thug = await token(tavern, 'Schläger', null);
    const hero = await token(tavern, 'Bruna', pid('Bea'));
    const sinceA = a.messages.length;
    const seen = b.next(isMsg('Keule'));
    const attack = { targetIds: [hero] };
    g.send({ type: 'dice.roll', expression: 'd20+4', label: 'Keule', as: thug, attack });
    await seen;
    expect(texts(await a.settle(sinceA))).toEqual([]);
  });

  it('SL handelt per Bogen: Szene der verknüpften Figur zählt', async () => {
    const { g, a, b, ghoul, crypt, pid, token } = await splitUp();
    const sheet = idOf(
      await g.act(
        { type: 'character.create', name: 'Ghul', templateId: 'dnd5e', ownerPlayerId: null },
        (m) => m.type === 'upsert' && m.kind === 'character',
      ),
    );
    await g.act(
      { type: 'token.update', id: ghoul, characterId: sheet },
      (m) => m.type === 'upsert' && m.kind === 'token',
    );
    const hero = await token(crypt, 'Alrik', pid('Alex'));
    const sinceB = b.messages.length;
    const seen = a.next(isMsg('Biss'));
    const attack = { targetIds: [hero] };
    g.send({ type: 'dice.roll', expression: 'd20+4', label: 'Biss', as: sheet, attack });
    await seen;
    expect(texts(await b.settle(sinceB))).toEqual([]);
  });

  it('Bogen mit Figuren auf beiden Szenen: Ziel bzw. getroffene Figur bestimmt die Szene', async () => {
    const { g, a, b, ghoul, crypt, tavern, pid, token } = await splitUp();
    const sheet = idOf(
      await g.act(
        { type: 'character.create', name: 'Ghul', templateId: 'dnd5e', ownerPlayerId: null },
        (m) => m.type === 'upsert' && m.kind === 'character',
      ),
    );
    await g.act(
      { type: 'character.update', id: sheet, values: { hp: 30, hpMax: 30 } },
      (m) => m.type === 'upsert' && m.kind === 'character',
    );
    const twin = await token(tavern, 'Ghul 2', null);
    for (const id of [ghoul, twin])
      await g.act(
        { type: 'token.update', id, characterId: sheet },
        (m) => m.type === 'upsert' && m.kind === 'token' && idOf(m) === id,
      );
    const hero = await token(crypt, 'Alrik', pid('Alex'));
    await g.act(
      { type: 'character.update', id: sheet, conditions: ['concentrating'] },
      (m) => m.type === 'upsert' && m.kind === 'character',
    );
    const sinceB = b.messages.length;
    const bite = a.next(isMsg('Biss'));
    const attack = { targetIds: [hero] };
    g.send({ type: 'dice.roll', expression: 'd20+4', label: 'Biss', as: sheet, attack });
    await bite;
    const conc = a.next((m) => m.type === 'message' && m.item.text.includes('Konzentrationswurf'));
    g.send({ type: 'token.hpDelta', ids: [ghoul], delta: -5 });
    await conc;
    expect(texts(await b.settle(sinceB))).toEqual([]);
  });

  it('zurückgelassene Figur: Besitzer sieht den Zauber und würfelt seine Rettung', async () => {
    const { g, a, tavern, pid, token } = await splitUp();
    const left = await token(tavern, 'Alrik', pid('Alex'));
    const seen = a.next(isMsg('Feuerball'));
    g.send({
      type: 'spell.cast',
      label: 'Feuerball',
      targetIds: [left],
      ability: 'dex',
      dc: 15,
      half: true,
    });
    const messageId = idOf(await seen);
    const rolled = a.next(
      (m) => m.type === 'message' && m.item.save?.targets[0]?.outcome !== 'pending',
    );
    a.send({ type: 'save.roll', messageId, tokenIds: [left] });
    await rolled;
  });

  it('Falle auf der Nebenszene nennt ihr Ziel nur dort', async () => {
    const { g, a, b, crypt, ghoul } = await splitUp();
    await g.act(
      {
        type: 'region.save',
        sceneId: crypt,
        region: {
          ...newRegionInput([280, 80, 420, 80, 420, 220, 280, 220], 'Grube'),
          effect: 'trap',
          visible: false,
          trap: { ...DEFAULT_TRAP, damage: '1d6' },
        },
      },
      (m) => m.type === 'upsert' && m.kind === 'scene',
    );
    const sinceB = b.messages.length;
    const seen = a.next(isMsg('Falle: Grube'));
    g.send({ type: 'token.move', id: ghoul, x: 350, y: 150 });
    await seen;
    expect(texts(await b.settle(sinceB))).toEqual([]);
  });

  it('Zauberfläche: Wirken und Treffer stehen nur im Protokoll der Spieler dort', async () => {
    const { g, a, b, ghoul, crypt, pid, token } = await splitUp();
    const hero = await token(crypt, 'Alrik', pid('Alex'));
    const sinceB = b.messages.length;
    const cast = a.next(isMsg('Todeswolke'));
    g.send({
      type: 'area.cast',
      label: 'Todeswolke',
      as: ghoul,
      at: { x: 900, y: 100 },
      cells: 2,
      affects: 'all',
      effect: { ability: 'con', dc: 15, half: true, damage: '5', damageType: 'poison' },
      rounds: 100,
      concentration: true,
    });
    await cast;
    const hit = a.next((m) => m.type === 'message' && m.item.i18n?.key === 'logArea');
    a.send({ type: 'token.move', id: hero, x: 900, y: 100 });
    await hit;
    expect(texts(await b.settle(sinceB))).toEqual([]);
  });

  it('Gespräch und freie Würfe erreichen weiter alle; NSC der Nebenszene sprechen nur dort', async () => {
    const { g, a, b, ghoul } = await splitUp();
    const chat = b.next(isMsg('Wo seid ihr?'));
    a.send({ type: 'chat.send', text: 'Wo seid ihr?' });
    await chat;
    const roll = b.next(isMsg('Glück'));
    a.send({ type: 'dice.roll', expression: 'd20', label: 'Glück' });
    await roll;
    const sinceB = b.messages.length;
    const growl = a.next(isMsg('Grrr'));
    g.send({ type: 'chat.send', text: 'Grrr', as: ghoul });
    await growl;
    expect(texts(await b.settle(sinceB))).toEqual([]);
  });

  /** Kampf auf der Nebenszene, der Ghul (nur Figur, SL) ist am Zug. */
  async function fight() {
    const t = await splitUp();
    const hero = await t.token(t.crypt, 'Alrik', t.pid('Alex'));
    const entry = (name: string, tokenId: string, initiative: number) => ({
      name,
      tokenId,
      characterId: null,
      hidden: false,
      initiative,
    });
    await t.g.act(
      { type: 'combat.add', entries: [entry('Ghul', t.ghoul, 20), entry('Alrik', hero, 5)] },
      (m) => m.type === 'combat' && m.state.combatants.length === 2,
    );
    await t.g.act({ type: 'combat.start' }, (m) => m.type === 'combat' && m.state.active);
    /** SL-Aktion: Fehlercode oder null. */
    const act = async (msg: ClientMessage) => {
      const m = await t.g.act(msg, (x) => x.type === 'error' || x.type === 'combat');
      return m.type === 'error' ? m.code : null;
    };
    const logged = (keys: string[]) => (m: ServerMessage) =>
      m.type === 'message' && keys.includes(m.item.i18n?.key ?? '');
    return { ...t, hero, act, logged };
  }

  it('SL hilft auf der Nebenszene; nur Spieler dort lesen es', async () => {
    const { a, b, hero, act, logged } = await fight();
    const sinceB = b.messages.length;
    const seen = a.next(logged(['logHelp']));
    expect(await act({ type: 'combat.standard', action: 'help', targetId: hero })).toBeNull();
    await seen;
    expect(texts(await b.settle(sinceB))).toEqual([]);
  });

  it.each([
    ['packt', { maneuver: 'grapple' }, ['logGrappleOk', 'logGrappleFail']],
    ['stößt', { maneuver: 'shove', mode: 'prone' }, ['logShoveProne', 'logShoveFail']],
  ] as const)('SL %s auf der Nebenszene; nur Spieler dort lesen es', async (_n, how, keys) => {
    const { a, b, hero, act, logged } = await fight();
    const sinceB = b.messages.length;
    const seen = a.next(logged([...keys]));
    expect(await act({ type: 'combat.maneuver', ...how, targetId: hero })).toBeNull();
    await seen;
    expect(texts(await b.settle(sinceB))).toEqual([]);
  });

  it('Ziele auf einer anderen Szene als der Handelnde bleiben unerreichbar', async () => {
    const { act, tavern, token, pid } = await fight();
    const bruna = await token(tavern, 'Bruna', pid('Bea'));
    expect(await act({ type: 'combat.standard', action: 'help', targetId: bruna })).toBe(
      'notFound',
    );
    expect(await act({ type: 'combat.maneuver', maneuver: 'grapple', targetId: bruna })).toBe(
      'notFound',
    );
  });

  /** Ghul-Bogen mit Figuren auf beiden Szenen; im Kampf eingetragen ist die in der Taverne. */
  async function twinFight() {
    const t = await fight();
    const { g, ghoul, hero, tavern, token } = t;
    const sheet = idOf(
      await g.act(
        { type: 'character.create', name: 'Ghul', templateId: 'dnd5e', ownerPlayerId: null },
        (m) => m.type === 'upsert' && m.kind === 'character',
      ),
    );
    const twin = await token(tavern, 'Ghul 2', null);
    for (const id of [ghoul, twin])
      await g.act(
        { type: 'token.update', id, characterId: sheet },
        (m) => m.type === 'upsert' && m.kind === 'token' && idOf(m) === id,
      );
    await g.act({ type: 'combat.end' }, (m) => m.type === 'combat' && !m.state.active);
    const entry = { hidden: false };
    const entries = [
      { ...entry, name: 'Ghul', tokenId: twin, characterId: sheet, initiative: 20 },
      { ...entry, name: 'Alrik', tokenId: hero, characterId: null, initiative: 5 },
    ];
    await g.act(
      { type: 'combat.add', entries },
      (m) => m.type === 'combat' && m.state.combatants.length === 2,
    );
    await g.act({ type: 'combat.start' }, (m) => m.type === 'combat' && m.state.active);
    return t;
  }

  it('Bogen mit Figuren auf beiden Szenen: Manöver läuft auf der Szene des Ziels', async () => {
    const { a, b, hero, act, logged } = await twinFight();
    await b.settle(b.messages.length);
    const sinceB = b.messages.length;
    const seen = a.next(logged(['logGrappleOk', 'logGrappleFail']));
    expect(await act({ type: 'combat.maneuver', maneuver: 'grapple', targetId: hero })).toBeNull();
    await seen;
    expect(texts(await b.settle(sinceB))).toEqual([]);
  });

  it.each([
    { type: 'combat.standard', action: 'help' },
    { type: 'combat.maneuver', maneuver: 'grapple' },
  ] as const)(
    'verdeckte Figur handelt ($type): Zwilling anderswo verrät sie nicht',
    async (how) => {
      const { g, a, ghoul, hero, act } = await twinFight();
      await g.act(
        { type: 'token.update', id: ghoul, hidden: true },
        (m) => m.type === 'upsert' && m.kind === 'token' && idOf(m) === ghoul,
      );
      await a.settle(a.messages.length);
      const sinceA = a.messages.length;
      expect(await act({ ...how, targetId: hero })).toBeNull();
      expect(texts(await a.settle(sinceA))).toEqual([]);
    },
  );

  it('Befreien läuft auf der Szene der gepackten Figur', async () => {
    const { g, ghoul, act, logged } = await twinFight();
    // Alrik packt den Ghul in der Gruft (Probe wiederholen, bis sie gelingt).
    await act({ type: 'combat.next' });
    const grapple = { type: 'combat.maneuver', maneuver: 'grapple', targetId: ghoul } as const;
    const held = () =>
      g.messages.some((m) => m.type === 'message' && m.item.i18n?.key === 'logGrappleOk');
    for (let i = 0; i < 40 && !held(); i++) {
      await act(grapple);
      await g.settle(g.messages.length);
    }
    expect(held()).toBe(true);
    await act({ type: 'combat.next' });
    const tried = g.next(logged(['logEscapeOk', 'logEscapeFail', 'logEscapeUnknown']));
    expect(await act({ type: 'combat.maneuver', maneuver: 'escape' })).toBeNull();
    const m = (await tried) as { item: { i18n?: { key: string } | null } };
    expect(m.item.i18n?.key).not.toBe('logEscapeUnknown');
  });

  it('Gruppe zusammen: alle lesen alles, auch Angriffe', async () => {
    const { g, a, b, tavern, ghoul } = await setup();
    await g.act({ type: 'scene.activate', id: tavern }, (m) => m.type === 'upsert');
    const both = [a.next(isMsg('Heulen')), b.next(isMsg('Heulen'))];
    g.send({ type: 'dice.roll', expression: 'd20', label: 'Heulen', as: ghoul });
    await Promise.all(both);
  });
});
