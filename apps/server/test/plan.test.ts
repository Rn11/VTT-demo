import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type {
  ClientMessage,
  EntityKind,
  EntityMap,
  PlanStep,
  Quest,
  ServerMessage,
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

const planOf = (m: ServerMessage): PlanStep[] | null => (m.type === 'plan' ? m.state : null);
const questsOf = (m: ServerMessage): Quest[] | null => (m.type === 'quests' ? m.state : null);
const logs = (list: ServerMessage[]) =>
  list.flatMap((m) => (m.type === 'message' && m.item.i18n ? [m.item.i18n.key] : []));

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  open.push(g, a);
  const make = async <K extends EntityKind>(msg: ClientMessage, kind: K): Promise<EntityMap[K]> => {
    const m = await g.act(msg, (x) => x.type === 'upsert' && x.kind === kind);
    return (m as unknown as { item: EntityMap[K] }).item;
  };
  const plan = async (msg: ClientMessage) => planOf(await g.act(msg, (m) => !!planOf(m)))!;
  const quests = async (msg: ClientMessage) => questsOf(await g.act(msg, (m) => !!questsOf(m)))!;
  const fails = async (cl: Client, msg: ClientMessage) => {
    const m = await cl.act(msg, (x) => x.type === 'error');
    return m.type === 'error' ? m.code : null;
  };
  const step = async (target: PlanStep['target'], text = '') =>
    (await plan({ type: 'plan.add', target, text })).at(-1)!;
  return { gm, adv, alex, g, a, make, plan, quests, fails, step };
}

describe('Ablaufplan', () => {
  it('anlegen, ordnen, abhaken und aufräumen', async () => {
    const { g, plan, step, fails } = await setup();
    const one = await step(null, 'Begrüßung');
    const two = await step(null, 'Rückblick');
    const moved = await plan({ type: 'plan.move', id: two.id, by: -1 });
    expect(moved.map((s) => s.text)).toEqual(['Rückblick', 'Begrüßung']);
    await plan({ type: 'plan.set', id: one.id, done: true });
    expect((await plan({ type: 'plan.clearDone' })).map((s) => s.id)).toEqual([two.id]);
    expect(await plan({ type: 'plan.remove', id: two.id })).toEqual([]);
    expect(await fails(g, { type: 'plan.add', target: null, text: ' ' })).toBe('planStepEmpty');
    const gone = { kind: 'scene', id: 'gibtsnicht' } as const;
    expect(await fails(g, { type: 'plan.add', target: gone, text: '' })).toBe('notFound');
  });

  it('Spieler erfahren nichts vom Plan und dürfen nichts ändern', async () => {
    const { a, adv, alex, step, fails } = await setup();
    const made = await step(null, 'Der Wirt ist der Mörder');
    expect(await fails(a, { type: 'plan.run', id: made.id })).toBe('forbidden');
    expect(await fails(a, { type: 'plan.clearDone' })).toBe('forbidden');
    expect(await fails(a, { type: 'quest.add', title: 'X', text: '', shown: true })).toBe(
      'forbidden',
    );
    const again = await Client.connect(srv.base, adv.id, alex);
    open.push(again);
    expect(again.state.plan).toBeUndefined();
    expect(JSON.stringify([a.messages, again.messages])).not.toContain('Mörder');
  });

  it('deckt Person oder Ort für alle auf', async () => {
    const { a, make, plan, step } = await setup();
    const entry = await make(
      {
        type: 'lore.create',
        kind: 'person',
        name: 'Graf Orlok',
        line: '',
        assetId: null,
        placeId: null,
        day: null,
        gmText: '',
        shown: false,
      },
      'lore',
    );
    const { id } = await step({ kind: 'lore', id: entry.id });
    const told = a.next((m) => m.type === 'upsert' && m.kind === 'lore');
    expect(await plan({ type: 'plan.run', id })).toMatchObject([{ id, done: true }]);
    expect(await told).toMatchObject({ item: { id: entry.id, shown: true } });
  });

  it('startet Szene, Handout, Tabelle und Notiz und hakt ab', async () => {
    const { g, a, make, plan, step } = await setup();
    const scene = await make({ type: 'scene.create', name: 'Krypta' }, 'scene');
    const other = await make({ type: 'scene.create', name: 'Abtei' }, 'scene');
    const handout = await make(
      { type: 'handout.create', title: 'Brief', body: 'Komm!', assetId: null },
      'handout',
    );
    const table = await make(
      { type: 'table.create', name: 'Wetter', rows: ['Regen'] },
      'rollTable',
    );
    const note = await make(
      { type: 'note.create', title: 'Wirt', body: '', sceneId: null },
      'note',
    );
    const targets = [
      { kind: 'scene', id: scene.id },
      { kind: 'scene', id: other.id },
      { kind: 'handout', id: handout.id },
      { kind: 'table', id: table.id },
      { kind: 'note', id: note.id },
    ] as const;
    for (const target of targets) {
      const s = await step(target);
      const after = await plan({ type: 'plan.run', id: s.id });
      expect(after.at(-1)).toEqual({ ...s, done: true });
    }
    await g.settle(g.messages.length);
    expect(g.messages.filter((m) => m.type === 'error')).toEqual([]);
    expect(g.messages.some((m) => m.type === 'tableResult')).toBe(true);
    expect(JSON.stringify(a.messages)).toContain('Abtei');
    expect(JSON.stringify(a.messages)).toContain('Komm!');
  });

  it('Begegnung startet je Klick nur einmal, erst „noch einmal“ setzt sie wieder', async () => {
    const { g, make, step } = await setup();
    const scene = await make({ type: 'scene.create', name: 'Krypta' }, 'scene');
    const group = { entryId: 'srd-m-goblin', count: 2, x: 100, y: 100 };
    const encounter = await make(
      {
        type: 'encounter.create',
        sceneId: scene.id,
        name: 'Überfall',
        groups: [{ ...group, formation: 'line', hidden: true, assetId: null }],
      },
      'encounter',
    );
    const s = await step({ kind: 'encounter', id: encounter.id });
    const fighters = () =>
      g.messages.flatMap((m) => (m.type === 'combat' ? [m.state.combatants.length] : [])).at(-1);
    g.send({ type: 'plan.run', id: s.id });
    g.send({ type: 'plan.run', id: s.id });
    await g.settle(g.messages.length);
    expect(fighters()).toBe(2);
    g.send({ type: 'plan.run', id: s.id, again: true });
    await g.settle(g.messages.length);
    expect(fighters()).toBe(4);
  });

  it('gelöschtes Ziel oder Fehler lässt den Schritt offen', async () => {
    const { g, make, step, fails, plan } = await setup();
    const table = await make({ type: 'table.create', name: 'Leer', rows: [] }, 'rollTable');
    const s = await step({ kind: 'table', id: table.id });
    expect(await fails(g, { type: 'plan.run', id: s.id })).toBe('tableEmpty');
    await g.act({ type: 'table.delete', id: table.id }, (m) => m.type === 'remove');
    expect(await fails(g, { type: 'plan.run', id: s.id })).toBe('notFound');
    expect((await plan({ type: 'plan.move', id: s.id, by: 1 }))[0]!.done).toBe(false);
  });
});

