import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Character, Scene, ServerMessage, Token } from '@vtt/shared';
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
const sceneOf = (m: ServerMessage): Scene | null =>
  m.type === 'upsert' && m.kind === 'scene' ? (m.item as Scene) : null;
const removed = (id: string) => (m: ServerMessage) =>
  m.type === 'remove' && m.kind === 'token' && m.id === id;
const errOf = (m: ServerMessage): string | null => (m.type === 'error' ? (m.code ?? '') : null);

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm, true);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  open.push(g, a);
  const alexId = a.state.me.playerId!;
  const sceneId = g.state.adventure.activeSceneId!;
  const makeToken = async (name: string, ownerPlayerId: string | null, x: number) =>
    tokOf(
      await g.act(
        {
          type: 'token.create',
          sceneId,
          name,
          assetId: null,
          color: '#aa3333',
          x,
          y: 100,
          size: 1,
          hidden: false,
          ownerPlayerId,
        },
        (m) => tokOf(m)?.name === name,
      ),
    )!;
  const ada = charOf(
    await g.act(
      { type: 'character.create', name: 'Ada', templateId: 'dnd5e', ownerPlayerId: alexId },
      (m) => charOf(m)?.name === 'Ada',
    ),
  )!;
  const adaTok = await makeToken('Ada', alexId, 100);
  const orc = await makeToken('Ork', null, 600);
  return { g, a, ada, adaTok, orc, sceneId };
}

describe('Magische Dunkelheit', () => {
  it('verbirgt Figuren darin, hängt an Konzentration und endet mit ihr', async () => {
    const { g, a, ada, adaTok, orc, sceneId } = await setup();
    // Ada konzentriert sich auf „Dunkelheit“.
    await a.act(
      {
        type: 'dice.roll',
        expression: '1d4',
        label: 'Dunkelheit',
        as: ada.id,
        concentration: true,
      },
      (m) => charOf(m)?.id === ada.id && charOf(m)!.conditions.includes('concentrating'),
    );
    const gone = a.next(removed(orc.id));
    const gmScene = g.next((m) => (sceneOf(m)?.darkZones.length ?? 0) === 1);
    const pScene = sceneOf(
      await a.act(
        { type: 'darkzone.add', sceneId, x: 600, y: 100, r: 150, as: ada.id },
        (m) => (sceneOf(m)?.darkZones.length ?? 0) === 1,
      ),
    )!;
    await gone;
    // Spieler erfährt nicht, wessen Konzentration die Zone hält; die SL schon.
    expect(pScene.darkZones[0]!.concentration).toBeNull();
    expect(sceneOf(await gmScene)!.darkZones[0]!.concentration).toBe(ada.id);

    // Blindsicht reicht hinein: der Ork taucht wieder auf.
    const back = a.next((m) => tokOf(m)?.id === orc.id);
    await g.act(
      { type: 'token.update', id: adaTok.id, blindsight: 12 },
      (m) => tokOf(m)?.id === adaTok.id && tokOf(m)?.blindsight === 12,
    );
    await back;
    // Fliegt der Ork, spürt ihn Erschütterungssinn nicht.
    const hidden = a.next(removed(orc.id));
    await g.act(
      { type: 'token.update', id: adaTok.id, blindsight: 0, tremorsense: 12 },
      (m) => tokOf(m)?.id === adaTok.id && tokOf(m)?.tremorsense === 12,
    );
    await g.act(
      { type: 'token.update', id: orc.id, conditions: ['flying'] },
      (m) => tokOf(m)?.id === orc.id && tokOf(m)!.conditions.includes('flying'),
    );
    await hidden;

    // Neue Konzentration beendet „Dunkelheit“: Zone weg, Ork wieder sichtbar.
    const cleared = a.next((m) => sceneOf(m)?.darkZones.length === 0);
    const visible = a.next((m) => tokOf(m)?.id === orc.id);
    a.send({
      type: 'dice.roll',
      expression: '1d4',
      label: 'Segen',
      as: ada.id,
      concentration: true,
    });
    await cleared;
    await visible;
  });

  it('Spieler: nur laufende Szene, nur eigene Zonen entfernen, fremde Bögen nicht binden', async () => {
    const { g, a, sceneId } = await setup();
    const gmZone = sceneOf(
      await g.act(
        { type: 'darkzone.add', sceneId, x: 900, y: 900, r: 100 },
        (m) => (sceneOf(m)?.darkZones.length ?? 0) === 1,
      ),
    )!.darkZones[0]!;
    expect(gmZone.authorId).toBe('gm');
    const denied = await a.act(
      { type: 'darkzone.remove', sceneId, id: gmZone.id },
      (m) => m.type === 'error',
    );
    expect(errOf(denied)).toBe('forbidden');
    const npc = charOf(
      await g.act(
        { type: 'character.create', name: 'Hexe', templateId: 'dnd5e', ownerPlayerId: null },
        (m) => charOf(m)?.name === 'Hexe',
      ),
    )!;
    const bound = await a.act(
      { type: 'darkzone.add', sceneId, x: 100, y: 900, r: 100, as: npc.id },
      (m) => m.type === 'error',
    );
    expect(errOf(bound)).toBe('forbidden');
    // Eigene Zone darf der Spieler wieder entfernen.
    const own = sceneOf(
      await a.act(
        { type: 'darkzone.add', sceneId, x: 100, y: 900, r: 100 },
        (m) => (sceneOf(m)?.darkZones.length ?? 0) === 2,
      ),
    )!.darkZones.find((z) => z.authorId !== 'gm')!;
    await a.act(
      { type: 'darkzone.remove', sceneId, id: own.id },
      (m) => sceneOf(m)?.darkZones.length === 1,
    );
    // Höchstens drei eigene Zonen je Spieler und Szene.
    for (let i = 2; i <= 4; i++)
      await a.act(
        { type: 'darkzone.add', sceneId, x: 100 * i, y: 900, r: 50 },
        (m) => sceneOf(m)?.darkZones.length === i,
      );
    const full = await a.act(
      { type: 'darkzone.add', sceneId, x: 100, y: 1200, r: 50 },
      (m) => m.type === 'error',
    );
    expect(errOf(full)).toBe('tooManyDarkZones');
  });
});
