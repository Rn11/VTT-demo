import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type {
  AttackRange,
  Character,
  ClientMessage,
  Message,
  ServerMessage,
  Token,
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

const tokOf = (m: ServerMessage): Token | null =>
  m.type === 'upsert' && m.kind === 'token' ? (m.item as Token) : null;
const charOf = (m: ServerMessage): Character | null =>
  m.type === 'upsert' && m.kind === 'character' ? (m.item as Character) : null;
const msgOf = (m: ServerMessage): Message | null => (m.type === 'message' ? m.item : null);
const errOf = (m: ServerMessage): string | null => (m.type === 'error' ? (m.code ?? '') : null);

const BOW: AttackRange = { normal: 24, long: 96 };
const SWORD: AttackRange = { melee: 1.5 };
const DAGGER: AttackRange = { melee: 1.5, normal: 6, long: 18 };

/** SL + Spieler Alex; Ada (Alex) bei Feld (2|2), Ork (RK 10) direkt daneben bei (3|2). Raster 1,5 m. */
async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm, true);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  open.push(g, a);
  const alexId = a.state.me.playerId!;
  const scene = g.state.scenes.find((s) => s.id === g.state.adventure.activeSceneId)!;
  const cell = scene.gridSize;
  g.send({ type: 'fog.update', sceneId: scene.id, enabled: false });
  await g.settle(g.messages.length);
  // Weit weg von den Beispielfiguren der Szene.
  const center = (n: number) => (n + 60) * cell + cell / 2;
  const makeToken = async (name: string, cx: number, owner: string | null) =>
    tokOf(
      await g.act(
        {
          type: 'token.create',
          sceneId: scene.id,
          name,
          assetId: null,
          color: '#aa3333',
          x: center(cx),
          y: center(2),
          size: 1,
          hidden: false,
          ownerPlayerId: owner,
        },
        (m) => tokOf(m)?.name === name,
      ),
    )!;
  const makeSheet = async (name: string, owner: string | null, ac: number) => {
    const c = charOf(
      await g.act(
        { type: 'character.create', name, templateId: 'dnd5e', ownerPlayerId: owner },
        (m) => charOf(m)?.name === name,
      ),
    )!;
    await g.act(
      { type: 'character.update', id: c.id, values: { hp: 20, hpMax: 20, ac } },
      (m) => charOf(m)?.id === c.id && charOf(m)!.values['ac'] === ac,
    );
    return c;
  };
  const link = (tok: Token, c: Character) =>
    g.act(
      { type: 'token.update', id: tok.id, characterId: c.id },
      (m) => tokOf(m)?.id === tok.id && tokOf(m)?.characterId === c.id,
    );
  const ada = await makeSheet('Ada', alexId, 12);
  const adaTok = await makeToken('Ada', 2, alexId);
  await link(adaTok, ada);
  const orcSheet = await makeSheet('Ork', null, 10);
  const orc = await makeToken('Ork', 3, null);
  await link(orc, orcSheet);
  await a.settle(a.messages.length);
  const moveTo = (tok: Token, cx: number, cy = 2) =>
    g.act(
      { type: 'token.move', id: tok.id, x: center(cx), y: center(cy) },
      (m) => tokOf(m)?.id === tok.id && tokOf(m)!.x === center(cx),
    );
  return { g, a, ada, orc, orcSheet, cell, scene, moveTo, center };
}

const attack = (
  c: Client,
  as: string,
  targetId: string,
  extra: Partial<Extract<ClientMessage, { type: 'dice.roll' }>['attack']> = {},
) =>
  c.act(
    {
      type: 'dice.roll',
      expression: 'd20+5',
      as,
      attack: { targetIds: [targetId], damage: '1d6', ...extra },
    },
    (m) => m.type === 'error' || !!msgOf(m)?.attack,
  );

