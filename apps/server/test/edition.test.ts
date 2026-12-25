import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type {
  Adventure,
  Character,
  ClientMessage,
  Combat,
  Message,
  ServerMessage,
  SheetItem,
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
const advOf = (m: ServerMessage): Adventure | null =>
  m.type === 'upsert' && m.kind === 'adventure' ? (m.item as Adventure) : null;
const msgOf = (m: ServerMessage): Message | null => (m.type === 'message' ? m.item : null);
const combatOf = (m: ServerMessage): Combat | null => (m.type === 'combat' ? m.state : null);

const item = (name: string, p: Partial<SheetItem> = {}): SheetItem => ({
  kind: 'item',
  name,
  qty: 9,
  note: '',
  roll: '',
  uses: null,
  usesMax: null,
  ...p,
});

const TO_2024 = { type: 'edition.set', edition: '2024' } as const;

/** Ada (Alex) neben dem Ork der SL, beide mit Bogen, noch ohne Initiative. */
async function setup(edition: '2014' | '2024' = '2024') {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm, true);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  open.push(g, a);
  const alexId = a.state.me.playerId!;
  const scene = g.state.scenes.find((s) => s.id === g.state.adventure.activeSceneId)!;
  const cell = scene.gridSize;
  /** Aktion ausführen; Fehlercode oder null. */
  const run = async (c: Client, msg: ClientMessage): Promise<string | null> => {
    const from = c.messages.length;
    c.send(msg);
    await c.settle(from);
    await g.settle(g.messages.length);
    const err = c.messages.slice(from).find((m) => m.type === 'error');
    return err?.type === 'error' ? (err.code ?? null) : null;
  };
  if (edition === '2024') await run(g, TO_2024);
  await run(g, { type: 'fog.update', sceneId: scene.id, enabled: false });
  const figure = async (
    name: string,
    owner: string | null,
    cx: number,
    values: Character['values'],
    items: SheetItem[] = [],
  ) => {
    const c = charOf(
      await g.act(
        { type: 'character.create', name, templateId: 'dnd5e', ownerPlayerId: owner },
        (m) => charOf(m)?.name === name,
      ),
    )!;
    await run(g, { type: 'character.update', id: c.id, values, items });
    const t = tokOf(
      await g.act(
        {
          type: 'token.create',
          sceneId: scene.id,
          name,
          assetId: null,
          color: '#aa3333',
          x: (cx + 60) * cell + cell / 2,
          y: 62 * cell + cell / 2,
          size: 1,
          hidden: false,
          ownerPlayerId: owner,
        },
        (m) => tokOf(m)?.name === name,
      ),
    )!;
    await run(g, { type: 'token.update', id: t.id, characterId: c.id });
    return { id: c.id, tok: t.id };
  };
  const ada = await figure(
    'Ada',
    alexId,
    2,
    { hp: 20, hpMax: 20, str: 60, dex: 10, prof: 2, speed: 9, slotMax1: 4, slot1: 4 },
    [
      item('Heiltrank', { roll: '2d4+2' }),
      item('Magisches Geschoss', { kind: 'ability', roll: '3d4+3', level: 1 }),
    ],
  );
  const ork = await figure('Ork', null, 3, { hp: 20, hpMax: 20, str: 1, dex: 1, prof: 2 });
  const add = (initiative: boolean) =>
    run(g, {
      type: 'combat.add',
      entries: [
        {
          name: 'Ada',
          tokenId: ada.tok,
          characterId: ada.id,
          hidden: false,
          ...(initiative ? { initiative: 20 } : {}),
        },
        {
          name: 'Ork',
          tokenId: ork.tok,
          characterId: ork.id,
          hidden: false,
          ...(initiative ? { initiative: 5 } : {}),
        },
      ],
    } as ClientMessage);
  const fight = async () => {
    await add(true);
    await run(g, { type: 'combat.start' });
  };
  const last = <T>(c: Client, pick: (m: ServerMessage) => T | null): T =>
    c.messages
      .map(pick)
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .at(-1)!;
  const combat = (c: Client = g) => last(c, combatOf);
  const member = (name: string, c: Client = g) =>
    combat(c).combatants.find((x) => x.name === name)!;
  const rolls = () => g.messages.flatMap((m) => (msgOf(m)?.kind === 'roll' ? [msgOf(m)!] : []));
  return { gm, adv, g, a, ada, ork, figure, add, run, fight, last, combat, member, rolls };
}

