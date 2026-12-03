import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Character, Message, ServerMessage, Token } from '@vtt/shared';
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

/** SL + Spieler Alex mit Bogen „Ada“ (TP 20/20) und verknüpfter Figur. */
async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm, true);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  open.push(g, a);
  const alexId = a.state.me.playerId!;
  const scene = g.state.scenes.find((s) => s.id === g.state.adventure.activeSceneId)!;
  const ada = charOf(
    await g.act(
      { type: 'character.create', name: 'Ada', templateId: 'dnd5e', ownerPlayerId: alexId },
      (m) => charOf(m)?.name === 'Ada',
    ),
  )!;
  await g.act(
    { type: 'character.update', id: ada.id, values: { hp: 20, hpMax: 20, dex: 14 } },
    (m) => charOf(m)?.id === ada.id && charOf(m)!.values['hpMax'] === 20,
  );
  const tok = tokOf(
    await g.act(
      {
        type: 'token.create',
        sceneId: scene.id,
        name: 'Ada',
        assetId: null,
        color: '#aa3333',
        x: 61 * scene.gridSize,
        y: 61 * scene.gridSize,
        size: 1,
        hidden: false,
        ownerPlayerId: alexId,
      },
      (m) => tokOf(m)?.name === 'Ada',
    ),
  )!;
  await g.act(
    { type: 'token.update', id: tok.id, characterId: ada.id },
    (m) => tokOf(m)?.id === tok.id && tokOf(m)?.characterId === ada.id,
  );
  const exhaust = (level: number) =>
    g.act(
      { type: 'character.update', id: ada.id, values: { exhaustion: level } },
      (m) => charOf(m)?.id === ada.id && charOf(m)!.values['exhaustion'] === level,
    );
  const roll = async (rollKind: 'check' | 'save' | 'attack', label: string) =>
    msgOf(
      await a.act(
        { type: 'dice.roll', expression: 'd20+2', label, as: ada.id, rollKind },
        (m) => msgOf(m)?.text === label,
      ),
    )!.roll!.expression;
  return { g, a, ada, tok, exhaust, roll };
}

describe('Erschöpfung wirkt automatisch', () => {
  it('Stufe 1: Nachteil nur bei Attributswürfen vom Bogen', async () => {
    const { exhaust, roll } = await setup();
    expect(await roll('check', 'Akrobatik 0')).toBe('d20+2');
    await exhaust(1);
    expect(await roll('check', 'Akrobatik 1')).toBe('2d20kl1+2');
    expect(await roll('save', 'Rettung 1')).toBe('d20+2');
    expect(await roll('attack', 'Schwert 1')).toBe('d20+2');
  });

  it('Stufe 3: Nachteil auch bei Angriffen und Rettungswürfen', async () => {
    const { exhaust, roll } = await setup();
    await exhaust(3);
    expect(await roll('save', 'Rettung 3')).toBe('2d20kl1+2');
    expect(await roll('attack', 'Schwert 3')).toBe('2d20kl1+2');
  });

  it('Stufe 4: Figur zeigt halbes TP-Maximum, TP sinken, Bogen-Maximum bleibt', async () => {
    const { g, ada, tok, exhaust } = await setup();
    const since = g.messages.length;
    await exhaust(4);
    const msgs = await g.settle(since);
    const t = msgs
      .map(tokOf)
      .filter((x) => x?.id === tok.id)
      .pop()!;
    expect(t).toMatchObject({ hp: 10, hpMax: 10 });
    const c = msgs
      .map(charOf)
      .filter((x) => x?.id === ada.id)
      .pop()!;
    expect(c.values).toMatchObject({ hp: 10, hpMax: 20 });
    // Figur mit unverändertem (halbem) Maximum zurückgeschrieben: Bogen behält 20.
    const after = charOf(
      await g.act(
        { type: 'token.update', id: tok.id, hp: 7, hpMax: 10 },
        (m) => charOf(m)?.id === ada.id && charOf(m)!.values['hp'] === 7,
      ),
    )!;
    expect(after.values['hpMax']).toBe(20);
  });

  it('Stufe 6: Charakter stirbt', async () => {
    const { a, ada, exhaust } = await setup();
    const since = a.messages.length;
    await exhaust(6);
    const msgs = await a.settle(since);
    expect(msgs.map(charOf).some((c) => c?.id === ada.id && c.conditions.includes('dead'))).toBe(
      true,
    );
    expect(msgs.map(msgOf).some((m) => m?.i18n?.key === 'logExhaustionDeath')).toBe(true);
  });
});
