import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ServerMessage } from '@vtt/shared';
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

const isChar = (m: ServerMessage) => m.type === 'upsert' && m.kind === 'character';

describe('Schnellwürfe', () => {
  it('speichert gültige Würfe am eigenen Charakter und lehnt ungültige ab', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const g = await Client.connect(srv.base, adv.id, gm);
    const a = await Client.connect(srv.base, adv.id, alex);
    open.push(g, a);

    const created = await a.act(
      { type: 'character.create', name: 'Grimm', templateId: 'free', ownerPlayerId: null },
      isChar,
    );
    const id = created.type === 'upsert' ? created.item.id : '';
    const saved = await a.act(
      { type: 'character.update', id, quickRolls: [{ label: 'Axt', expression: 'd20+4' }] },
      isChar,
    );
    expect(saved.type === 'upsert' && saved.kind === 'character' && saved.item.quickRolls).toEqual([
      { label: 'Axt', expression: 'd20+4' },
    ]);
    const bad = await a.act(
      { type: 'character.update', id, quickRolls: [{ label: 'Kaputt', expression: 'd20+x' }] },
      (m) => m.type === 'error',
    );
    expect(bad.type).toBe('error');
    // Fehler kommt mit Code, damit der Client ihn übersetzen kann.
    expect(bad.type === 'error' && bad.code).toBe('quickRollInvalid');
    expect(bad.type === 'error' && bad.params).toMatchObject({
      label: 'Kaputt',
      reason: 'diceBadChars',
    });

    // NSC-Schnellwürfe der Spielleitung bleiben geheim.
    const before = a.messages.length;
    const npc = await g.act(
      { type: 'character.create', name: 'Drache', templateId: 'free', ownerPlayerId: null },
      isChar,
    );
    const npcId = npc.type === 'upsert' ? npc.item.id : '';
    await g.act(
      { type: 'character.update', id: npcId, quickRolls: [{ label: 'Feuer', expression: '8d6' }] },
      isChar,
    );
    expect(JSON.stringify(await a.settle(before))).not.toContain('Feuer');
  });
});
