import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  type Character,
  type ClientMessage,
  type Combat,
  type Condition,
  type Message,
  type Scene,
  type ServerMessage,
  type SheetItem,
  type Snapshot,
  type Token,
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

const item =
  <T>(kind: string) =>
  (m: ServerMessage): T | null =>
    m.type === 'upsert' && m.kind === kind ? (m.item as T) : null;
const tokOf = item<Token>('token');
const sceneOf = item<Scene>('scene');
const charOf = item<Character>('character');
const errorOf = (seen: readonly ServerMessage[]) =>
  seen.flatMap((m) => (m.type === 'error' ? [m.code] : []))[0];
const combatOf = (seen: readonly ServerMessage[]) =>
  seen.flatMap((m) => (m.type === 'combat' ? [m.state as Combat] : [])).at(-1);
const messages = (seen: readonly ServerMessage[]): Message[] =>
  seen.flatMap((m) => (m.type === 'message' ? [m.item] : []));
const falls = (seen: readonly ServerMessage[]) =>
  messages(seen).filter((m) => m.i18n?.key === 'logFall');
const soft = (seen: readonly ServerMessage[]) =>
  messages(seen).filter((m) => m.i18n?.key === 'logFeatherFall');
const lastOf = (seen: readonly ServerMessage[], id: string) =>
  seen.map(tokOf).findLast((t) => t?.id === id);
const G = 100;

/** Adler (4 Felder = 6 m hoch) mit Ada im Sattel, Ork am Boden; alle 100 TP. */
async function setup({ mounted = true } = {}) {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  open.push(g, a);
  const run = async (c: Client, msg: ClientMessage) => {
    const [from, fromGm] = [c.messages.length, g.messages.length];
    c.send(msg);
    const own = await c.settle(from);
    return { own, gm: c === g ? own : await g.settle(fromGm), error: errorOf(own) };
  };
  const scene = (await run(g, { type: 'scene.create', name: 'Feld' })).gm
    .map(sceneOf)
    .find(Boolean)!;
  await run(g, { type: 'scene.update', id: scene.id, gridSize: G });
  const token = async (name: string, x: number, y: number, over: object = {}) => {
    const made = (
      await run(g, {
        type: 'token.create',
        sceneId: scene.id,
        name,
        assetId: null,
        color: '#aa3333',
        ...{ x, y, size: 1, hidden: false, ownerPlayerId: null },
        ...over,
      } as ClientMessage)
    ).gm
      .map(tokOf)
      .find((t) => t?.name === name)!;
    await run(g, { type: 'token.update', id: made.id, hp: 100, hpMax: 100 });
    return made;
  };
  const sheet = async (tokenId: string, name: string, values: object, owner: string | null) => {
    const seen = await run(g, {
      type: 'character.create',
      name,
      templateId: 'dnd5e',
      ownerPlayerId: owner,
    } as ClientMessage);
    const c = seen.gm.map(charOf).find(Boolean)!;
    await run(g, {
      type: 'character.update',
      id: c.id,
      values: { hp: 100, hpMax: 100, ...values },
    } as ClientMessage);
    await run(g, { type: 'token.update', id: tokenId, characterId: c.id });
    return c;
  };
  const alexId = a.state.me.playerId!;
  const ada = await token('Ada', 350, 450, { ownerPlayerId: alexId });
  const eagle = await token('Adler', 500, 500, { size: 2 });
  await run(g, { type: 'token.update', id: eagle.id, rideable: true });
  const conditions = (id: string, list: Condition[]) =>
    run(g, { type: 'token.update', id, conditions: list });
  const lift = (id: string, elevation: number) => run(g, { type: 'token.elevate', id, elevation });
  const mount = (c: Client, carrierId: string | null) =>
    run(c, { type: 'token.mount', ids: [ada.id], carrierId });
  await conditions(eagle.id, ['flying']);
  if (mounted) await mount(g, eagle.id);
  await lift(eagle.id, 4);
  const state = async () => {
    const fresh = await Client.connect(srv.base, adv.id, gm);
    const s = fresh.state as Snapshot;
    fresh.close();
    return Object.fromEntries(s.tokens.map((t) => [t.name, t]));
  };
  return { g, a, alexId, ada, eagle, scene, run, token, sheet, conditions, lift, mount, state };
}

