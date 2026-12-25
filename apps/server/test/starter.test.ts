import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  BUILTIN_ENTRIES,
  crossesWall,
  inRegion,
  missingTables,
  movementWalls,
  RULE_TITLES,
  refKey,
  splitRefs,
  type ServerMessage,
  type Snapshot,
  type Token,
} from '@vtt/shared';
import { isSolid, tileAt } from '@vtt/shared/mapgen';
import { starterData, type StarterKey } from '../src/starter';
import { Client, joinPlayer, setupGm, startServer, type Agent, type Server } from './helpers';

const LANGS = ['de', 'en'] as const;
const CELL = 70;

const STARTERS = [
  ...(['mill', 'bell'] as const).flatMap((key) =>
    LANGS.map((lang) => [key, lang, '2014'] as const),
  ),
  ...LANGS.map((lang) => ['mill', lang, '2024'] as const),
];

describe.each(STARTERS)('Inhalt des Einstiegsabenteuers %s (%s, %s)', (key, lang, edition) => {
  const { data, maps, pictures } = starterData(key, lang, edition);
  const cellOf = (p: { x: number; y: number }) =>
    [Math.floor(p.x / CELL), Math.floor(p.y / CELL)] as const;
  const onFloor = (scene: string, p: { x: number; y: number }) => {
    const k = tileAt(maps[scene]!, ...cellOf(p));
    return k !== null && !isSolid(k);
  };

  it('jeder Verweis hat ein Ziel', () => {
    const targets = new Set(
      [
        ...data.scenes.flatMap((s) => [s.name, ...(s.pins ?? []).map((p) => p.title)]),
        ...data.handouts.map((h) => h.title),
        ...data.notes.map((n) => n.title),
        ...data.rollTables.map((r) => r.name),
        ...(data.adventure.quests ?? []).map((q) => q.title),
        ...data.characters.map((c) => c.name),
        ...data.compendium.map((e) => e.name),
        ...BUILTIN_ENTRIES.flatMap((e) => [e.name, e.nameEn]),
        ...RULE_TITLES,
      ].map(refKey),
    );
    const texts = [
      ...data.handouts.map((h) => h.body),
      ...data.notes.map((n) => n.body),
      ...data.scenes.flatMap((s) => (s.pins ?? []).map((p) => p.text)),
    ];
    const links = texts
      .flatMap(splitRefs)
      .flatMap((r) => (typeof r !== 'string' && r.kind === 'link' ? [r.name] : []));
    expect(links.length).toBeGreaterThan(8);
    expect(links.filter((n) => !targets.has(refKey(n)))).toEqual([]);
    expect(
      missingTables(
        data.rollTables.flatMap((r) => r.rows),
        data.rollTables,
      ),
    ).toEqual([]);
  });

  it('Figuren, Notizen, Beute und Gegner stehen auf begehbarem Boden', () => {
    const spots = [
      ...data.tokens.map((t) => ({ scene: t.sceneId, what: t.name, x: t.x, y: t.y })),
      ...data.scenes.flatMap((s) =>
        [...(s.pins ?? []), ...(s.loot ?? [])].map((p) => ({ ...p, scene: s.id, what: p.title })),
      ),
      ...data.encounters.flatMap((e) =>
        e.groups.map((g) => ({ scene: e.sceneId, what: e.name, x: g.x, y: g.y })),
      ),
    ];
    expect(spots.filter((p) => !onFloor(p.scene, p))).toEqual([]);
  });

  it('jeder Schritt im Ablaufplan und jeder Übergang hat sein Ziel', () => {
    const ids = {
      scene: data.scenes.map((s) => s.id),
      encounter: data.encounters.map((e) => e.id),
      handout: data.handouts.map((h) => h.id),
      table: data.rollTables.map((r) => r.id),
      note: data.notes.map((n) => n.id),
      lore: data.lore.map((e) => e.id),
    };
    const steps = data.adventure.plan ?? [];
    expect(steps.filter((s) => s.target && !ids[s.target.kind].includes(s.target.id))).toEqual([]);
    const regions = data.scenes.flatMap((s) => s.regions ?? []);
    const ways = regions.filter((r) => r.effect === 'teleport');
    expect(ways).toHaveLength(4);
    expect(ways.filter((r) => !regions.some((o) => o.id === r.targetId))).toEqual([]);
  });

  it('jedes verwendete Bild wird gemalt', () => {
    const drawn = new Set(pictures.map((p) => p.key));
    const used = [
      ...data.scenes.map((s) => s.mapAssetId),
      ...data.tokens.map((t) => t.assetId),
      ...data.characters.map((c) => c.portrait),
      ...data.handouts.map((h) => h.assetId),
      ...data.compendium.map((e) => e.assetId),
      ...data.encounters.flatMap((e) => e.groups.map((g) => g.assetId)),
    ];
    expect(used.filter((id) => id && !drawn.has(id))).toEqual([]);
  });
});

