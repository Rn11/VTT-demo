import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { zoneSpot, type Encounter, type ServerMessage } from '@vtt/shared';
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

const isEncounter = (m: ServerMessage) => m.type === 'upsert' && m.kind === 'encounter';
const isError = (m: ServerMessage) => m.type === 'error';
const encounterOf = (m: ServerMessage): Encounter =>
  (m.type === 'upsert' && m.kind === 'encounter' ? m.item : null)!;

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm, true);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  open.push(g, a);
  const sceneId = g.state.adventure.activeSceneId!;
  return { gm, adv, alex, g, a, sceneId };
}

const goblins = (count: number, hidden: boolean) => ({
  entryId: 'srd-m-goblin',
  count,
  x: 300,
  y: 300,
  formation: 'line' as const,
  hidden,
  assetId: null,
});

describe('Begegnungen', () => {
  it('bleiben bei der Spielleitung und lassen sich bearbeiten', async () => {
    const { gm, adv, alex, g, a, sceneId } = await setup();
    const since = a.messages.length;
    const enc = encounterOf(
      await g.act({ type: 'encounter.create', sceneId, name: 'Hinterhalt' }, isEncounter),
    );
    expect(enc).toMatchObject({ name: 'Hinterhalt', sceneId, groups: [] });
    const updated = encounterOf(
      await g.act(
        { type: 'encounter.update', id: enc.id, groups: [goblins(3, true)] },
        isEncounter,
      ),
    );
    expect(updated.groups).toHaveLength(1);

    // Spieler erfahren nichts davon und dürfen nichts.
    const gone = g.next((m) => m.type === 'remove' && m.kind === 'encounter');
    const throwaway = encounterOf(
      await g.act({ type: 'encounter.create', sceneId, name: 'Weg' }, isEncounter),
    );
    g.send({ type: 'encounter.delete', id: throwaway.id });
    await gone;
    // Weder Inhalt noch Existenz (keine upsert/remove-Rahmen) erreichen Spieler.
    const frames = await a.settle(since);
    expect(JSON.stringify(frames)).not.toContain('Hinterhalt');
    expect(frames.some((m) => 'kind' in m && m.kind === 'encounter')).toBe(false);
    const denied = await a.act({ type: 'encounter.start', id: enc.id }, isError);
    expect(denied).toMatchObject({ code: 'forbidden' });
    const a2 = await Client.connect(srv.base, adv.id, alex);
    open.push(a2);
    expect(a2.state.encounters).toEqual([]);
    const g2 = await Client.connect(srv.base, adv.id, gm);
    open.push(g2);
    expect(g2.state.encounters.map((e) => e.name)).toEqual(['Hinterhalt']);

    const removed = g.next((m) => m.type === 'remove' && m.kind === 'encounter');
    g.send({ type: 'encounter.delete', id: enc.id });
    await removed;
  });

  it('startet: setzt Figuren, würfelt Initiative, beginnt den Kampf', async () => {
    const { g, a, sceneId } = await setup();
    const enc = encounterOf(
      await g.act(
        {
          type: 'encounter.create',
          sceneId,
          name: 'Goblins',
          groups: [goblins(2, false), { ...goblins(1, true), x: 600 }],
        },
        isEncounter,
      ),
    );
    const started = g.next((m) => m.type === 'combat' && m.state.active);
    g.send({ type: 'encounter.start', id: enc.id });
    const combat = await started;
    if (combat.type !== 'combat') throw new Error('kein Kampf');
    expect(combat.state.round).toBe(1);
    expect(combat.state.combatants).toHaveLength(3);
    expect(combat.state.combatants.every((c) => c.initiative !== null)).toBe(true);
    expect(combat.state.combatants.filter((c) => c.hidden)).toHaveLength(1);

    await g.settle(0);
    const tokens = g.messages
      .filter((m) => m.type === 'upsert' && m.kind === 'token')
      .map((m) => (m.type === 'upsert' && m.kind === 'token' ? m.item : null)!);
    const goblinTokens = new Map(
      tokens.filter((t) => t.name.startsWith('Goblin')).map((t) => [t.id, t]),
    );
    expect(goblinTokens.size).toBe(3);
    // Reihe: nebeneinander im Rasterabstand.
    const xs = [...goblinTokens.values()]
      .filter((t) => !t.hidden)
      .map((t) => t.x)
      .sort();
    expect(xs[1]! - xs[0]!).toBeGreaterThan(0);

    // Spieler sehen den verdeckten Goblin weder als Figur noch im Kampf.
    await a.settle(0);
    const pc = a.messages.filter((m) => m.type === 'combat').at(-1);
    expect(pc?.type === 'combat' && pc.state.combatants).toHaveLength(2);
  });

  it('nimmt die Gruppe mit in den Kampf: nur sichtbare eigene Figuren dieser Szene, jede einmal', async () => {
    const { g, a, sceneId } = await setup();
    const token = async (name: string, over: object) => {
      const m = await g.act(
        {
          type: 'token.create',
          sceneId,
          name,
          assetId: null,
          color: '#00aa00',
          x: 100,
          y: 100,
          size: 1,
          hidden: false,
          ownerPlayerId: null,
          ...over,
        },
        (x) => x.type === 'upsert' && x.kind === 'token' && x.item.name === name,
      );
      return m.type === 'upsert' ? m.item.id : '';
    };
    const ownerPlayerId = a.state.me.playerId!;
    await token('Mira', { ownerPlayerId });
    const early = await token('Hadrik', { ownerPlayerId });
    await token('Verborgen', { ownerPlayerId, hidden: true });
    await token('Wirtin', {});
    await g.act(
      {
        type: 'combat.add',
        entries: [
          { name: 'Hadrik', tokenId: early, characterId: null, hidden: false, initiative: 12 },
        ],
      },
      (m) => m.type === 'combat',
    );
    const enc = encounterOf(
      await g.act(
        { type: 'encounter.create', sceneId, name: 'A', groups: [goblins(1, false)] },
        isEncounter,
      ),
    );
    const started = await g.act(
      { type: 'encounter.start', id: enc.id },
      (m) => m.type === 'combat' && m.state.active,
    );
    const list = started.type === 'combat' ? started.state.combatants : [];
    expect(list.map((c) => c.name).toSorted()).toEqual(['Goblin', 'Hadrik', 'Mira']);
    expect(list.every((c) => c.initiative !== null)).toBe(true);
    expect(list.find((c) => c.name === 'Hadrik')?.initiative).toBe(12);
  });

  it('Verstärkung übernimmt die Initiative ihrer Gruppe ohne neuen Wurf', async () => {
    const { g, sceneId } = await setup();
    await g.act({ type: 'combat.settings', groupNpcs: true }, (m) => m.type === 'combat');
    const enc = encounterOf(
      await g.act(
        { type: 'encounter.create', sceneId, name: 'A', groups: [goblins(2, false)] },
        isEncounter,
      ),
    );
    g.send({ type: 'encounter.start', id: enc.id });
    await g.settle(0);
    const last = () => {
      const m = g.messages.filter((x) => x.type === 'combat').at(-1);
      return m?.type === 'combat' ? m.state.combatants : [];
    };
    const group = last()[0]!;
    await g.act(
      { type: 'combat.update', id: group.id, initiative: 99 },
      (m) => m.type === 'combat',
    );
    const since = g.messages.length;
    g.send({ type: 'encounter.start', id: enc.id });
    const frames = await g.settle(since);
    expect(last()).toHaveLength(4);
    expect(last().every((c) => c.group === group.group && c.initiative === 99)).toBe(true);
    expect(frames.some((m) => m.type === 'message' && m.item.kind === 'roll')).toBe(false);
  });

  it('läuft ein Kampf, stoßen die Monster dazu', async () => {
    const { g, sceneId } = await setup();
    const first = encounterOf(
      await g.act(
        { type: 'encounter.create', sceneId, name: 'A', groups: [goblins(1, false)] },
        isEncounter,
      ),
    );
    const second = encounterOf(
      await g.act(
        { type: 'encounter.create', sceneId, name: 'B', groups: [goblins(2, false)] },
        isEncounter,
      ),
    );
    await g.act(
      { type: 'encounter.start', id: first.id },
      (m) => m.type === 'combat' && m.state.active,
    );
    const joined = await g.act(
      { type: 'encounter.start', id: second.id },
      (m) =>
        m.type === 'combat' &&
        m.state.combatants.length === 3 &&
        m.state.combatants.every((c) => c.initiative !== null),
    );
    expect(joined.type === 'combat' && joined.state.round).toBe(1);
  });

  it('lehnt leere Begegnungen und fehlende Monster ab', async () => {
    const { g, sceneId } = await setup();
    const empty = encounterOf(
      await g.act({ type: 'encounter.create', sceneId, name: 'Leer' }, isEncounter),
    );
    expect(await g.act({ type: 'encounter.start', id: empty.id }, isError)).toMatchObject({
      code: 'encounterEmpty',
    });
    await g.act(
      {
        type: 'encounter.update',
        id: empty.id,
        groups: [goblins(1, false), { ...goblins(1, false), entryId: 'srd-i-dagger' }],
      },
      isEncounter,
    );
    const since = g.messages.length;
    expect(await g.act({ type: 'encounter.start', id: empty.id }, isError)).toMatchObject({
      code: 'notAMonster',
    });
    // Nichts halb gesetzt.
    const after = await g.settle(since);
    expect(after.some((m) => m.type === 'upsert' && m.kind === 'token')).toBe(false);
  });

  it('wandert mit Export und Import (Szene neu verknüpft)', async () => {
    const { gm, adv, g, sceneId } = await setup();
    await g.act(
      { type: 'encounter.create', sceneId, name: 'Höhle', groups: [goblins(2, true)] },
      isEncounter,
    );
    const exp = await gm.get(`/api/adventures/${adv.id}/export`);
    const form = new FormData();
    form.append(
      'file',
      new Blob([new Uint8Array(await exp.raw.arrayBuffer())], { type: 'application/zip' }),
      'x.zip',
    );
    const imp = await gm.request('POST', '/api/import', form);
    expect(imp.status).toBe(200);
    const g2 = await Client.connect(srv.base, imp.json.adventure.id, gm);
    open.push(g2);
    const [e] = g2.state.encounters;
    expect(e).toMatchObject({ name: 'Höhle', groups: [{ entryId: 'srd-m-goblin', count: 2 }] });
    expect(g2.state.scenes.map((s) => s.id)).toContain(e!.sceneId);
  });

  describe('ausgewürfelte Begegnung', () => {
    const hero = async (g: Client, sceneId: string, ownerPlayerId: string, name = 'Mira') => {
      const m = await g.act(
        {
          type: 'token.create',
          sceneId,
          name,
          assetId: null,
          color: '#00aa00',
          x: 725,
          y: 525,
          size: 1,
          hidden: false,
          ownerPlayerId,
        },
        (x) => x.type === 'upsert' && x.kind === 'token' && x.item.name === name,
      );
      return m.type === 'upsert' && m.kind === 'token' ? m.item : null!;
    };
    const tokensOf = (list: readonly ServerMessage[]) => {
      const byId = new Map(
        list.flatMap((m) =>
          m.type === 'upsert' && m.kind === 'token' ? [[m.item.id, m.item] as const] : [],
        ),
      );
      return [...byId.values()];
    };
    const place = (sceneId: string, over: object = {}) => ({
      type: 'encounter.place' as const,
      sceneId,
      monsters: [
        { entryId: 'srd-m-goblin', count: 3, assetId: null },
        { entryId: 'srd-m-hobgoblin', count: 1, assetId: null },
      ],
      hidden: true,
      fight: false,
      ...over,
    });

    it('setzt die Figuren verdeckt nahe der Gruppe, Spieler erfahren nichts', async () => {
      const { g, a, sceneId } = await setup();
      const mira = await hero(g, sceneId, a.state.me.playerId!);
      await a.settle(0);
      const [sinceG, sinceA] = [g.messages.length, a.messages.length];
      g.send(place(sceneId));
      const foes = tokensOf(await g.settle(sinceG));
      expect(foes.map((t) => t.name.replace(/ \d+$/, '')).toSorted()).toEqual([
        'Goblin',
        'Goblin',
        'Goblin',
        'Hobgoblin',
      ]);
      const size = g.state.scenes.find((s) => s.id === sceneId)!.gridSize;
      for (const t of foes) {
        expect(t).toMatchObject({ hidden: true, stance: 'foe', sceneId });
        const far = Math.max(Math.abs(t.x - mira.x), Math.abs(t.y - mira.y)) / size;
        expect(far).toBeLessThanOrEqual(14);
        expect(far).toBeGreaterThan(1);
      }
      expect(new Set(foes.map((t) => `${t.x},${t.y}`)).size).toBe(4);
      expect(JSON.stringify(await a.settle(sinceA))).not.toMatch(/goblin/i);
    });

    it('beginnt auf Wunsch gleich den Kampf mit der Gruppe', async () => {
      const { g, a, sceneId } = await setup();
      await hero(g, sceneId, a.state.me.playerId!);
      const started = await g.act(
        place(sceneId, { fight: true }),
        (m) => m.type === 'combat' && m.state.active,
      );
      const list = started.type === 'combat' ? started.state.combatants : [];
      expect(list).toHaveLength(5);
      expect(list.every((c) => c.initiative !== null)).toBe(true);
      expect(list.filter((c) => !c.hidden).map((c) => c.name)).toEqual(['Mira']);
    });

    it('nimmt die Gruppe von der Überlandkarte mit und zeigt allen die Szene', async () => {
      const { g, a, sceneId } = await setup();
      const mira = await hero(g, sceneId, a.state.me.playerId!);
      const made = await g.act(
        { type: 'scene.create', name: 'Hohlweg' },
        (m) => m.type === 'upsert' && m.kind === 'scene' && m.item.name === 'Hohlweg',
      );
      const target = made.type === 'upsert' ? made.item.id : '';
      const go = async () => {
        const since = g.messages.length;
        g.send(place(target, { bringFrom: sceneId }));
        return g.settle(since);
      };
      const frames = await go();
      const here = tokensOf(frames).filter((t) => t.sceneId === target);
      expect(here.filter((t) => t.ownerPlayerId === mira.ownerPlayerId)).toHaveLength(1);
      expect(here).toHaveLength(5);
      expect(
        frames.some(
          (m) => m.type === 'upsert' && m.kind === 'adventure' && m.item.activeSceneId === target,
        ),
      ).toBe(true);
      // Noch einmal: Wer schon da ist, kommt nicht doppelt.
      const again = tokensOf(await go()).filter((t) => t.ownerPlayerId === mira.ownerPlayerId);
      expect(again).toHaveLength(0);
    });

    it('ohne Karte: alle in einer Gruppe neben der der Figuren', async () => {
      const { g, a } = await setup();
      const isMapless = (m: ServerMessage) =>
        m.type === 'upsert' && m.kind === 'scene' && m.item.name === 'Taverne';
      const made = await g.act(
        {
          type: 'scene.create',
          name: 'Taverne',
          zones: [
            { name: 'Tresen', gap: 'near' },
            { name: 'Tür', gap: 'near' },
            { name: 'Hof', gap: 'far' },
          ],
        },
        isMapless,
      );
      const scene = made.type === 'upsert' && made.kind === 'scene' ? made.item : null!;
      expect(scene.zones!.length).toBeGreaterThan(1);
      const mira = await hero(g, scene.id, a.state.me.playerId!);
      const since = g.messages.length;
      g.send(place(scene.id));
      const foes = tokensOf(await g.settle(since)).filter((t) => t.hidden);
      expect(foes).toHaveLength(4);
      const spots = new Set(foes.map((t) => t.x));
      expect(spots.size).toBe(1);
      expect(scene.zones!.some((z) => spots.has(zoneSpot(z).x))).toBe(true);
      const now = tokensOf(g.messages).find((t) => t.id === mira.id)!;
      expect(spots.has(now.x)).toBe(false);
    });

    it('hakt das Ergebnis erst nach dem Setzen ab, zweimal geht nicht', async () => {
      const { g, a, sceneId } = await setup();
      const made = await g.act(
        { type: 'table.create', name: 'Weg', rows: ['3 Goblins'], once: true },
        (m) => m.type === 'upsert' && m.kind === 'rollTable',
      );
      const tableId = made.type === 'upsert' ? made.item.id : '';
      const rolled = await g.act(
        { type: 'table.roll', id: tableId, hidden: false },
        (m) => m.type === 'tableResult',
      );
      const resultId = rolled.type === 'tableResult' ? rolled.resultId : '';
      const result = { tableId, resultId };
      const used = () =>
        g.messages
          .flatMap((m) => (m.type === 'upsert' && m.kind === 'rollTable' ? [m.item.used] : []))
          .at(-1);
      expect(await g.act(place('weg', { result }), isError)).toMatchObject({ code: 'notFound' });
      expect(used()).toEqual([false]);
      const sinceA = a.messages.length;
      const done = await g.act(place(sceneId, { result }), (m) => m.type === 'encounterPlaced');
      expect(done).toMatchObject({ resultId, sceneId });
      expect(used()).toEqual([true]);
      expect(await g.act(place(sceneId, { result }), isError)).toMatchObject({
        code: 'tableResultGone',
      });
      expect(JSON.stringify(await a.settle(sinceA))).not.toMatch(/goblin/i);
    });

    it('zählt die Gruppe mit, bevor etwas gesetzt wird; Versteckte kommen nicht doppelt', async () => {
      const { g, a, sceneId } = await setup();
      const mira = await hero(g, sceneId, a.state.me.playerId!);
      const made = await g.act(
        { type: 'scene.create', name: 'Hohlweg' },
        (m) => m.type === 'upsert' && m.kind === 'scene' && m.item.name === 'Hohlweg',
      );
      const target = made.type === 'upsert' ? made.item.id : '';
      const entries = (n: number) =>
        Array.from({ length: n }, (_, i) => ({
          name: `Statist ${i}`,
          tokenId: null,
          characterId: null,
          hidden: false,
        }));
      for (const n of [50, 46])
        await g.act({ type: 'combat.add', entries: entries(n) }, (m) => m.type === 'combat');
      const since = g.messages.length;
      const msg = place(target, { bringFrom: sceneId, fight: true });
      expect(await g.act(msg, isError)).toMatchObject({ code: 'tooManyCombatants' });
      expect(tokensOf(await g.settle(since))).toEqual([]);

      // Schon versteckt vorbereitet: keine zweite Mira.
      const inTarget = (m: ServerMessage) =>
        m.type === 'upsert' && m.kind === 'token' && m.item.sceneId === target;
      const copy = await g.act(
        { type: 'token.paste', sceneId: target, copies: [{ id: mira.id, x: 100, y: 100 }] },
        inTarget,
      );
      const copyId = copy.type === 'upsert' ? copy.item.id : '';
      const veiled = await g.act({ type: 'token.update', id: copyId, hidden: true }, inTarget);
      const name = veiled.type === 'upsert' && veiled.kind === 'token' ? veiled.item.name : '';
      expect(name).toMatch(/^Mira/);
      const before = g.messages.length;
      g.send(place(target, { bringFrom: sceneId }));
      const placed = tokensOf(await g.settle(before)).filter(
        (t) => t.sceneId === target && t.id !== copyId,
      );
      expect(placed).toHaveLength(4);
      expect(placed.some((t) => t.name.startsWith('Mira'))).toBe(false);
    });

    it('nur für die Spielleitung; Unbekanntes setzt nichts halb', async () => {
      const { g, a, sceneId } = await setup();
      expect(await a.act(place(sceneId), isError)).toMatchObject({ code: 'forbidden' });
      const since = g.messages.length;
      const monsters = [
        { entryId: 'srd-m-goblin', count: 1, assetId: null },
        { entryId: 'srd-i-dagger', count: 1, assetId: null },
      ];
      expect(await g.act(place(sceneId, { monsters }), isError)).toMatchObject({
        code: 'notAMonster',
      });
      expect(await g.act(place('weg'), isError)).toMatchObject({ code: 'notFound' });
      expect(await g.act(place(sceneId, { bringFrom: 'weg' }), isError)).toMatchObject({
        code: 'notFound',
      });
      expect(tokensOf(await g.settle(since))).toEqual([]);
    });
  });
});
