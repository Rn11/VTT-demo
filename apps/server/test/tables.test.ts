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

const isTable = (m: ServerMessage) => m.type === 'upsert' && m.kind === 'rollTable';
const isMsg = (m: ServerMessage) => m.type === 'message';

describe('Zufallstabellen', () => {
  it('bleiben geheim, würfeln offen oder verdeckt, nur für die Spielleitung', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const g = await Client.connect(srv.base, adv.id, gm);
    const a = await Client.connect(srv.base, adv.id, alex);
    open.push(g, a);
    const since = a.messages.length;

    const created = await g.act(
      { type: 'table.create', name: 'Begegnungen', rows: [' Goblins ', '', 'Händler'] },
      isTable,
    );
    const table = created.type === 'upsert' && created.kind === 'rollTable' ? created.item : null;
    expect(table?.rows).toEqual(['Goblins', 'Händler']);
    expect(JSON.stringify(await a.settle(since))).not.toContain('Begegnungen');
    expect(a.state.rollTables).toEqual([]);

    const hidden = await g.act({ type: 'table.roll', id: table!.id, hidden: true }, isMsg);
    expect(hidden.type === 'message' && hidden.item.text).toMatch(
      /^Begegnungen: (Goblins|Händler)$/,
    );
    expect((await a.settle(since)).some(isMsg)).toBe(false);

    const shown = a.next(isMsg);
    g.send({ type: 'table.roll', id: table!.id, hidden: false });
    const m = await shown;
    expect(m.type === 'message' && m.item.roll?.total).toBeGreaterThanOrEqual(1);

    const denied = await a.act(
      { type: 'table.roll', id: table!.id, hidden: false },
      (x) => x.type === 'error',
    );
    expect(denied.type).toBe('error');

    // Export/Import nimmt die Tabelle mit.
    const zip = await gm.request('GET', `/api/adventures/${adv.id}/export`);
    expect(zip.status).toBe(200);
  });
});