describe('Absturz', () => {
  it('Absteigen in der Luft: Sturzschaden und liegend, das Reittier fliegt weiter', async () => {
    const { a, mount, state } = await setup();
    const seen = await mount(a, null);
    expect(falls(seen.gm).map((m) => m.i18n!.params)).toEqual([{ token: 'Ada', height: '6 m' }]);
    expect(falls(seen.gm)[0]!.roll?.expression).toBe('2d6');
    const { Ada, Adler } = await state();
    expect(Ada!.hp).toBe(100 - falls(seen.gm)[0]!.roll!.total);
    expect(Ada).toMatchObject({ conditions: ['prone'] });
    expect(Ada!.elevation ?? 0).toBe(0);
    expect(Adler).toMatchObject({ elevation: 4, hp: 100 });
  });

  it('Herunterziehen zählt ebenso; Zurücknehmen setzt oben wieder auf', async () => {
    const { g, ada, eagle, run, state } = await setup();
    const seen = await run(g, { type: 'token.move', id: ada.id, x: 950, y: 450 });
    expect(falls(seen.gm)).toHaveLength(1);
    const back = await run(g, { type: 'token.undoMove', id: ada.id });
    expect(falls(back.gm)).toHaveLength(0);
    expect((await state()).Ada).toMatchObject({ carrier: eagle.id, elevation: 4 });
  });

  it('wer selbst fliegt, steigt gefahrlos ab; unter 3 m landet jeder einfach', async () => {
    const { g, ada, eagle, conditions, lift, mount, state } = await setup();
    await conditions(ada.id, ['flying']);
    expect(falls((await mount(g, null)).gm)).toHaveLength(0);
    expect((await state()).Ada).toMatchObject({ elevation: 4 });
    await mount(g, eagle.id);
    await conditions(ada.id, []);
    await lift(eagle.id, 1);
    expect(falls((await mount(g, null)).gm)).toHaveLength(0);
    const { Ada } = await state();
    expect(Ada).toMatchObject({ hp: 100, conditions: [] });
    expect(Ada!.elevation ?? 0).toBe(0);
  });

  it('Ende des Fliegens: Reittier und Reiterin stürzen jeder für sich', async () => {
    const { eagle, conditions, state } = await setup();
    const seen = await conditions(eagle.id, []);
    expect(falls(seen.gm).map((m) => m.i18n!.params!['token'])).toEqual(['Adler', 'Ada']);
    const { Ada, Adler } = await state();
    for (const t of [Ada!, Adler!]) {
      expect(t.elevation ?? 0).toBe(0);
      expect(t.hp).toBeLessThan(100);
    }
    expect(Ada!.carrier).toBeUndefined();
  });

  it('K. o. in der Luft holt herunter und beendet das Fliegen', async () => {
    const { g, eagle, run, state } = await setup({ mounted: false });
    const seen = await run(g, { type: 'token.hpDelta', ids: [eagle.id], delta: -100 });
    expect(falls(seen.gm)).toHaveLength(1);
    expect((await state()).Adler!.conditions).not.toContain('flying');
  });

  it('wer schweben kann, bleibt liegend oben', async () => {
    const { eagle, sheet, conditions, state } = await setup({ mounted: false });
    await sheet(eagle.id, 'Adler', { skills: 'Fliegen 15 m (schwebt)' }, null);
    await conditions(eagle.id, ['flying']);
    const seen = await conditions(eagle.id, ['flying', 'prone']);
    expect(falls(seen.gm)).toHaveLength(0);
    expect((await state()).Adler).toMatchObject({ elevation: 4 });
  });

  it('Balkon: nur auf Höhe gestellte Figuren fallen nicht', async () => {
    const { g, ada, lift, run, state } = await setup({ mounted: false });
    await lift(ada.id, 4);
    const seen = await run(g, { type: 'token.hpDelta', ids: [ada.id], delta: -100 });
    expect(falls(seen.gm)).toHaveLength(0);
    expect((await state()).Ada).toMatchObject({ elevation: 4 });
  });

  it('Reiter senkt sich nicht allein aus dem Sattel', async () => {
    const { a, ada, run, state } = await setup();
    const no = await run(a, { type: 'token.elevate', id: ada.id, elevation: 0 });
    expect(no.error).toBe('forbidden');
    expect((await state()).Ada).toMatchObject({ elevation: 4 });
  });

  it('Flugtier auf Höhe zählt auch ohne den Zustand', async () => {
    const { g, eagle, sheet, lift, mount } = await setup();
    await lift(eagle.id, 0);
    await sheet(eagle.id, 'Adler', { speed: 6, flySpeed: 24 }, null);
    await lift(eagle.id, 4);
    expect(falls((await mount(g, null)).gm)).toHaveLength(1);
  });

  it('Flugtier ohne den Zustand: K. o. holt es samt Reiterin herunter', async () => {
    const { g, eagle, run, sheet, lift, conditions, state } = await setup();
    await lift(eagle.id, 0);
    await conditions(eagle.id, []);
    await sheet(eagle.id, 'Adler', { speed: 6, flySpeed: 24 }, null);
    await lift(eagle.id, 4);
    const seen = await run(g, { type: 'token.hpDelta', ids: [eagle.id], delta: -100 });
    expect(falls(seen.gm).map((m) => m.i18n!.params!['token'])).toEqual(['Adler', 'Ada']);
    const { Ada, Adler } = await state();
    expect([Ada!.elevation ?? 0, Adler!.elevation ?? 0]).toEqual([0, 0]);
    expect(Ada!.hp).toBeLessThan(100);
  });

  it('Flugtier ohne den Zustand bleibt oben, wenn die Reiterin absteigt', async () => {
    const { g, eagle, sheet, lift, conditions, mount, state } = await setup();
    await lift(eagle.id, 0);
    await conditions(eagle.id, []);
    await sheet(eagle.id, 'Adler', { speed: 6, flySpeed: 24 }, null);
    await lift(eagle.id, 4);
    const seen = await mount(g, null);
    expect(falls(seen.gm).map((m) => m.i18n!.params!['token'])).toEqual(['Ada']);
    expect((await state()).Adler).toMatchObject({ elevation: 4, hp: 100 });
  });

  it('verschwindet das Reittier, stürzt die Reiterin', async () => {
    const { g, eagle, run, state } = await setup();
    const seen = await run(g, { type: 'token.delete', id: eagle.id });
    expect(falls(seen.gm)).toHaveLength(1);
    expect((await state()).Ada!.hp).toBeLessThan(100);
  });
});