const roll = (as: string, name: string, use = {}): ClientMessage => ({
  type: 'dice.roll',
  expression: '1d4',
  label: name,
  as,
  use: { item: name, ...use },
});

describe('Regelstand 2024', { timeout: 30_000 }, () => {
  it('Vorgabe 2014; nur die SL wechselt, alle erfahren es, Export und Import behalten es', async () => {
    const { gm, adv, g, a, run } = await setup('2014');
    expect(g.state.adventure.edition).toBe('2014');
    expect(await run(a, TO_2024)).toBe('forbidden');
    expect(g.messages.some((m) => advOf(m))).toBe(false);
    expect(await run(g, TO_2024)).toBeNull();
    expect(a.messages.map(advOf).filter(Boolean).at(-1)!.edition).toBe('2024');
    expect(a.messages.some((m) => msgOf(m)?.i18n?.key === 'logEdition')).toBe(true);
    expect(await run(g, { type: 'autoHp.set', mode: 'foes' })).toBeNull();
    const zip = await (await gm.get(`/api/adventures/${adv.id}/export`)).raw.arrayBuffer();
    const form = new FormData();
    form.append('file', new Blob([zip], { type: 'application/zip' }), 'a.zip');
    const res = await gm.request('POST', '/api/import', form);
    const { adventure } = res.json as { adventure: { id: string } };
    const copy = await Client.connect(srv.base, adventure.id, gm);
    open.push(copy);
    expect(copy.state.adventure).toMatchObject({ edition: '2024', autoHp: 'foes' });
  });

  it('Erschöpfung halbiert die TP nur 2014; Zurückwechseln kürzt TP und Figur', async () => {
    const { g, ada, run, last } = await setup();
    const sheet = () => last(g, (m) => (charOf(m)?.id === ada.id ? charOf(m) : null));
    const figure = () => last(g, (m) => (tokOf(m)?.id === ada.tok ? tokOf(m) : null));
    await run(g, { type: 'character.update', id: ada.id, values: { exhaustion: 4 } });
    expect(sheet().values['hp']).toBe(20);
    expect(figure()).toMatchObject({ hp: 20, hpMax: 20 });
    await run(g, { type: 'edition.set', edition: '2014' });
    expect(sheet().values['hp']).toBe(10);
    expect(figure()).toMatchObject({ hp: 10, hpMax: 10 });
  });

  it('Überraschte würfeln Initiative mit Nachteil und behalten ihren Zug', async () => {
    const { g, a, add, run, combat, member, rolls } = await setup();
    await add(false);
    const ids = [member('Ada').id];
    await run(g, { type: 'combat.surprise', ids, on: true });
    expect(member('Ada')).toMatchObject({ ambushed: true });
    expect(member('Ada').surprised).toBeUndefined();
    await run(g, { type: 'combat.roll', ids });
    const d20 = rolls()
      .at(-1)!
      .roll!.terms.find((t) => t.type === 'dice')!;
    expect(d20).toMatchObject({ keep: { mode: 'low' } });
    await run(g, { type: 'combat.roll', ids: [member('Ork').id] });
    await run(g, { type: 'combat.start' });
    if (combat().currentId !== ids[0]) await run(g, { type: 'combat.next' });
    expect(await run(a, { type: 'combat.standard', action: 'dodge' })).toBeNull();
    // Zugkennung bleibt bei der SL.
    expect(combat().turnId).toBeTruthy();
    expect(combat(a).turnId).toBeUndefined();
    await run(a, { type: 'combat.next' });
    expect(member('Ada').ambushed).toBeUndefined();
  });

  it('Wechsel mitten im Kampf stellt Überraschte um', async () => {
    const { g, add, run, member } = await setup('2014');
    await add(true);
    await run(g, { type: 'combat.surprise', ids: [member('Ork').id], on: true });
    await run(g, TO_2024);
    expect(member('Ork')).toMatchObject({ ambushed: true });
    expect(member('Ork').surprised).toBeUndefined();
  });

  it('Packen: nur das Ziel würfelt, einen Rettungswurf; Befreien gegen den SG des Griffs', async () => {
    const { g, a, ada, ork, figure, fight, run, rolls } = await setup();
    await fight();
    const before = rolls().length;
    expect(
      await run(a, { type: 'combat.maneuver', maneuver: 'grapple', targetId: ork.tok }),
    ).toBeNull();
    const saves = rolls().slice(before);
    expect(saves).toHaveLength(1);
    expect(saves[0]).toMatchObject({ characterName: 'Ork' });
    expect(saves[0]!.i18n!.key).toMatch(/^save(Str|Dex)$/);
    // Spieler lesen nur den Ausgang, nicht den Bonus des NSC.
    expect(a.messages.some((m) => msgOf(m)?.i18n?.key.startsWith('save'))).toBe(false);
    expect(a.messages.some((m) => msgOf(m)?.i18n?.key === 'logGrappleOk')).toBe(true);
    expect(g.messages.some((m) => msgOf(m)?.i18n?.key === 'logGrappleOk')).toBe(true);
    await run(a, { type: 'combat.next' });
    const bo = await figure('Bo', null, 4, { hp: 20, hpMax: 20 });
    // Gepackt: Nachteil gegen jeden außer dem Packenden.
    const held = async (target: string) => {
      const attack = { targetIds: [target], damage: '1d4' };
      await run(g, { type: 'dice.roll', expression: '1d20', as: ork.tok, attack });
      const sources = rolls().at(-1)!.attack!.advantage?.sources ?? [];
      return sources.some((x) => 'condition' in x && x.condition === 'grappled');
    };
    expect(await held(ada.tok)).toBe(false);
    expect(await held(bo.tok)).toBe(true);
    const mid = rolls().length;
    expect(await run(g, { type: 'combat.maneuver', maneuver: 'escape' })).toBeNull();
    expect(rolls().slice(mid)).toHaveLength(1);
    expect(g.messages.some((m) => msgOf(m)?.i18n?.key === 'logEscapeFail')).toBe(true);
  });

  it('Trank kostet die Bonusaktion, 2014 nichts', async () => {
    const { g, a, ada, fight, run, member } = await setup();
    await fight();
    expect(await run(a, roll(ada.id, 'Heiltrank'))).toBeNull();
    expect(member('Ada')).toMatchObject({ bonus: true });
    expect(member('Ada').action).toBeUndefined();
    expect(await run(a, roll(ada.id, 'Heiltrank'))).toBe('bonusSpent');
    await run(g, { type: 'edition.set', edition: '2014' });
    expect(await run(a, roll(ada.id, 'Heiltrank'))).toBeNull();
  });

  it('ein Zauberplatz je Zug: der zweite scheitert, der nächste Zug ist frei, die SL darf', async () => {
    const { g, a, ada, fight, run, last } = await setup();
    await fight();
    const slots = () =>
      last(g, (m) => (charOf(m)?.id === ada.id ? charOf(m) : null)).values['slot1'];
    const cast = roll(ada.id, 'Magisches Geschoss', { slot: 1 });
    expect(await run(a, cast)).toBeNull();
    expect(slots()).toBe(3);
    expect(await run(a, cast)).toBe('slotThisTurn');
    expect(slots()).toBe(3);
    expect(await run(g, cast)).toBeNull();
    await run(a, { type: 'combat.next' });
    expect(await run(a, cast)).toBeNull();
    expect(slots()).toBe(1);
  });
});

describe('Regelstand beim Anlegen', () => {
  it('Vorgabe 2014, auf Wunsch gleich 2024, sonst abgelehnt', async () => {
    const gm = await setupGm(srv.base);
    const create = async (edition?: string) => {
      const r = await gm.post('/api/adventures', { name: 'Neu', ...(edition ? { edition } : {}) });
      if (r.status !== 200) return r.status;
      const { id } = r.json.adventure as { id: string };
      const c = await Client.connect(srv.base, id, gm);
      open.push(c);
      return c.state.adventure.edition;
    };
    expect(await create()).toBe('2014');
    expect(await create('2024')).toBe('2024');
    expect(await create('2020')).toBe(400);
  });
});
