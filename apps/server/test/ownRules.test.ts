import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  buildCopy,
  type BuildOf,
  type Character,
  type CompendiumData,
  type CompendiumEntry,
} from '@vtt/shared';
import { type Client, startServer, type Server } from './helpers';
import { ability, heroFight, item, latest } from './heroFight';

/** Merkmale aus eigenem Material im Kampf, Umbenennen (#253) über den Server. */

let srv: Server;
const open: Client[] = [];

beforeEach(async () => {
  srv = await startServer();
});
afterEach(async () => {
  open.splice(0).forEach((c) => c.close());
  await srv.close();
});

type Key = 'barbarian' | 'rogue' | 'paladin' | 'fighter';
/** Kopie einer SRD-Klasse, einzelne Merkmale umbenannt. */
const copied = (name: string, key: Key, names: Record<string, string> = {}): CompendiumData => {
  const build = buildCopy('class', key, '2014', 'de') as BuildOf<'class'>;
  const features = build.features.map((f) => {
    const now = f.rule && names[f.rule];
    return now ? { ...f, name: now } : f;
  });
  return {
    ...{ kind: 'class', name, nameEn: '', meta: '', text: '', roll: '', level: null, uses: null },
    ...{ monster: null, system: 'dnd5e', creature: null, assetId: null },
    build: { ...build, features },
  };
};
const create = async (g: Client, entry: CompendiumData): Promise<CompendiumEntry> => {
  const m = await g.act(
    { type: 'compendium.create', entry },
    (x) => x.type === 'upsert' && x.kind === 'compendium' && x.item.name === entry.name,
  );
  await g.settle(0);
  return (m as { item: CompendiumEntry }).item;
};
const sheetOf = (c: Client, id: string): Character => latest(c).char(id);

describe('Eigene Klassen im Kampf', { timeout: 30_000 }, () => {
  it('umbenannter Kampfrausch verbraucht seine Nutzung', async () => {
    const f = await heroFight(srv, open, {
      values: { class: 'Berserkerin 5' },
      items: [ability('Blutwut', 3)],
    });
    expect(await f.use(f.a, 'rage')).toBe('featureMissing');
    await create(f.g, copied('Berserkerin', 'barbarian', { rage: 'Blutwut' }));
    expect(sheetOf(f.a, f.held.id).values['ownRules']).toContain('rage:5');
    expect(await f.use(f.a, 'rage')).toBeNull();
    const c = sheetOf(f.a, f.held.id);
    expect(c.items[0]).toMatchObject({ name: 'Blutwut', uses: 2, rule: 'rage' });
    expect(await f.use(f.a, 'reckless')).toBeNull();
  });

  it('Hinterhältiger Angriff und Niederstrecken stehen am Treffer', async () => {
    const f = await heroFight(srv, open, {
      values: { class: 'Schattenklinge 5 / Lichtklinge 2', slotMax1: 2 },
      items: [item({ name: 'Rapier', roll: '1d8+3', weapon: 'finesse' })],
    });
    await create(f.g, copied('Schattenklinge', 'rogue', { sneak: 'Meucheln' }));
    await create(f.g, copied('Lichtklinge', 'paladin'));
    const hit = await f.attack(f.g, f.held, f.orc, { label: 'Rapier', expression: '2d20kh1+15' });
    expect(hit.attack!.features).toMatchObject({ sneak: 3, smite: true });
  });

  it('die Marke setzt nur der Server; Klasse von Hand ändern zieht nach', async () => {
    const f = await heroFight(srv, open, { values: { class: 'Magier 5' }, items: [] });
    await create(f.g, copied('Berserkerin', 'barbarian'));
    for (const c of [f.a, f.g]) {
      const values = { ownRules: 'rage:20', notes: 'x' };
      await f.run(c, { type: 'character.update', id: f.held.id, values });
      expect(sheetOf(f.g, f.held.id).values['ownRules']).toBeUndefined();
    }
    await f.run(f.a, {
      ...{ type: 'character.update', id: f.held.id },
      values: { class: 'Berserkerin 3' },
    });
    expect(sheetOf(f.a, f.held.id).values['ownRules']).toContain('rage:3');
  });

  it('gelöschte Klasse nimmt die Regeln zurück', async () => {
    const f = await heroFight(srv, open, { values: { class: 'Berserkerin 5' }, items: [] });
    const cls = await create(f.g, copied('Berserkerin', 'barbarian'));
    expect(await f.run(f.g, { type: 'compendium.delete', id: cls.id })).toBeNull();
    expect(sheetOf(f.a, f.held.id).values['ownRules']).toBeUndefined();
    expect(await f.use(f.a, 'rage')).toBe('featureMissing');
  });
});

describe('Umbenennen', { timeout: 30_000 }, () => {
  it('zieht Bögen, Unterklassen und Zauber nach und steht im Verlauf', async () => {
    const f = await heroFight(srv, open, {
      values: { class: 'Berserkerin (Glut) 5' },
      items: [],
    });
    const entry = copied('Berserkerin', 'barbarian');
    const cls = await create(f.g, entry);
    const blank = { ...entry, build: undefined };
    const sub = await create(f.g, {
      ...{ ...blank, kind: 'subclass', name: 'Glut' },
      build: { type: 'subclass', cls: 'own:Berserkerin', features: [] },
    });
    const spell = await create(f.g, {
      ...{ ...blank, kind: 'spell', name: 'Glutpfeil', level: 1 },
      classes: ['wizard', 'own:Berserkerin'],
    });
    const err = await f.run(f.g, {
      ...{ type: 'compendium.update', id: cls.id },
      entry: { ...entry, name: 'Wutwandlerin' },
    });
    expect(err).toBeNull();
    const c = sheetOf(f.a, f.held.id);
    expect(c.values['class']).toBe('Wutwandlerin (Glut) 5');
    expect(c.values['ownRules']).toContain('rage:5');
    const inBook = (id: string) => {
      const m = [...f.g.messages]
        .reverse()
        .find((x) => x.type === 'upsert' && x.kind === 'compendium' && x.item.id === id);
      return (m as { item: CompendiumEntry }).item;
    };
    expect(inBook(sub.id).build).toMatchObject({ cls: 'own:Wutwandlerin' });
    expect(inBook(spell.id).classes).toEqual(['wizard', 'own:Wutwandlerin']);

    const log = await f.g.act(
      { type: 'sheet.log', characterId: f.held.id },
      (m) => m.type === 'sheetLog',
    );
    expect(JSON.stringify(log)).toContain('Wutwandlerin (Glut) 5');
  });
});