describe('Aufgaben', () => {
  it('verborgene bleiben samt Aktivität geheim, freigegebene stehen im Protokoll', async () => {
    const { g, a, quests } = await setup();
    const since = a.messages.length;
    const [q] = await quests({ type: 'quest.add', title: 'Baron', text: 'Gift', shown: false });
    await quests({ type: 'quest.set', id: q!.id, text: 'Gift im Wein' });
    await g.settle(g.messages.length);
    expect(a.messages.slice(since)).toEqual([]);

    await quests({ type: 'quest.set', id: q!.id, shown: true });
    await quests({ type: 'quest.set', id: q!.id, status: 'done' });
    await g.settle(g.messages.length);
    const seen = a.messages.slice(since);
    expect(seen.map(questsOf).filter(Boolean).at(-1)).toEqual([
      { id: q!.id, title: 'Baron', text: 'Gift im Wein', status: 'done', shown: true },
    ]);
    expect(logs(seen)).toEqual(['logQuestNew', 'logQuestDone']);

    await quests({ type: 'quest.remove', id: q!.id });
    await g.settle(g.messages.length);
    expect(a.messages.map(questsOf).filter(Boolean).at(-1)).toEqual([]);
  });

  it('Verweise auf Verborgenes kommen nicht an und ziehen bei Freigabe nach', async () => {
    const { g, a, adv, alex, make, quests } = await setup();
    const h = await make(
      { type: 'handout.create', title: 'Geheimer Plan', body: '', assetId: null },
      'handout',
    );
    const text = 'Finde den [[Geheimer Plan|Zettel]]';
    await quests({ type: 'quest.add', title: 'Suche', text, shown: true });
    await g.settle(g.messages.length);
    const again = await Client.connect(srv.base, adv.id, alex);
    open.push(again);
    expect(again.state.quests[0]!.text).toBe('Finde den Zettel');
    expect(JSON.stringify([a.messages, again.messages])).not.toContain('Geheimer Plan');
    g.send({ type: 'handout.update', id: h.id, visibility: 'all' });
    await g.settle(g.messages.length);
    expect(a.messages.map(questsOf).filter(Boolean).at(-1)![0]!.text).toBe(text);
  });
});

it('Kopie des Abenteuers behält Plan und Aufgaben mit neuen Zielen', async () => {
  const { gm, adv, make, quests, step } = await setup();
  const scene = await make({ type: 'scene.create', name: 'Krypta' }, 'scene');
  const enc = await make(
    { type: 'encounter.create', sceneId: scene.id, name: 'Überfall' },
    'encounter',
  );
  await step({ kind: 'encounter', id: enc.id }, 'nach der Rast');
  await quests({ type: 'quest.add', title: 'Suche', text: '', shown: true });
  const res = await gm.post(`/api/adventures/${adv.id}/copy`, { name: 'Kopie' });
  expect(res.status).toBeLessThan(300);
  const copy = await Client.connect(srv.base, res.json.adventure.id, gm);
  open.push(copy);
  const target = copy.state.encounters[0]!.id;
  expect(target).not.toBe(enc.id);
  expect(copy.state.plan).toMatchObject([
    { target: { kind: 'encounter', id: target }, text: 'nach der Rast' },
  ]);
  expect(copy.state.quests).toMatchObject([{ title: 'Suche', shown: true }]);
});