it('Mühlrad 2024: Helden, Gegner und Waren im neuen Regelstand', () => {
  const { data } = starterData('mill', 'de', '2024');
  expect(data.adventure.edition).toBe('2024');
  expect(data.characters.every((c) => c.values['rulesEdition'] === '2024')).toBe(true);
  const cleric = data.characters.find((c) => c.id === 'hero-cleric')!;
  expect(cleric.values).toMatchObject({ thaumaturgeBonus: 3 });
  const groups = data.encounters.flatMap((e) => e.groups.map((g) => g.entryId));
  expect(groups.every((id) => id.startsWith('srd24-m-'))).toBe(true);
});

describe.each(
  LANGS.flatMap((lang) => (['2014', '2024'] as const).map((edition) => [lang, edition] as const)),
)('Helden des Mühlrads (%s, %s)', (lang, edition) => {
  const { data } = starterData('mill', lang, edition);

  it('vier spielbare Helden: Rüstung angelegt, Zauber vorbereitet', () => {
    expect(data.characters).toHaveLength(4);
    for (const c of data.characters) {
      expect(c.values).toMatchObject({ acAuto: true });
      expect(Number(c.values['hp'])).toBeGreaterThan(5);
      expect(c.portrait).toBeDefined();
    }
    const prepared = (id: string) =>
      data.characters.find((c) => c.id === id)!.items.filter((i) => i.prepared).length;
    expect(prepared('hero-cleric')).toBe(4);
    expect(prepared('hero-wizard')).toBe(4);
  });
});

it.each<StarterKey>(['mill', 'bell'])('%s: beide Sprachen haben denselben Aufbau', (key) => {
  const [de, en] = LANGS.map((lang) => {
    const { data } = starterData(key, lang);
    return {
      ids: [data.scenes, data.handouts, data.notes, data.rollTables, data.characters].map((list) =>
        list.map((x) => x.id),
      ),
      rows: data.rollTables.map((r) => r.rows.length),
      items: data.characters.map((c) => c.items.length),
    };
  });
  expect(en).toEqual(de);
});

