import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  builtinEntry,
  type Character,
  type CompendiumData,
  type CompendiumEntry,
  type RefreshPreview,
  type RefreshSheet,
  type Token,
} from '@vtt/shared';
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

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm, true);
  const g = await Client.connect(srv.base, adv.id, gm);
  open.push(g);
  const sceneId = g.state.adventure.activeSceneId!;
  const spawn = async (entryId: string): Promise<string> => {
    const known = new Set(g.messages);
    const m = await g.act(
      { type: 'compendium.spawn', entryId, sceneId, x: 300, y: 300, hidden: false, assetId: null },
      (x) =>
        !known.has(x) &&
        x.type === 'upsert' &&
        x.kind === 'token' &&
        !!(x.item as Token).characterId,
    );
    return (m as { item: Token }).item.characterId!;
  };
  const url = `/api/adventures/${adv.id}/refresh`;
  const load = async (query = ''): Promise<RefreshPreview> => (await gm.get(url + query)).json;
  const preview = async (query = ''): Promise<RefreshSheet[]> => (await load(query)).sheets;
  const apply = async (ids: string[]) => {
    const r = await gm.post(url, { ids });
    await g.settle(0);
    return r.json.count as number;
  };
  const sheet = (id: string): Character =>
    g.messages
      .flatMap((m) =>
        m.type === 'upsert' && m.kind === 'character' && m.item.id === id ? [m.item] : [],
      )
      .at(-1)!;
  /** Bogen wie von einer älteren Version: ohne Vermerk, Folgen und Zauberzeilen. */
  const age = (id: string) => {
    const bare = sheet(id).quickRolls.map(({ label, expression }) => ({ label, expression }));
    srv.db
      .prepare("UPDATE characters SET origin = NULL, items = '[]', quick_rolls = ? WHERE id = ?")
      .run(JSON.stringify(bare), id);
  };
  return { gm, adv, g, sceneId, spawn, load, preview, apply, sheet, age, url };
}

const data = ({ id: _i, source: _s, edition: _e, ...e }: CompendiumEntry): CompendiumData =>
  ({ ...e, aliases: undefined }) as CompendiumData;

