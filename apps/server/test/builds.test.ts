import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  blankBuild,
  blankFeature,
  buildCopy,
  ownRef,
  type Build,
  type BuildOf,
  type Character,
  type ChargenChoice,
  type CompendiumData,
  type CompendiumEntry,
  type ServerMessage,
} from '@vtt/shared';
import { Client, createAdventure, joinPlayer, setupGm, startServer, type Server } from './helpers';

/** Eigene Klassen, Unterklassen, Völker und Hintergründe (#233) über den Server. */

let srv: Server;
const open: Client[] = [];

beforeEach(async () => {
  srv = await startServer();
});
afterEach(async () => {
  open.splice(0).forEach((c) => c.close());
  await srv.close();
});

const data = (name: string, build: Build): CompendiumData => ({
  ...{ kind: build.type, name, nameEn: '', meta: '', text: '', roll: '', level: null, uses: null },
  ...{ monster: null, system: 'dnd5e', creature: null, assetId: null, build },
});
const rune = { ...blankFeature(1), name: 'Runen', roll: '1d6', uses: 1, refresh: 'short' as const };
const warden = data('Runenwart', {
  ...(blankBuild('class') as BuildOf<'class'>),
  ...{ die: 10, skills: ['arcana', 'athletics'], subLevels: [2] },
  features: [rune, { ...rune, level: 2, uses: 2 }],
});
const ember = data('Glut', {
  ...{ type: 'subclass', cls: 'own:Runenwart' },
  features: [{ ...blankFeature(2), name: 'Glutrune', text: 'Brennt.', uses: 'prof' }],
});
const ash = data('Aschling', {
  ...(blankBuild('species') as BuildOf<'species'>),
  ...{ hpPerLevel: 1, skills: ['stealth'] },
});
const smith = data('Schmiedin', {
  ...(blankBuild('background') as BuildOf<'background'>),
  ...{ skills: ['history', 'persuasion'], freeSkills: 0 },
});

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const other = await createAdventure(gm);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  open.push(g, a);
  const create = async (entry: CompendiumData): Promise<CompendiumEntry> => {
    const m = await g.act(
      { type: 'compendium.create', entry },
      (x) => x.type === 'upsert' && x.kind === 'compendium' && x.item.name === entry.name,
    );
    return (m as Extract<ServerMessage, { type: 'upsert' }>).item as CompendiumEntry;
  };
  return { gm, adv, other, g, a, create };
}

const isError = (m: ServerMessage) => m.type === 'error';
const code = (m: ServerMessage) => (m.type === 'error' ? m.code : null);
const charOf = (m: ServerMessage) =>
  m.type === 'upsert' && m.kind === 'character' ? (m.item as Character) : null;

describe('Eigene Klassen, Völker und Hintergründe', () => {
  it('Spieler sehen sie, erstellen damit und steigen mit eigener Unterklasse auf', async () => {
    const { a, create } = await setup();
    const since = a.messages.length;
    const [cls, , species, background] = [
      await create(warden),
      await create(ember),
      await create(ash),
      await create(smith),
    ];
    const seen = JSON.stringify(await a.settle(since));
    for (const name of ['Runenwart', 'Glut', 'Aschling', 'Schmiedin']) expect(seen).toContain(name);

    const choice: ChargenChoice = {
      ...{ species: ownRef(species.id), cls: ownRef(cls.id), background: ownRef(background.id) },
      ...{ method: 'standard', scores: { str: 15, dex: 13, con: 14, int: 12, wis: 10, cha: 8 } },
      ...{ skills: ['arcana', 'athletics'], pack: 0, cantrips: [], spells: [] },
    };
    const built = charOf(
      await a.act(
        { type: 'character.build', name: 'Runa', ownerPlayerId: null, choice },
        (m) => charOf(m)?.name === 'Runa',
      ),
    )!;
    // W10 + KO 2 + 1 (Volk)
    expect(built.values).toMatchObject({ class: 'Runenwart 1', species: 'Aschling', hpMax: 13 });
    expect(built.items.find((i) => i.name === 'Runen')).toMatchObject({
      uses: 1,
      refresh: 'short',
    });

    const up = charOf(
      await a.act(
        {
          ...{ type: 'character.levelUp', id: built.id, cls: ownRef(cls.id), sub: 'Glut' },
          ...{ hp: 'fixed', hpFixed: 8 },
        },
        (m) => String(charOf(m)?.values['class']).includes('2'),
      ),
    )!;
    expect(up.values).toMatchObject({ class: 'Runenwart (Glut) 2', hpMax: 22 });
    expect(up.items.find((i) => i.name === 'Runen')).toMatchObject({ uses: 2, usesMax: 2 });
    expect(up.items.find((i) => i.name === 'Glutrune')).toMatchObject({ usesMax: 2 });
  });

  it('gelöschte Klasse und unpassende Einträge werden abgelehnt', async () => {
    const { g, a, create } = await setup();
    const cls = await create(warden);
    const bad = async (entry: CompendiumData) =>
      code(await g.act({ type: 'compendium.create', entry }, isError));
    expect(await bad({ ...warden, name: 'Magier' })).toBe('className');
    expect(await bad({ ...warden, name: 'Runen/Wart' })).toBe('className');
    expect(await bad({ ...warden, kind: 'species' })).toBe('buildMissing');
    expect(await bad({ ...ash, name: 'Zwerg' })).toBe('className');
    expect(await bad({ ...warden, name: 'runenWART' })).toBe('buildNameTaken');
    // Sich selbst darf ein Eintrag beim Speichern gleich heißen.
    const again = { ...warden, meta: 'Neu' };
    await g.act(
      { type: 'compendium.update', id: cls.id, entry: again },
      (m) => m.type === 'upsert' && m.kind === 'compendium' && m.item.meta === 'Neu',
    );

    const c = charOf(
      await a.act(
        { type: 'character.create', name: 'Leer', templateId: 'dnd5e', ownerPlayerId: null },
        (m) => charOf(m)?.name === 'Leer',
      ),
    )!;
    expect(
      code(
        await a.act(
          {
            ...{ type: 'compendium.give', entryId: cls.id },
            target: { kind: 'character', id: c.id },
          },
          isError,
        ),
      ),
    ).toBe('notAnItem');

    await g.act({ type: 'compendium.delete', id: cls.id }, (m) => m.type === 'remove');
    expect(
      code(
        await a.act(
          { type: 'character.levelUp', id: c.id, cls: ownRef(cls.id), hp: 'average' },
          isError,
        ),
      ),
    ).toBe('buildGone');
  });

  it('Spieler dürfen keine anlegen', async () => {
    const { a } = await setup();
    const m = await a.act({ type: 'compendium.create', entry: warden }, isError);
    expect(m.type).toBe('error');
  });

  it('wandern mit dem eigenen Material in ein anderes Abenteuer', async () => {
    const { gm, other, create } = await setup();
    const entry = data('Meisterdiebin', buildCopy('class', 'rogue', '2024', 'de')!);
    const [cls, sub] = [await create(entry), await create(ember)];
    const r = await gm.post(`/api/adventures/${other.id}/library-compendium`, {
      ids: [cls.id, sub.id],
    });
    expect(r.json).toMatchObject({ added: 2 });
    const there = await Client.connect(srv.base, other.id, gm);
    open.push(there);
    expect(there.state.compendium.map((e) => [e.name, e.build])).toEqual([
      ['Meisterdiebin', entry.build],
      ['Glut', ember.build],
    ]);
  });
});