describe('Einstiegsabenteuer am Tisch', () => {
  let srv: Server;
  let gm: Agent;
  const open: Client[] = [];
  /** Einmal angelegt; jeder Test spielt an einer Kopie (die Bilder zu malen dauert). */
  let original: string;
  beforeAll(async () => {
    srv = await startServer();
    gm = await setupGm(srv.base);
    const res = await gm.post('/api/adventures/starter', { lang: 'de' });
    expect(res.status).toBe(200);
    original = res.json.adventure.id;
  }, 60_000);
  afterEach(() => open.splice(0).forEach((c) => c.close()));
  afterAll(() => srv.close());

  const connect = async (advId: string, agent: Agent) => {
    const c = await Client.connect(srv.base, advId, agent);
    open.push(c);
    return c;
  };
  async function table() {
    const res = await gm.post(`/api/adventures/${original}/copy`, { name: 'Das stille Mühlrad' });
    const adv = res.json.adventure as { id: string; inviteToken: string; name: string };
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    return { adv, g: await connect(adv.id, gm), a: await connect(adv.id, alex) };
  }
  const tokenUpsert = (id: string) => (m: ServerMessage) =>
    m.type === 'upsert' && m.kind === 'token' && m.item.id === id;
  const named = <T extends { name: string }>(list: readonly T[], name: string): T =>
    list.find((x) => x.name === name)!;
  const assign = async (g: Client, name: string) => {
    const hero = named(g.state.characters, name);
    const token = g.state.tokens.find((t) => t.characterId === hero.id)!;
    const ownerPlayerId = g.state.players[0]!.id;
    const got = await g.act(
      { type: 'character.update', id: hero.id, ownerPlayerId },
      tokenUpsert(token.id),
    );
    return { hero, ownerPlayerId, token: (got as { item: Token }).item };
  };

  it('nur für die Spielleitung, Sprache wird geprüft', async () => {
    const { raw } = await gm.post('/api/adventures/starter', { lang: 'fr' });
    expect(raw.status).toBe(400);
    const stranger = await fetch(`${srv.base}/api/adventures/starter`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ lang: 'de' }),
    });
    expect(stranger.status).toBe(401);
  });

  it('SL bekommt alles, Spieler erfahren nichts Verborgenes', async () => {
    const { adv, g, a } = await table();
    expect(adv.name).toBe('Das stille Mühlrad');
    const s: Snapshot = g.state;
    expect(s.scenes).toHaveLength(3);
    expect(s.encounters).toHaveLength(3);
    expect(s.plan).toHaveLength(14);
    expect(s.assets.length).toBeGreaterThanOrEqual(14);
    const pictured = [...s.scenes.map((x) => x.mapAssetId), ...s.tokens.map((x) => x.assetId)];
    expect(pictured.every((id) => s.assets.some((x) => x.id === id))).toBe(true);
    const secret =
      /Bachmutter|Silberschale|Skelett|Speerfalle|Gerüchte|Schuldschein|dreckige|Opferkasten/;
    expect(JSON.stringify(a.state)).not.toMatch(secret);
  });

  it('Bogen zuweisen gibt auch die Figur weiter, Rückgängig nimmt sie nicht wieder weg', async () => {
    const { g, a } = await table();
    const before = named(g.state.tokens, 'Hadrik Grauwacke');
    await g.act(
      { type: 'token.move', id: before.id, x: before.x + CELL, y: before.y },
      tokenUpsert(before.id),
    );
    const { token, ownerPlayerId, hero } = await assign(g, 'Hadrik Grauwacke');
    expect(token.ownerPlayerId).toBe(ownerPlayerId);
    const undone = await g.act({ type: 'history.undo' }, tokenUpsert(token.id));
    expect((undone as { item: Token }).item).toMatchObject({ x: before.x, ownerPlayerId });
    const moved = await a.act(
      { type: 'token.move', id: token.id, x: before.x, y: before.y - CELL },
      (m) => tokenUpsert(token.id)(m) && (m as { item: Token }).item.y === before.y - CELL,
    );
    expect((moved as { item: Token }).item).toMatchObject({ x: before.x, ownerPlayerId });
    const back = await g.act(
      { type: 'character.update', id: hero.id, ownerPlayerId: null },
      tokenUpsert(token.id),
    );
    expect((back as { item: Token }).item.ownerPlayerId).toBeNull();
  });

  it('gelöschte Figur kommt mit dem neuen Besitzer zurück', async () => {
    const { g } = await table();
    const hero = named(g.state.characters, 'Hadrik Grauwacke');
    const token = g.state.tokens.find((t) => t.characterId === hero.id)!;
    const ownerPlayerId = g.state.players[0]!.id;
    await g.act(
      { type: 'token.delete', id: token.id },
      (m) => m.type === 'remove' && m.id === token.id,
    );
    await g.act(
      { type: 'character.update', id: hero.id, ownerPlayerId },
      (m) => m.type === 'upsert' && m.kind === 'character' && m.item.id === hero.id,
    );
    const undone = await g.act({ type: 'history.undo' }, tokenUpsert(token.id));
    expect((undone as { item: Token }).item.ownerPlayerId).toBe(ownerPlayerId);
  });

  it('bewusst anders vergebene Figur bleibt bei ihrem Spieler', async () => {
    const { adv, g } = await table();
    const kim = await joinPlayer(srv.base, adv.inviteToken, 'Kim');
    await connect(adv.id, kim);
    const g2 = await connect(adv.id, gm);
    const kimId = named(g2.state.players, 'Kim').id;
    const t = named(g2.state.tokens, 'Ilvaine');
    await g2.act({ type: 'token.update', id: t.id, ownerPlayerId: kimId }, tokenUpsert(t.id));
    const since = g.messages.length;
    const alexId = named(g2.state.players, 'Alex').id;
    g2.send({ type: 'character.update', id: t.characterId!, ownerPlayerId: alexId });
    const later = await g.settle(since);
    expect(later.filter(tokenUpsert(t.id)).map((m) => (m as { item: Token }).item)).toEqual(
      later.filter(tokenUpsert(t.id)).map(() => expect.objectContaining({ ownerPlayerId: kimId })),
    );
  });

  it('die Gruppe geht gemeinsam zur Mühle, der Plan startet den Kampf', async () => {
    const { adv, g, a } = await table();
    const { token } = await assign(g, 'Pip Haferkorn');
    await assign(g, 'Selma Ahrens');
    const inn = named(g.state.scenes, 'Gasthaus Zur Erle');
    const mill = named(g.state.scenes, 'Die Mühle am Bach');
    const out = inn.regions[0]!;
    const target = { x: 8.5 * CELL, y: 17.5 * CELL };
    expect(inRegion(out, target.x, target.y)).toBe(true);
    // Der Weg führt durch die Haustür (Feld 8,16): Die SL öffnet sie zuerst.
    const door = inn.doors.find((d) => d.y1 === 16.5 * CELL && d.x1 === 8 * CELL)!;
    await g.act(
      { type: 'door.toggle', sceneId: inn.id, id: door.id, open: true },
      (m) => m.type === 'upsert' && m.kind === 'scene',
    );
    const waypoint = { x: 8.5 * CELL, y: 15.5 * CELL };
    const free = movementWalls(inn.walls, []);
    expect(crossesWall(token.x, token.y, waypoint.x, waypoint.y, free)).toBe(false);
    a.send({ type: 'token.move', id: token.id, ...waypoint });
    a.send({ type: 'token.move', id: token.id, ...target });
    await a.next(
      (m) => m.type === 'snapshot' && m.state.scenes.some((s) => s.id === mill.id),
      4000,
    );
    const g2 = await connect(adv.id, gm);
    const there = g2.state.tokens.filter((t) => t.sceneId === mill.id).map((t) => t.name);
    expect(there.toSorted()).toEqual(['Pip Haferkorn', 'Selma Ahrens']);

    const step = (kind: string, i = 0) =>
      g2.state.plan!.filter((s) => s.target?.kind === kind)[i]!.id;
    await g2.act(
      { type: 'plan.run', id: step('scene', 1) },
      (m) => m.type === 'upsert' && m.kind === 'adventure' && m.item.activeSceneId === mill.id,
    );
    g2.send({ type: 'plan.run', id: step('encounter') });
    await g2.next((m) => m.type === 'combat' && m.state.active);
    const g3 = await connect(adv.id, gm);
    const thugs = g3.state.tokens.filter((t) => t.name.startsWith('Bandit'));
    expect(thugs).toHaveLength(3);
    expect(thugs.every((t) => t.assetId)).toBe(true);
  });
});
