import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Character, ServerMessage, SheetItem } from '@vtt/shared';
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

const charOf = (m: ServerMessage): Character | null =>
  m.type === 'upsert' && m.kind === 'character' ? (m.item as Character) : null;

const item = (name: string, equipped?: boolean): SheetItem => ({
  kind: 'item',
  name,
  qty: 1,
  note: '',
  roll: '',
  uses: null,
  usesMax: null,
  ...(equipped ? { equipped } : {}),
});

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  open.push(g, a);
  const alexId = g.state.players.find((p) => p.name === 'Alex')!.id;
  const ada = charOf(
    await g.act(
      { type: 'character.create', name: 'Ada', templateId: 'dnd5e', ownerPlayerId: alexId },
      (m) => charOf(m)?.name === 'Ada',
    ),
  )!;
  return { g, a, ada };
}

describe('Rüstungsklasse aus Ausrüstung', () => {
  it('Anlegen rechnet die RK, GES zieht nach, eigene RK schaltet ab', async () => {
    const { a, ada } = await setup();
    await a.act(
      {
        type: 'character.update',
        id: ada.id,
        values: { class: 'Kämpfer 3', dex: 14, ac: 10 },
        items: [item('Kettenhemd'), item('Schild')],
      },
      (m) => charOf(m)?.values['dex'] === 14,
    );
    const worn = await a.act(
      {
        type: 'character.update',
        id: ada.id,
        items: [item('Kettenhemd', true), item('Schild', true)],
      },
      (m) => charOf(m)?.values['acAuto'] === true,
    );
    expect(charOf(worn)!.values['ac']).toBe(17);

    const dex = await a.act(
      { type: 'character.update', id: ada.id, values: { dex: 18 } },
      (m) => charOf(m)?.values['dex'] === 18,
    );
    // Mittelschwer: GES höchstens +2.
    expect(charOf(dex)!.values['ac']).toBe(17);

    const manual = await a.act(
      { type: 'character.update', id: ada.id, values: { ac: 21 } },
      (m) => charOf(m)?.values['ac'] === 21,
    );
    expect(charOf(manual)!.values['acAuto']).toBe(false);
  });

  it('Attributswerterhöhung auf GES hebt die automatische RK', async () => {
    const { a, ada } = await setup();
    await a.act(
      {
        type: 'character.update',
        id: ada.id,
        values: { class: 'Mönch 3', dex: 15, wis: 14, hpMax: 20, hp: 20, prof: 2, acAuto: true },
      },
      (m) => charOf(m)?.values['ac'] === 14,
    );
    const up = await a.act(
      {
        type: 'character.levelUp',
        id: ada.id,
        cls: 'monk',
        hp: 'average',
        asi: { plus: ['dex', 'wis'] },
      },
      (m) => charOf(m)?.values['class'] === 'Mönch 4',
    );
    expect(charOf(up)!.values).toMatchObject({ dex: 16, wis: 15, ac: 15 });
  });
});

describe('Magische Gegenstände', () => {
  it('Einstimmung: Schutzring hebt RK, vierte Einstimmung wird abgelehnt', async () => {
    const { a, ada } = await setup();
    const ring = (n: number, attuned?: boolean): SheetItem => ({
      ...item(`Ring ${n}`),
      magic: { attune: true, ac: 1, saves: 1 },
      ...(attuned ? { attuned } : {}),
    });
    const up = await a.act(
      {
        type: 'character.update',
        id: ada.id,
        values: { dex: 14, acAuto: true },
        items: [ring(1, true), ring(2, true)],
      },
      (m) => charOf(m)?.values['acAuto'] === true,
    );
    expect(charOf(up)!.values['ac']).toBe(14);
    const err = await a.act(
      {
        type: 'character.update',
        id: ada.id,
        items: [ring(1, true), ring(2, true), ring(3, true), ring(4, true)],
      },
      (m) => m.type === 'error',
    );
    expect(err.type === 'error' && err.code).toBe('attuneLimit');
  });
});
