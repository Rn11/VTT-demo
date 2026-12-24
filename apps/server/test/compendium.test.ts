import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { CompendiumData, ServerMessage } from '@vtt/shared';
import { Client, createAdventure, joinPlayer, setupGm, startServer, type Server } from './helpers';
import { NO_REFS } from '../src/refs';

let srv: Server;
const open: Client[] = [];

beforeEach(async () => {
  srv = await startServer();
});
afterEach(async () => {
  open.splice(0).forEach((c) => c.close());
  await srv.close();
});

const isEntry = (m: ServerMessage) => m.type === 'upsert' && m.kind === 'compendium';
const isToken = (m: ServerMessage) => m.type === 'upsert' && m.kind === 'token';
const isError = (m: ServerMessage) => m.type === 'error';

const base: CompendiumData = {
  kind: 'item',
  name: 'Zauberlaterne',
  nameEn: '',
  meta: 'Wundersamer Gegenstand',
  text: 'Leuchtet blau.',
  roll: '1d6',
  level: null,
  uses: 3,
  monster: null,
  system: 'dnd5e',
  creature: null,
  assetId: null,
};

const secretMonster: CompendiumData = {
  ...base,
  kind: 'monster',
  name: 'Geheimer Schattenwurm',
  roll: '',
  uses: null,
  monster: {
    type: 'Großes Ungeheuer',
    alignment: 'böse',
    ac: 14,
    hp: 40,
    hitDice: '5d10+10',
    speed: 9,
    speedNote: '',
    abilities: [16, 12, 14, 3, 10, 5],
    cr: '2',
    bonuses: { stealth: 5 },
    senses: '',
    languages: '',
    traits: [],
    actions: [{ name: 'Biss', text: 'Nahkampf', hit: 5, damage: '2d6+3' }],
    portrait: 'monster',
  },
};

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm, true);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  open.push(g, a);
  return { gm, adv, g, a };
}