describe('Federfall', () => {
  const SPELL: SheetItem = {
    ...{ kind: 'ability', name: 'Federfall', qty: 1, note: '', roll: '' },
    ...{ uses: null, usesMax: null, level: 1 },
  };
  const cast = (as: string, targetIds: string[]): ClientMessage => ({
    ...{ type: 'spell.buff', label: 'Federfall', as, buff: 'featherFall', targetIds },
    cost: 'reaction',
  });

  it('fängt den nächsten Sturz auf, ohne Konzentration, und ist dann verbraucht', async () => {
    const { a, ada, alexId, sheet, run, mount, state } = await setup();
    const c = await sheet(ada.id, 'Ada', {}, alexId);
    expect((await run(a, cast(c.id, [ada.id]))).error).toBeUndefined();
    expect((await state()).Ada).toMatchObject({ conditions: [], buffs: [{ key: 'featherFall' }] });
    const seen = await mount(a, null);
    expect(soft(seen.gm)).toHaveLength(1);
    expect(falls(seen.gm)).toHaveLength(0);
    const { Ada } = await state();
    expect(Ada).toMatchObject({ hp: 100, conditions: [] });
    expect(Ada!.buffs).toBeUndefined();
  });

  it('als Reaktion nach dem Sturz gibt es den Schaden zurück', async () => {
    const { g, a, ada, alexId, sheet, run, mount, state } = await setup();
    const c = await sheet(ada.id, 'Ada', {}, alexId);
    await run(g, { type: 'character.update', id: c.id, items: [SPELL] });
    await mount(a, null);
    expect((await state()).Ada!.hp).toBeLessThan(100);
    const seen = await run(a, cast(c.id, [ada.id]));
    expect(seen.error).toBeUndefined();
    const { Ada } = await state();
    expect(Ada).toMatchObject({ hp: 100, conditions: [] });
    expect(Ada!.buffs).toBeUndefined();
  });

  it('Spieler ohne den Zauber oder für Gegner bekommen keinen Schaden zurück', async () => {
    const { g, a, ada, eagle, alexId, sheet, conditions, run, mount, state } = await setup();
    const c = await sheet(ada.id, 'Ada', {}, alexId);
    await mount(a, null);
    await run(a, cast(c.id, [ada.id]));
    expect((await state()).Ada!.hp).toBeLessThan(100);
    await run(g, { type: 'character.update', id: c.id, items: [SPELL] });
    await conditions(eagle.id, []);
    await run(a, cast(c.id, [eagle.id]));
    expect((await state()).Adler!.hp).toBeLessThan(100);
  });

  it('eingestimmter Ring wirkt immer', async () => {
    const { g, ada, alexId, sheet, run, mount, state } = await setup();
    const c = await sheet(ada.id, 'Ada', {}, alexId);
    const ring = {
      ...{ name: 'Ring des Federfalls', kind: 'item', qty: 1, note: '', roll: '' },
      ...{ uses: null, usesMax: null },
      magic: { attune: true },
      attuned: true,
    };
    const set = await run(g, {
      type: 'character.update',
      id: c.id,
      items: [ring],
    } as unknown as ClientMessage);
    expect(set.error).toBeUndefined();
    expect(soft((await mount(g, null)).gm)).toHaveLength(1);
    expect((await state()).Ada!.hp).toBe(100);
  });
});

