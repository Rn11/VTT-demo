import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { dateOfDay, moonPhase, weekdayOf, parseSkillLines, type ServerMessage } from '@vtt/shared';
import { starterData } from '../src/starter';
import { Client, joinPlayer, setupGm, startServer, type Agent, type Server } from './helpers';

const NAME = 'Die Glocke unter dem Watt';
const msgOf = (m: ServerMessage) => (m.type === 'message' ? m.item : null);

describe.each(['de', 'en'] as const)('Ermittler und Werkzeuge der Spielleitung (%s)', (lang) => {
  const { data } = starterData('bell', lang);
  const heroes = data.characters.filter((c) => c.id.startsWith('hero-'));

  it('vier spielbare Ermittler mit Stabilität, Glück, Waffe und Porträt', () => {
    expect(heroes).toHaveLength(4);
    for (const c of heroes) {
      expect(c.templateId).toBe('coc7');
      expect(Number(c.values['san'])).toBe(c.values['pow']);
      expect(Number(c.values['luck'])).toBeGreaterThanOrEqual(40);
      expect(Number(c.values['hp'])).toBeGreaterThan(8);
      expect(parseSkillLines(c.values['otherSkills']).length).toBeGreaterThan(3);
      expect(c.items.some((it) => it.roll)).toBe(true);
      expect(c.portrait).toBeDefined();
    }
  });

  it('Alter wirkt: der Gelehrte ist langsamer und schwächer als seine Grundwerte', () => {
    const v = heroes.find((c) => c.id === 'hero-scholar')!.values;
    expect(v).toMatchObject({ age: 47, app: 45, mov: 6 });
    expect(Number(v['str']) + Number(v['con']) + Number(v['dex'])).toBe(135);
  });

  it('Makroleiste ist voll belegt, vier Plätze würfeln Stabilität', () => {
    expect(data.macros).toHaveLength(10);
    expect(data.macros.every(Boolean)).toBe(true);
    const sanity = data.macros.filter((m) => m?.kind === 'request' && m.sanity);
    expect(sanity).toHaveLength(4);
  });

  it('Der Abend beginnt am Freitag, 19. November 1926, kurz vor Vollmond', () => {
    const c = data.adventure.calendar!.calendar!;
    expect(dateOfDay(c, 1)).toMatchObject({ year: 1926, month: 10, day: 19 });
    expect(c.weekdays[weekdayOf(c, 1)]).toBe(lang === 'de' ? 'Freitag' : 'Friday');
    expect(moonPhase(c.moons[0]!, 1)).toBe(4);
  });
});