describe('Kompendium', () => {
  it('eigene Monster bleiben bei der SL, Gegenstände sehen alle', async () => {
    const { g, a } = await setup();
    const since = a.messages.length;
    const item = await g.act({ type: 'compendium.create', entry: base }, isEntry);
    expect(item.type === 'upsert' && item.kind === 'compendium' && item.item.source).toBe('custom');
    await a.next(isEntry);

    await g.act({ type: 'compendium.create', entry: secretMonster }, isEntry);
    const seen = JSON.stringify(await a.settle(since));
    expect(seen).toContain('Zauberlaterne');
    expect(seen).not.toContain('Schattenwurm');

    // Spieler dürfen nichts anlegen.
    const denied = await a.act({ type: 'compendium.create', entry: base }, isError);
    expect(denied.type).toBe('error');
    // Monster ohne Werte gehen nicht.
    const bad = await g.act(
      { type: 'compendium.create', entry: { ...base, kind: 'monster' } },
      isError,
    );
    expect(bad.type === 'error' && bad.code).toBe('monsterMissing');
    // Kreaturwerte nur mit anderem System als D&D.
    const creature = { values: { hp: 5 }, attacks: [], portrait: 'beast' as const, size: 1 };
    const badSys = await g.act(
      { type: 'compendium.create', entry: { ...base, kind: 'monster', creature } },
      isError,
    );
    expect(badSys.type === 'error' && badSys.code).toBe('monsterMissing');
  });

  it('Gegenstand wird zum Monster: verschwindet bei Spielern', async () => {
    const { g, a } = await setup();
    const created = await g.act({ type: 'compendium.create', entry: base }, isEntry);
    const id = created.type === 'upsert' ? created.item.id : '';
    await a.next(isEntry);
    const gone = a.next((m) => m.type === 'remove' && m.kind === 'compendium');
    g.send({ type: 'compendium.update', id, entry: secretMonster });
    expect((await gone).type).toBe('remove');
  });

  it('setzt ein SRD-Monster mit Bogen und Porträt auf die Karte', async () => {
    const { gm, adv, g, a } = await setup();
    const sceneId = g.state.adventure.activeSceneId!;
    const portrait = await gm.post(`/api/adventures/${adv.id}/portraits/monster`);
    expect(portrait.status).toBe(200);
    const again = await gm.post(`/api/adventures/${adv.id}/portraits/monster`);
    expect(again.json.asset.id).toBe(portrait.json.asset.id);

    const since = a.messages.length;
    const tok = await g.act(
      {
        type: 'compendium.spawn',
        entryId: 'srd-m-goblin',
        sceneId,
        x: 140,
        y: 140,
        hidden: true,
        assetId: portrait.json.asset.id,
      },
      isToken,
    );
    const t = tok.type === 'upsert' && tok.kind === 'token' ? tok.item : null;
    expect(t).toMatchObject({
      name: 'Goblin',
      hp: 7,
      hpMax: 7,
      hidden: true,
      size: 1,
      darkvision: 12,
    });
    // Verdeckt gesetzt: Spieler erfahren nichts (weder Figur noch NSC-Bogen).
    expect(JSON.stringify(await a.settle(since))).not.toContain('Goblin');

    // Zweiter Goblin bekommt eine Nummer, Werte und Schnellwürfe stehen im Bogen.
    const second = g.next(
      (m) => m.type === 'upsert' && m.kind === 'character' && m.item.name === 'Goblin 2',
    );
    g.send({
      type: 'compendium.spawn',
      entryId: 'srd-m-goblin',
      sceneId,
      x: 210,
      y: 140,
      hidden: false,
      assetId: null,
    });
    const seenByPlayer = a.next(
      (m) => m.type === 'upsert' && m.kind === 'token' && m.item.name === 'Goblin 2',
    );
    const ch = await second;
    // Dunkelsicht des Monsters bleibt SL-Wissen.
    const pt = await seenByPlayer;
    expect(pt.type === 'upsert' && pt.kind === 'token' && pt.item.darkvision).toBe(0);
    const sheetC = ch.type === 'upsert' && ch.kind === 'character' ? ch.item : null;
    expect(sheetC?.values).toMatchObject({ ac: 15, hp: 7, dex: 14, stealth: 6, darkvision: 18 });
    expect(sheetC?.quickRolls).toContainEqual({
      label: 'Krummsäbel',
      expression: 'd20+4',
      cost: 'attack',
      range: { melee: 1.5 },
    });

    // Gegenstände lassen sich nicht setzen; Spieler dürfen gar nicht.
    const notMonster = await g.act({ ...spawn(sceneId), entryId: 'srd-i-dagger' }, isError);
    expect(notMonster.type === 'error' && notMonster.code).toBe('notAMonster');
    const denied = await a.act(spawn(sceneId), isError);
    expect(denied.type === 'error' && denied.code).toBe('forbidden');
    const players = await joinPlayer(srv.base, adv.inviteToken, 'Bo');
    expect((await players.post(`/api/adventures/${adv.id}/portraits/monster`)).status).not.toBe(
      200,
    );
  });

  it('setzt eine CoC-Kreatur mit englischem Bogen und Prozentwürfen', async () => {
    const { g, a } = await setup();
    const sceneId = g.state.adventure.activeSceneId!;
    const since = a.messages.length;
    const made = g.next((m) => m.type === 'upsert' && m.kind === 'character');
    const tok = await g.act(
      { ...spawn(sceneId), entryId: 'coc-m-ghoul', hidden: true, lang: 'en' },
      isToken,
    );
    const ch = await made;
    const c = ch.type === 'upsert' && ch.kind === 'character' ? ch.item : null;
    expect(c).toMatchObject({ name: 'Ghoul', templateId: 'coc7' });
    expect(c?.values).toMatchObject({ hp: 13, str: 80, occupation: 'Corpse eater' });
    expect(c?.quickRolls).toContainEqual({
      label: 'Claws (40 %)',
      expression: 'd100',
      percent: { value: 40, melee: true },
    });
    expect(tok.type === 'upsert' && tok.kind === 'token' && tok.item.hidden).toBe(true);
    expect(JSON.stringify(await a.settle(since))).not.toContain('Ghoul');
  });

  it('eigene Mörk-Borg-Kreatur und D&D-Zusatzwirkung aus dem Editor', async () => {
    const { g, a } = await setup();
    const sceneId = g.state.adventure.activeSceneId!;
    const since = a.messages.length;
    const mb: CompendiumData = {
      ...base,
      kind: 'monster',
      name: 'Geheimer Grabschänder',
      roll: '',
      uses: null,
      system: 'morkborg',
      creature: {
        values: { class: 'Untoter', hpMax: 9, hp: 9, strength: 1, traits: 'Moral 8' },
        attacks: [{ name: 'Rostige Klinge', text: 'Blutet.', skill: null, damage: '1d6' }],
        portrait: 'skeleton',
        size: 2,
      },
    };
    const made = await g.act({ type: 'compendium.create', entry: mb }, isEntry);
    const entry = made.type === 'upsert' && made.kind === 'compendium' ? made.item : null;
    expect(entry).toMatchObject({ system: 'morkborg', monster: null });
    const sheet = g.next((m) => m.type === 'upsert' && m.kind === 'character');
    const tok = await g.act({ ...spawn(sceneId), entryId: entry!.id, hidden: true }, isToken);
    const ch = await sheet;
    const c = ch.type === 'upsert' && ch.kind === 'character' ? ch.item : null;
    expect(c).toMatchObject({ templateId: 'morkborg' });
    expect(c?.values).toMatchObject({
      hpMax: 9,
      traits: 'Moral 8',
      gear: 'Rostige Klinge: Blutet.',
    });
    expect(c?.quickRolls).toEqual([{ label: 'Rostige Klinge ⚔', expression: '1d6' }]);
    expect(tok.type === 'upsert' && tok.kind === 'token' && tok.item.size).toBe(2);

    // D&D-Monster: Zusatzwirkung aus dem Editor statt aus dem Text.
    const onHit = { ability: 'con' as const, dc: 13, half: false, condition: 'poisoned' as const };
    const dnd = await g.act(
      {
        type: 'compendium.create',
        entry: {
          ...secretMonster,
          monster: {
            ...secretMonster.monster!,
            actions: [{ name: 'Giftstachel', text: '', hit: 4, damage: '1d6', onHit }],
          },
        },
      },
      isEntry,
    );
    const id = dnd.type === 'upsert' && dnd.kind === 'compendium' ? dnd.item.id : '';
    const sheet2 = g.next((m) => m.type === 'upsert' && m.kind === 'character');
    g.send({ ...spawn(sceneId), entryId: id, hidden: true });
    const c2 = await sheet2;
    expect(c2.type === 'upsert' && c2.kind === 'character' && c2.item.quickRolls[0]).toEqual({
      label: 'Giftstachel',
      expression: 'd20+4',
      cost: 'attack',
      onHit,
    });
    // Eigene Kreaturen bleiben bei der SL.
    expect(JSON.stringify(await a.settle(since))).not.toMatch(/Grabschänder|Giftstachel/);
  });

  it('wandert mit Export und Import', async () => {
    const { gm, adv, g } = await setup();
    await g.act({ type: 'compendium.create', entry: secretMonster }, isEntry);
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
    expect(g2.state.compendium.map((e) => e.name)).toEqual(['Geheimer Schattenwurm']);
  });
});