describe('Sattel im Kampf', () => {
  async function fight() {
    const s = await setup();
    const { g, ada, eagle, alexId, sheet, conditions, run, token } = s;
    const orc = await token('Ork', 650, 650);
    await s.lift(eagle.id, 0);
    await sheet(ada.id, 'Ada', { speed: 9 }, alexId);
    await sheet(eagle.id, 'Adler', { speed: 6, flySpeed: 24 }, null);
    await conditions(eagle.id, ['flying']);
    await run(g, {
      type: 'combat.add',
      entries: [{ name: 'Ada', tokenId: ada.id, characterId: null, hidden: false, initiative: 9 }],
    });
    await run(g, { type: 'combat.start' });
    /** Würfeln, bis Ada den Ork hat (die SL darf beliebig oft). */
    const grab = async () => {
      for (let i = 0; i < 60; i++) {
        const seen = await run(g, {
          type: 'combat.maneuver',
          maneuver: 'grapple',
          targetId: orc.id,
        } as ClientMessage);
        expect(seen.error).toBeUndefined();
        if (combatOf(seen.gm)?.combatants[0]?.grapples?.length) return;
      }
      throw new Error('nie gepackt');
    };
    return { ...s, orc, grab };
  }

  it('Spieler erfährt die Rate des Reittiers nur, solange er darauf sitzt', async () => {
    const { a, eagle, mount } = await fight();
    expect(lastOf(a.messages, eagle.id)).toMatchObject({ rideSpeed: 24, characterId: null });
    const seen = await mount(a, null);
    expect(lastOf(seen.own, eagle.id)!.rideSpeed).toBeUndefined();
    // Die SL liest den Bogen selbst.
    expect(lastOf(seen.gm, eagle.id)!.rideSpeed).toBeUndefined();
  });

  it('Gepackte ziehen mit und bremsen das Reittier', async () => {
    const { a, eagle, grab, run, state } = await fight();
    await grab();
    const seen = await run(a, { type: 'token.move', id: eagle.id, x: 1000, y: 500 });
    expect(seen.error).toBeUndefined();
    expect(await state()).toMatchObject({ Ork: { x: 1150, y: 650 }, Ada: { x: 1000 } });
    // 24 m halbiert: 7,5 m sind weg, noch einmal 7,5 m gehen nicht.
    const far = await run(a, { type: 'token.move', id: eagle.id, x: 1500, y: 500 });
    expect(far.error).toBe('movementExceeded');
  });

  it('Gepackte steigen mit auf und stürzen, wenn der Griff sich löst', async () => {
    const { g, eagle, orc, grab, lift, run, state } = await fight();
    await grab();
    await lift(eagle.id, 4);
    expect((await state()).Ork).toMatchObject({ elevation: 4 });
    const seen = await run(g, {
      type: 'combat.maneuver',
      maneuver: 'release',
      targetId: orc.id,
    } as ClientMessage);
    expect(falls(seen.gm).map((m) => m.i18n!.params!['token'])).toEqual(['Ork']);
    expect((await state()).Ork!.elevation ?? 0).toBe(0);
  });
});