describe('Nah- und Fernkampf', () => {
  it('Nahkampf direkt daneben; Fernkampf mit Feind daneben = Nachteil', async () => {
    const { a, ada, orc } = await setup();
    const melee = msgOf(await attack(a, ada.id, orc.id, { range: SWORD }))!;
    expect(melee.attack!.kind).toBe('melee');
    expect(melee.attack!.advantage).toBeUndefined();
    const shot = msgOf(await attack(a, ada.id, orc.id, { range: BOW }))!;
    expect(shot.attack!.kind).toBe('ranged');
    expect(shot.roll!.expression).toContain('2d20kl1');
    expect(shot.attack!.advantage!.sources).toEqual([
      { reason: 'enemyClose', effect: 'disadvantage' },
    ]);
  });

  it('Dolch: daneben Nahkampf, auf Distanz Wurf, lange Reichweite Nachteil, darüber gesperrt', async () => {
    const { a, ada, orc, moveTo } = await setup();
    expect(msgOf(await attack(a, ada.id, orc.id, { range: DAGGER }))!.attack!.kind).toBe('melee');
    await moveTo(orc, 5); // 3 Felder = 4,5 m
    await a.settle(a.messages.length);
    const near = msgOf(await attack(a, ada.id, orc.id, { range: DAGGER }))!;
    expect(near.attack!.kind).toBe('ranged');
    expect(near.attack!.advantage).toBeUndefined();
    await moveTo(orc, 10); // 8 Felder = 12 m
    await a.settle(a.messages.length);
    const far = msgOf(await attack(a, ada.id, orc.id, { range: DAGGER }))!;
    expect(far.attack!.advantage!.sources).toEqual([
      { reason: 'longRange', effect: 'disadvantage' },
    ]);
    await moveTo(orc, 16); // 14 Felder = 21 m
    await a.settle(a.messages.length);
    expect(errOf(await attack(a, ada.id, orc.id, { range: DAGGER }))).toBe('outOfRange');
    expect(errOf(await attack(a, ada.id, orc.id, { range: SWORD }))).toBe('outOfReach');
    // Ohne Reichweite (eigener Wurf) keine Prüfung.
    expect(msgOf(await attack(a, ada.id, orc.id))!.attack!.kind).toBeUndefined();
  });

  it('liegendes Ziel: Nahkampf Vorteil, Fernkampf Nachteil', async () => {
    const { g, a, ada, orc, orcSheet, moveTo } = await setup();
    await g.act(
      { type: 'character.update', id: orcSheet.id, conditions: ['prone'] },
      (m) => tokOf(m)?.id === orc.id && tokOf(m)!.conditions.includes('prone'),
    );
    await a.settle(a.messages.length);
    const melee = msgOf(await attack(a, ada.id, orc.id, { range: SWORD }))!;
    expect(melee.attack!.advantage!.mode).toBe('advantage');
    await moveTo(orc, 6);
    await a.settle(a.messages.length);
    const shot = msgOf(await attack(a, ada.id, orc.id, { range: BOW }))!;
    expect(shot.attack!.advantage!.mode).toBe('disadvantage');
    expect(shot.attack!.advantage!.sources).toEqual([
      { condition: 'prone', side: 'target', effect: 'disadvantage' },
    ]);
  });

  it('bewusstloser Feind daneben stört den Fernkampf nicht', async () => {
    const { g, a, ada, orc, orcSheet } = await setup();
    await g.act(
      { type: 'character.update', id: orcSheet.id, conditions: ['unconscious'] },
      (m) => tokOf(m)?.id === orc.id && tokOf(m)!.conditions.includes('unconscious'),
    );
    await a.settle(a.messages.length);
    const shot = msgOf(await attack(a, ada.id, orc.id, { range: BOW }))!;
    expect(shot.attack!.advantage!.sources).toEqual([
      { condition: 'unconscious', side: 'target', effect: 'advantage' },
    ]);
  });
});

describe('Deckung', () => {
  it('aus Wänden: halb +2, voll gesperrt; manuell überschreibbar', async () => {
    const { g, a, ada, orc, scene, moveTo, center } = await setup();
    await moveTo(orc, 6);
    // Niedrige Mauer vor der unteren Hälfte des Orks (Spieler sieht ihn noch).
    const x = center(5);
    await g.act(
      { type: 'walls.update', sceneId: scene.id, add: [x, center(2), x, center(4)] },
      (m) => m.type === 'upsert' && m.kind === 'scene',
    );
    await a.settle(a.messages.length);
    const half = msgOf(await attack(g, ada.id, orc.id, { range: BOW }))!;
    expect(half.attack!.targets[0]).toMatchObject({ cover: 'half', ac: 12 });
    const manual = msgOf(await attack(g, ada.id, orc.id, { range: BOW, cover: 'threeQuarters' }))!;
    expect(manual.attack!.targets[0]).toMatchObject({ cover: 'threeQuarters', ac: 15 });
    const none = msgOf(await attack(g, ada.id, orc.id, { range: BOW, cover: 'none' }))!;
    expect(none.attack!.targets[0]!.cover).toBeUndefined();
    expect(none.attack!.targets[0]!.ac).toBe(10);
    // Spieler sehen die Deckung, aber keine RK.
    await a.settle(a.messages.length);
    const seen = msgOf(await attack(a, ada.id, orc.id, { range: BOW }))!;
    expect(seen.attack!.targets[0]).toMatchObject({ cover: 'half', ac: null });

    await g.act(
      { type: 'walls.update', sceneId: scene.id, add: [x, center(0), x, center(2)] },
      (m) => m.type === 'upsert' && m.kind === 'scene',
    );
    expect(errOf(await attack(g, ada.id, orc.id, { range: BOW }))).toBe('totalCover');
  });
});