function spawn(sceneId: string) {
  return {
    type: 'compendium.spawn' as const,
    entryId: 'srd-m-goblin',
    sceneId,
    x: 0,
    y: 0,
    hidden: false,
    assetId: null,
  };
}

describe('Kompendium-Sichtbarkeit', () => {
  it('schickt Spielern nie Monsterwerte, auch nicht an Gegenständen', async () => {
    const { visibleEntity } = await import('../src/visibility');
    const entry = { ...secretMonster, kind: 'item' as const, id: 'x', source: 'custom' as const };
    const viewer = { role: 'player' as const, playerId: 'p', name: 'P' };
    const ctx = {
      sceneOf: () => null,
      edition: () => '2014' as const,
      fogOf: () => null,
      sight: () => null,
      token: () => null,
      riders: () => [],
      lore: { placeShown: () => false, daysShown: () => false },
      handout: () => null,
      sheet: () => null,
      refs: NO_REFS,
    };
    expect(visibleEntity(viewer, 'compendium', entry, ctx)?.monster).toBeNull();
    expect(visibleEntity(viewer, 'compendium', { ...entry, kind: 'monster' }, ctx)).toBeNull();
  });
});

describe('Kompendium: in Bogen legen', () => {
  const isChar = (name: string) => (m: ServerMessage) =>
    m.type === 'upsert' && m.kind === 'character' && m.item.name === name;
  const itemsOf = (m: ServerMessage) =>
    m.type === 'upsert' && m.kind === 'character' ? m.item.items : [];

  it('Spieler legt Gegenstand per Figur in eigenen Bogen, fremde Bögen und Monster nicht', async () => {
    const { g, a } = await setup();
    const own = await a.act(
      { type: 'character.create', name: 'Mira', templateId: 'dnd5e', ownerPlayerId: null },
      isChar('Mira'),
    );
    const miraId = own.type === 'upsert' ? own.item.id : '';
    const npc = await g.act(
      { type: 'character.create', name: 'Wirt', templateId: 'dnd5e', ownerPlayerId: null },
      isChar('Wirt'),
    );
    const npcId = npc.type === 'upsert' ? npc.item.id : '';
    const placed = await a.act({ type: 'character.place', id: miraId, x: 100, y: 100 }, isToken);
    const tokenId = placed.type === 'upsert' ? placed.item.id : '';

    // Zweimal Heiltrank über die Figur: eine Zeile mit Anzahl 2.
    const give = { type: 'compendium.give' as const, entryId: 'srd-i-potion-healing' };
    await a.act({ ...give, target: { kind: 'token', id: tokenId } }, isChar('Mira'));
    const twice = await a.act(
      { ...give, target: { kind: 'character', id: miraId } },
      isChar('Mira'),
    );
    expect(itemsOf(twice)).toHaveLength(1);
    expect(itemsOf(twice)[0]).toMatchObject({ kind: 'item', qty: 2 });

    // Zauber landet als Fähigkeit.
    const spell = await a.act(
      {
        type: 'compendium.give',
        entryId: 'srd-s-fireball',
        target: { kind: 'character', id: miraId },
      },
      isChar('Mira'),
    );
    expect(itemsOf(spell).at(-1)).toMatchObject({ kind: 'ability' });

    // Fremder Bogen (NSC) und Monster: abgelehnt, ohne Hinweis auf das Monster.
    const foreign = await a.act({ ...give, target: { kind: 'character', id: npcId } }, isError);
    expect(foreign.type === 'error' && foreign.code).toBe('notFound');
    const monster = await a.act(
      {
        type: 'compendium.give',
        entryId: 'srd-m-goblin',
        target: { kind: 'character', id: miraId },
      },
      isError,
    );
    expect(monster.type === 'error' && monster.code).toBe('notFound');

    // SL darf in jeden Bogen; Monster bekommt sie als klaren Fehler.
    const gmGive = await g.act(
      { ...give, target: { kind: 'character', id: npcId } },
      isChar('Wirt'),
    );
    expect(itemsOf(gmGive)).toHaveLength(1);
    const gmMonster = await g.act(
      {
        type: 'compendium.give',
        entryId: 'srd-m-goblin',
        target: { kind: 'character', id: npcId },
      },
      isError,
    );
    expect(gmMonster.type === 'error' && gmMonster.code).toBe('notAnItem');
  });

  it('Figur ohne Bogen meldet noSheet', async () => {
    const { g } = await setup();
    const sceneId = g.state.adventure.activeSceneId!;
    const tok = await g.act(
      {
        type: 'token.create',
        sceneId,
        name: 'Fass',
        x: 50,
        y: 50,
        assetId: null,
        color: '#888888',
        size: 1,
        hidden: false,
        ownerPlayerId: null,
      },
      isToken,
    );
    const id = tok.type === 'upsert' ? tok.item.id : '';
    const err = await g.act(
      { type: 'compendium.give', entryId: 'srd-i-dagger', target: { kind: 'token', id } },
      isError,
    );
    expect(err.type === 'error' && err.code).toBe('noSheet');
  });
});
