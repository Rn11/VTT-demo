import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Character, ServerMessage } from '@vtt/shared';
import { Client, createAdventure, joinPlayer, setupGm, startServer, type Server } from './helpers';

/** Zirkel des Landes, Buch der Schatten und Wahl beim Aufstieg am echten Server (#238). */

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
const errCode = (m: ServerMessage) => (m.type === 'error' ? m.code : null);

async function setup(values: Character['values']) {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const join = (name: string) => joinPlayer(srv.base, adv.inviteToken, name);
  const [alex, bo] = [await join('Alex'), await join('Bo')];
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  const b = await Client.connect(srv.base, adv.id, bo);
  open.push(g, a, b);
  await g.act({ type: 'edition.set', edition: '2024' }, (m) => m.type === 'upsert');
  const ownerPlayerId = g.state.players.find((p) => p.name === 'Alex')!.id;
  const made = await g.act(
    { type: 'character.create', name: 'Ada', templateId: 'dnd5e', ownerPlayerId },
    (m) => charOf(m)?.name === 'Ada',
  );
  const { id } = charOf(made)!;
  await g.act(
    { type: 'character.update', id, values },
    (m) => charOf(m)?.values['class'] === values['class'],
  );
  return { g, a, b, id };
}
const isAda = (m: ServerMessage) => charOf(m)?.name === 'Ada';
const isWritten = (m: ServerMessage) => charOf(m)?.values['pactTomeOpen'] === false;
const failed = (m: ServerMessage) => Boolean(errCode(m));

describe('Zauber, die nach einer Rast wechseln', () => {
  it('Land: Spieler wählt einmal, dann erst nach langer Rast; Fremde nie', async () => {
    const { g, a, b, id } = await setup({ class: 'Druide (Zirkel des Landes) 3', wis: 16 });
    const pick = (land: string) => ({ type: 'character.land', id, land, lang: 'de' }) as const;
    expect(errCode(await b.act(pick('arid'), failed))).toBe('notFound');
    const first = charOf(await a.act(pick('arid'), isAda))!;
    expect(first.values['circleLand']).toBe('arid');
    expect(first.items.filter((it) => it.lent?.by === 'land')).toHaveLength(3);
    expect(errCode(await a.act(pick('polar'), failed))).toBe('lentLocked');
    // Der Merker lässt sich nicht von Hand setzen.
    const forged = await a.act(
      { type: 'character.update', id, values: { circleLandOpen: true, str: 11 } },
      isAda,
    );
    expect(charOf(forged)!.values).toMatchObject({ circleLandOpen: false, str: 11 });
    await a.act({ type: 'character.rest', id, kind: 'long' }, isAda);
    const next = charOf(await a.act(pick('polar'), isAda))!;
    expect(next.items).toHaveLength(3);
    // Die SL darf jederzeit.
    const gm = charOf(await g.act(pick('tropical'), isAda))!;
    expect(gm.values['circleLand']).toBe('tropical');
    expect(errCode(await g.act(pick('mond'), failed))).toBe('lentUnknown');
  });

  it('Buch der Schatten: schreiben, gesperrt, nach kurzer Rast neu', async () => {
    const { a, id } = await setup({ class: 'Hexenmeister 1', features: 'Pakt des Buches' });
    const cantrips = ['guidance', 'light', 'mending'];
    const write = (...rituals: string[]) =>
      ({ type: 'character.tome', id, lang: 'de', cantrips, rituals }) as const;
    expect(charOf(await a.act(write('alarm', 'identify'), isWritten))!.items).toHaveLength(5);
    expect(errCode(await a.act(write('alarm', 'identify'), failed))).toBe('lentLocked');
    await a.act({ type: 'character.rest', id, kind: 'short' }, isAda);
    expect(charOf(await a.act(write('alarm', 'detect-magic'), isAda))!.items).toHaveLength(5);
  });

  it('Aufstieg speichert Expertise und lehnt Unpassendes ab', async () => {
    const { a, id } = await setup({ class: 'Barde 1', prof: 2, dex: 14, stealth: 4 });
    const up = (expertise: ('stealth' | 'arcana')[]) =>
      ({
        type: 'character.levelUp',
        id,
        cls: 'bard',
        hp: 'average',
        gains: { expertise },
      }) as const;
    expect(errCode(await a.act(up(['arcana']), failed))).toBe('levelUpChoice');
    expect(charOf(await a.act(up(['stealth']), isAda))!.values['stealth']).toBe(6);
  });
});
