import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  DAY,
  type Calendar,
  type CalendarEvent,
  type Message,
  type ServerMessage,
} from '@vtt/shared';
import { adventureJson } from '../src/exporter';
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

const calendar: Calendar = {
  months: [
    { name: 'Frost', days: 3 },
    { name: 'Glut', days: 30 },
  ],
  weekdays: ['Eins', 'Zwei'],
  leap: null,
  moons: [{ name: 'Silber', cycle: 28, age: 0 }],
  start: { year: 700, month: 0, day: 1, weekday: 0 },
  suffix: 'n. F.',
};
const fest: Omit<CalendarEvent, 'id'> = {
  day: 4,
  title: 'Glutfest',
  text: 'Markt',
  yearly: true,
  shown: true,
};
const calOf = (m: ServerMessage) => (m.type === 'calendar' ? m : null);
const msgOf = (m: ServerMessage): Message | null => (m.type === 'message' ? m.item : null);

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm, false);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const connect = async (who: typeof gm) => {
    const c = await Client.connect(srv.base, adv.id, who);
    open.push(c);
    return c;
  };
  const g = await connect(gm);
  return { g, a: await connect(alex), again: () => connect(alex), gm, adv };
}

async function fill(g: Client) {
  await g.act({ type: 'calendar.set', calendar }, (m) => !!calOf(m)?.state?.calendar);
  for (const event of [fest, { ...fest, title: 'Überfall', shown: false }])
    await g.act({ type: 'calendar.saveEvent', event }, (m) => !!calOf(m));
}

describe('Kalender der Spielwelt', () => {
  it('Spieler sehen ihn erst mit der Spielzeit und nie verdeckte Einträge', async () => {
    const { g, a, again } = await setup();
    expect(g.state.calendar).toEqual({ calendar: null, events: [] });
    const since = a.messages.length;
    await fill(g);
    expect((await a.settle(since)).filter((m) => calOf(m)?.state)).toEqual([]);

    const seen = a.next((m) => !!calOf(m)?.state);
    g.send({ type: 'time.show', shown: true });
    expect(calOf(await seen)!.state!.events.map((e) => e.title)).toEqual(['Glutfest']);
    expect((await again()).state.calendar!.events.map((e) => e.title)).toEqual(['Glutfest']);

    const gone = a.next((m) => !!calOf(m) && calOf(m)!.state === null);
    g.send({ type: 'time.show', shown: false });
    await gone;
    expect((await again()).state.calendar).toBeNull();
  });

  it('Vorstellen nennt das Datum und meldet erreichte Einträge, verdeckte nur der SL', async () => {
    const { g, a } = await setup();
    await fill(g);
    await g.act({ type: 'time.show', shown: true }, (m) => !!calOf(m));
    const since = a.messages.length;
    const date = g.next((m) => msgOf(m)?.i18n?.key === 'logTimeDaysDate');
    const secret = g.next((m) => msgOf(m)?.i18n?.params['titles'] === 'Überfall');
    g.send({ type: 'time.advance', seconds: 3 * DAY });
    const log = msgOf(await date)!;
    expect(log.text).toBe('Es vergehen 3 Tag(e) – jetzt 1. Glut 700 n. F., 08:00.');
    expect(log.i18n!.params).toMatchObject({ day: 1, month: 'Glut', year: '700 n. F.' });
    expect(msgOf(await secret)!.hidden).toBe(true);
    const titles = (await a.settle(since)).map((m) => msgOf(m)?.i18n?.params['titles']);
    expect(titles.filter(Boolean)).toEqual(['Glutfest']);
  });

  it('Einträge ändern und löschen; Unbekanntes und Spieler werden abgewiesen', async () => {
    const { g, a } = await setup();
    await fill(g);
    const added = await g.act({ type: 'calendar.saveEvent', event: fest }, (m) => !!calOf(m));
    const { id } = calOf(added)!.state!.events[2]!;
    const changed = await g.act(
      { type: 'calendar.saveEvent', id, event: { ...fest, title: 'Neu' } },
      (m) => !!calOf(m),
    );
    expect(calOf(changed)!.state!.events[2]).toEqual({ ...fest, id, title: 'Neu' });
    const less = await g.act({ type: 'calendar.deleteEvent', id }, (m) => !!calOf(m));
    expect(calOf(less)!.state!.events).toHaveLength(2);

    const code = async (c: Client, msg: Parameters<Client['act']>[0]) => {
      const err = await c.act(msg, (m) => m.type === 'error');
      return err.type === 'error' && err.code;
    };
    expect(await code(g, { type: 'calendar.saveEvent', id, event: fest })).toBe('notFound');
    expect(await code(a, { type: 'calendar.set', calendar: null })).toBe('forbidden');
    expect(await code(a, { type: 'calendar.saveEvent', event: fest })).toBe('forbidden');
    expect(await code(a, { type: 'calendar.deleteEvent', id })).toBe('forbidden');
  });

  it('Export und Kopie nehmen Kalender und Einträge mit', async () => {
    const { g, gm, adv } = await setup();
    await fill(g);
    const { calendar: exported } = adventureJson(srv.db, adv.id)!.adventure;
    expect(exported!.events).toHaveLength(2);
    const copy = await gm.post(`/api/adventures/${adv.id}/copy`, { name: 'Kopie' });
    const id = copy.json.adventure.id as string;
    expect(adventureJson(srv.db, id)!.adventure.calendar).toEqual(exported);
  });
});