describe('„Die Glocke unter dem Watt“ am Tisch', () => {
  let srv: Server;
  let gm: Agent;
  let original: string;
  const open: Client[] = [];
  beforeAll(async () => {
    srv = await startServer();
    gm = await setupGm(srv.base);
    const res = await gm.post('/api/adventures/starter', { key: 'bell', lang: 'de' });
    expect(res.status).toBe(200);
    original = res.json.adventure.id;
  }, 60_000);
  afterEach(() => open.splice(0).forEach((c) => c.close()));
  afterAll(() => srv.close());

  const connect = async (advId: string, agent: Agent) => {
    const c = await Client.connect(srv.base, advId, agent);
    open.push(c);
    return c;
  };
  async function table() {
    const res = await gm.post(`/api/adventures/${original}/copy`, { name: NAME });
    const adv = res.json.adventure as { id: string; inviteToken: string };
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    return { adv, g: await connect(adv.id, gm), a: await connect(adv.id, alex) };
  }

  it('unbekanntes Abenteuer wird abgelehnt', async () => {
    const { raw } = await gm.post('/api/adventures/starter', { key: 'nichts', lang: 'de' });
    expect(raw.status).toBe(400);
  });

  it('SL bekommt alles, Spieler erfahren nichts Verborgenes', async () => {
    const { g, a } = await table();
    expect(g.state.scenes).toHaveLength(3);
    expect(g.state.encounters).toHaveLength(2);
    expect(g.state.plan).toHaveLength(15);
    expect(g.state.compendium.map((e) => e.name).toSorted()).toEqual(['Ertrunkener', 'Küster']);
    const pictured = [
      ...g.state.scenes.map((s) => s.mapAssetId),
      ...g.state.tokens.map((t) => t.assetId),
    ];
    expect(pictured.every((id) => g.state.assets.some((x) => x.id === id))).toBe(true);
    const secret =
      /Horcher|Petersen|Ertrunken|Klöppel|Wiebke Thomsen|Flinte|Brief an Jan|Gerüchte|Gruft/;
    expect(JSON.stringify(a.state)).not.toMatch(secret);
  });

  it('die Treppe zur Gruft bleibt Spielern verborgen und führt trotzdem hinab', async () => {
    const { g, a } = await table();
    const [chapel, crypt] = ['Die Kapelle am Deich', 'Die Gruft unter der Kapelle'].map((name) =>
      g.state.scenes.find((s) => s.name === name)!,
    );
    const steps = chapel!.regions.find((r) => r.name === 'Treppe hinab')!;
    const shown = a.next((m) => m.type === 'snapshot' || JSON.stringify(m).includes(chapel!.id));
    g.send({ type: 'scene.activate', id: chapel!.id });
    expect(JSON.stringify(await shown)).not.toContain(steps.id);

    const [x, y] = [16.5 * chapel!.gridSize, 5.5 * chapel!.gridSize];
    const made = await g.act(
      {
        type: 'token.create',
        ...{ sceneId: chapel!.id, name: 'Alma', assetId: null, color: '#ffffff', size: 1 },
        ...{ x, y: y + chapel!.gridSize, hidden: false, ownerPlayerId: null },
      },
      (m) => m.type === 'upsert' && m.kind === 'token' && m.item.name === 'Alma',
    );
    if (made.type !== 'upsert' || made.kind !== 'token') throw new Error('keine Figur');
    const { id } = made.item;
    await g.act(
      { type: 'token.move', id, x, y },
      (m) =>
        m.type === 'upsert' &&
        m.kind === 'token' &&
        m.item.id === id &&
        m.item.sceneId === crypt!.id,
    );
  });

  it('Stabilitätswurf aus der Makroleiste geht an den zugewiesenen Ermittler', async () => {
    const { g, a } = await table();
    const hero = g.state.characters.find((c) => c.name === 'Dr. Alma Reinke')!;
    await g.act(
      { type: 'character.update', id: hero.id, ownerPlayerId: g.state.players[0]!.id },
      (m) => m.type === 'upsert' && m.kind === 'character' && m.item.id === hero.id,
    );
    const macro = g.state.macros![0]!;
    if (macro.kind !== 'request') throw new Error('kein Makro für Proben');
    const { field, sanity } = macro;
    const sent = msgOf(
      await g.act(
        { type: 'check.request', field, characterIds: [hero.id], ...(sanity ? { sanity } : {}) },
        (m) => !!msgOf(m)?.check,
      ),
    )!;
    const done = msgOf(
      await a.act(
        { type: 'check.roll', messageId: sent.id, characterIds: [hero.id] },
        (m) => msgOf(m)?.id === sent.id && msgOf(m)!.check!.targets[0]!.outcome !== 'pending',
      ),
    )!;
    const target = done.check!.targets[0]!;
    expect(target.sanity!.sanAfter).toBe(70 - target.sanity!.loss);
    expect(target.sanity!.loss).toBeLessThanOrEqual(3);
  });

  it('der Ablaufplan ruft die Ertrunkenen samt Verstärkung in die Gruft', async () => {
    const { adv, g } = await table();
    const step = g.state.plan!.filter((s) => s.target?.kind === 'encounter')[1]!;
    g.send({ type: 'plan.run', id: step.id });
    await g.next((m) => m.type === 'combat' && m.state.active);
    const g2 = await connect(adv.id, gm);
    const drowned = g2.state.tokens.filter((t) => t.name.startsWith('Ertrunkener'));
    expect(drowned).toHaveLength(2);
    expect(drowned.every((t) => t.assetId && t.characterId)).toBe(true);
    expect(g2.state.combat.reinforcements).toHaveLength(1);
  });
});