describe('Gesetzte Monster auffrischen', { timeout: 30_000 }, () => {
  it('frisch Gesetztes braucht nichts', async () => {
    const x = await setup();
    await x.spawn('srd-m-mage');
    await x.spawn('srd24-m-wolf');
    expect(await x.preview()).toEqual([]);
  });

  it('alte Bögen bekommen Folgen, Rettungen und Zauber; TP und Handarbeit bleiben', async () => {
    const x = await setup();
    const frog = await x.spawn('srd-m-giant-frog');
    const mage = await x.spawn('srd-m-mage');
    await x.g.act(
      { type: 'character.update', id: frog, values: { hp: 2, ac: 19 }, name: 'Quaki' },
      (m) => m.type === 'upsert' && m.kind === 'character',
    );
    x.age(mage);
    x.age(frog);
    // Umbenannt und ohne Vermerk: kein Eintrag erkennbar.
    expect((await x.preview()).map((s) => s.name)).toEqual(['Magier']);
    srv.db.prepare("UPDATE characters SET name = 'Riesenfrosch 2' WHERE id = ?").run(frog);
    const [m, f] = await x.preview(`?scene=${x.sceneId}`);
    expect(m!.changes.some((c) => c.part === 'item' && c.name === 'Feuerball')).toBe(true);
    expect(f!.changes).toContainEqual(
      expect.objectContaining({
        part: 'roll',
        name: 'Biss',
        fields: expect.arrayContaining(['hitEffect']),
      }),
    );
    expect(f!.kept.map((k) => k.name)).toEqual(['ac']);
    // Die Vorschau ändert nichts.
    expect(await x.preview()).toHaveLength(2);

    expect(await x.apply([frog])).toBe(1);
    const after = x.sheet(frog);
    expect(after.values).toMatchObject({ hp: 2, ac: 19 });
    expect(after.quickRolls.find((q) => q.label === 'Biss')?.hitEffect?.escapeDc).toBe(11);
    expect((await x.preview()).map((s) => s.id)).toEqual([mage]);
    expect(await x.apply([mage, frog])).toBe(1);
    expect(x.sheet(mage).items.some((i) => i.name === 'Feuerball' && i.save)).toBe(true);
    expect(await x.preview()).toEqual([]);
  });

  it('bearbeitete eigene Einträge ziehen nach, auch bei Bögen ohne Vermerk', async () => {
    const x = await setup();
    const wolf = builtinEntry('srd-m-wolf')!;
    const entry = { ...data(wolf), name: 'Mondwolf', nameEn: '' };
    const made = await x.g.act(
      { type: 'compendium.create', entry },
      (m) => m.type === 'upsert' && m.kind === 'compendium',
    );
    const entryId = (made as { item: CompendiumEntry }).item.id;
    const ids = [await x.spawn(entryId), await x.spawn(entryId)];
    x.age(ids[1]!);
    const monster = { ...wolf.monster!, ac: 16, hp: 30 };
    await x.g.act(
      { type: 'compendium.update', id: entryId, entry: { ...entry, monster } },
      (m) => m.type === 'upsert' && m.kind === 'compendium',
    );
    expect(await x.apply(ids)).toBe(2);
    for (const id of ids) expect(x.sheet(id).values).toMatchObject({ ac: 16, hp: 30, hpMax: 30 });
  });

  it('Herkunft übersteht das Kopieren des Abenteuers mit neuer Eintrags-ID', async () => {
    const x = await setup();
    const wolf = builtinEntry('srd-m-wolf')!;
    const made = await x.g.act(
      { type: 'compendium.create', entry: { ...data(wolf), name: 'Mondwolf', nameEn: '' } },
      (m) => m.type === 'upsert' && m.kind === 'compendium',
    );
    await x.spawn((made as { item: CompendiumEntry }).item.id);
    const r = await x.gm.post(`/api/adventures/${x.adv.id}/copy`, { name: 'Kopie' });
    expect(r.status).toBeLessThan(300);
    const rows = srv.db
      .prepare(
        `SELECT c.origin, k.id FROM characters c JOIN compendium k ON k.adventure_id = c.adventure_id
         WHERE c.adventure_id <> ? AND c.origin IS NOT NULL`,
      )
      .all(x.adv.id) as { origin: string; id: string }[];
    expect(rows).toHaveLength(1);
    expect(JSON.parse(rows[0]!.origin)).toMatchObject({
      entryId: rows[0]!.id,
      base: { values: { ac: wolf.monster!.ac } },
    });
  });

  it('nennt umbenannte ältere Monster, zu denen sich kein Eintrag findet, sonst niemanden', async () => {
    const x = await setup();
    const id = await x.spawn('srd-m-mage');
    x.age(id);
    await x.g.act(
      { type: 'character.update', id, name: 'Meister Orvald' },
      (m) => m.type === 'upsert' && m.kind === 'character',
    );
    await x.g.act(
      { type: 'character.create', name: 'Wirtin', templateId: 'dnd5e', ownerPlayerId: null },
      (m) => m.type === 'upsert' && m.kind === 'character' && m.item.name === 'Wirtin',
    );
    expect(await x.load()).toEqual({ sheets: [], unknown: ['Meister Orvald'] });
    expect((await x.load(`?character=${id}`)).unknown).toEqual(['Meister Orvald']);
  });

  it('Spieler: kein Zugriff, eigene Bögen bleiben, Herkunft verlässt den Server nicht', async () => {
    const x = await setup();
    const id = await x.spawn('srd-m-giant-frog');
    expect(JSON.stringify(x.sheet(id))).not.toContain('origin');
    const alex: Agent = await joinPlayer(srv.base, x.adv.inviteToken, 'Alex');
    expect((await alex.get(x.url)).status).toBeGreaterThanOrEqual(400);
    expect((await alex.post(x.url, { ids: [id] })).status).toBeGreaterThanOrEqual(400);
    x.age(id);
    const player = (srv.db.prepare('SELECT id FROM players').get() as { id: string }).id;
    srv.db.prepare('UPDATE characters SET owner_player_id = ? WHERE id = ?').run(player, id);
    expect(await x.preview()).toEqual([]);
    expect(await x.apply([id])).toBe(0);
  });
});
