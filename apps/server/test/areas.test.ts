import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { newRegionInput } from '@vtt/shared';
import type {
  Character,
  ClientMessage,
  Message,
  Scene,
  ServerMessage,
  SpellArea,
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
const sceneOf = (m: ServerMessage): Scene | null =>
  m.type === 'upsert' && m.kind === 'scene' ? (m.item as Scene) : null;
const charOf = (m: ServerMessage): Character | null =>
  m.type === 'upsert' && m.kind === 'character' ? (m.item as Character) : null;
const msgOf = (m: ServerMessage): Message | null => (m.type === 'message' ? m.item : null);
const areaMsg = (m: ServerMessage) => msgOf(m)?.i18n?.key === 'logArea';

type Cast = Extract<ClientMessage, { type: 'area.cast' }>;

const ability = (name: string) => ({
  kind: 'ability' as const,
  name,
  qty: 1,
  note: '',
  roll: '',
  uses: null,
  usesMax: null,
});

/** Raster 50 px. Ada (Spielerin, Bogen) bei 100/100, Ork (30 TP) bei 1000/100. */
async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm, true);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  open.push(g, a);
  const sceneId = g.state.adventure.activeSceneId!;
  g.send({ type: 'fog.update', sceneId, enabled: false });
  g.send({ type: 'scene.update', id: sceneId, gridSize: 50, darkness: 0 });
  g.send({ type: 'walls.update', sceneId, clear: true });
  await g.settle(g.messages.length);
  const makeToken = async (name: string, ownerPlayerId: string | null, x: number) =>
    tokOf(
      await g.act(
        {
          type: 'token.create',
          sceneId,
          name,
          assetId: null,
          color: '#aa3333',
          x,
          y: 100,
          size: 1,
          hidden: false,
          ownerPlayerId,
        },
        (m) => tokOf(m)?.name === name,
      ),
    )!;
  const ada = charOf(
    await g.act(
      {
        type: 'character.create',
        name: 'Ada',
        templateId: 'dnd5e',
        ownerPlayerId: a.state.me.playerId!,
      },
      (m) => charOf(m)?.name === 'Ada',
    ),
  )!;
  await g.act(
    {
      type: 'character.update',
      id: ada.id,
      values: { hp: 30, hpMax: 30, cha: 16, spellDc: 40 },
      items: ['Geistige Wächter', 'Netz', 'Aura des Schutzes'].map(ability),
    },
    (m) => charOf(m)?.values['cha'] === 16,
  );
  const adaTok = await makeToken('Ada', a.state.me.playerId!, 100);
  await g.act(
    { type: 'token.update', id: adaTok.id, characterId: ada.id },
    (m) => tokOf(m)?.id === adaTok.id && tokOf(m)?.hp === 30,
  );
  const orc = await makeToken('Ork', null, 1000);
  await g.act(
    { type: 'token.update', id: orc.id, hp: 30, hpMax: 30 },
    (m) => tokOf(m)?.id === orc.id && tokOf(m)?.hp === 30,
  );
  const fight = async () => {
    await g.act(
      {
        type: 'combat.add',
        entries: [
          { name: 'Ada', tokenId: adaTok.id, characterId: ada.id, hidden: false, initiative: 20 },
          { name: 'Ork', tokenId: orc.id, characterId: null, hidden: false, initiative: 5 },
        ],
      },
      (m) => m.type === 'combat',
    );
    await g.act({ type: 'combat.start' }, (m) => m.type === 'combat' && m.state.active);
  };
  const cast = (p: Partial<Cast>): Cast => ({
    type: 'area.cast',
    label: 'Geistige Wächter',
    as: ada.id,
    cells: 3,
    affects: 'foes',
    // SG 40: Rettung misslingt immer.
    effect: { ability: 'wis', dc: 40, half: true, damage: '5', damageType: 'radiant' },
    rounds: 100,
    concentration: true,
    ...p,
  });
  const move = (id: string, x: number) =>
    g.act({ type: 'token.move', id, x, y: 100 }, (m) => tokOf(m)?.id === id && tokOf(m)!.x === x);
  /** Letzter Stand einer Figur bei der SL. */
  const latest = async (id: string) => {
    await g.settle(g.messages.length);
    return g.messages
      .map(tokOf)
      .filter((t) => t?.id === id)
      .at(-1)!;
  };
  const areaLog = () => g.messages.filter(areaMsg).map((m) => msgOf(m)!);
  const sceneAreas = (): SpellArea[] => g.messages.map(sceneOf).filter(Boolean).at(-1)?.areas ?? [];
  return { g, a, ada, adaTok, orc, sceneId, fight, cast, move, latest, areaLog, sceneAreas };
}

const auraOn = (id: string) => (m: ServerMessage) => tokOf(m)?.id === id && !!tokOf(m)!.areas;

describe('Auren und Zauberflächen', () => {
  it('Aura: Gegner nimmt beim Betreten und zu Zugbeginn Schaden, je Zug nur einmal', async () => {
    const { a, g, adaTok, orc, fight, cast, move, latest, areaLog } = await setup();
    await fight();
    const seen = await a.act(cast({}), auraOn(adaTok.id));
    // Spielerin sieht den Ring, aber keine Werte.
    expect(tokOf(seen)!.areas![0]).toMatchObject({ effect: null, castId: '' });

    await move(orc.id, 150);
    expect((await latest(orc.id)).hp).toBe(25);
    // Hinaus und wieder hinein im selben Zug: keine zweite Wirkung.
    await move(orc.id, 1000);
    await move(orc.id, 150);
    expect((await latest(orc.id)).hp).toBe(25);
    // Zug des Orks beginnt in der Aura.
    await g.act({ type: 'combat.next' }, areaMsg);
    expect((await latest(orc.id)).hp).toBe(20);
    // Jede Auslösung ist eine Nachricht (offen, dann gewürfelt).
    expect(new Set(areaLog().map((m) => m.id)).size).toBe(2);
    expect(areaLog()[0]!.save).toMatchObject({ auto: true });
  });

  it('Aura wandert mit und endet mit der Konzentration', async () => {
    const { a, g, ada, adaTok, orc, fight, cast, move, latest } = await setup();
    await fight();
    await a.act(cast({}), auraOn(adaTok.id));
    // Aura zieht über den Ork: wirkt erst, wenn sein Zug beginnt.
    await move(adaTok.id, 950);
    expect((await latest(orc.id)).hp).toBe(30);
    await g.act({ type: 'combat.next' }, areaMsg);
    expect((await latest(orc.id)).hp).toBe(25);
    await g.act(
      { type: 'character.update', id: ada.id, conditions: [] },
      (m) => tokOf(m)?.id === adaTok.id && !tokOf(m)!.areas,
    );
  });

  it('Fläche: Zustand hängt an der Konzentration, Beenden räumt beides weg', async () => {
    const { a, orc, cast, move, latest, sceneAreas } = await setup();
    await a.act(
      cast({
        label: 'Netz',
        at: { x: 500, y: 100 },
        cells: 2,
        affects: 'all',
        difficult: true,
        effect: { ability: 'dex', dc: 40, half: false, condition: 'restrained' },
      }),
      (m) => !!sceneOf(m)?.areas?.length,
    );
    await move(orc.id, 500);
    expect((await latest(orc.id)).conditions).toContain('restrained');
    await a.act(
      { type: 'area.remove', id: sceneAreas()[0]!.id },
      (m) => sceneOf(m)?.areas?.length === 0,
    );
    const after = await latest(orc.id);
    expect(after.conditions).not.toContain('restrained');
  });

  it('Linie: trifft beim Durchqueren, nicht daneben; Spieler sehen Form und Richtung', async () => {
    const { a, orc, cast, move, latest } = await setup();
    const wall = (y: number) =>
      cast({
        label: 'Netz',
        at: { x: 500, y },
        shape: 'line',
        angle: 90,
        cells: 6,
        affects: 'all',
        effect: { ability: 'dex', dc: 40, half: true, damage: '5', damageType: 'fire' },
      });
    // Unterhalb des Wegs: kein Treffer, obwohl der Umkreis den Weg berührt.
    await a.act(wall(175), (m) => !!sceneOf(m)?.areas?.length);
    await move(orc.id, 300);
    expect((await latest(orc.id)).hp).toBe(30);
    const seen = await a.act(wall(25), (m) => sceneOf(m)?.areas?.[0]?.y === 25);
    expect(sceneOf(seen)!.areas).toEqual([
      expect.objectContaining({ shape: 'line', angle: 90, width: 1, effect: null }),
    ]);
    await move(orc.id, 1000);
    expect((await latest(orc.id)).hp).toBe(25);
  });

  it('Auren bleiben Kreise, auch wenn eine Form mitkommt', async () => {
    const { a, adaTok, cast } = await setup();
    const seen = await a.act(cast({ shape: 'line', angle: 45, width: 2 }), auraOn(adaTok.id));
    expect(tokOf(seen)!.areas![0]).not.toHaveProperty('shape');
    expect(tokOf(seen)!.areas![0]).not.toHaveProperty('width');
  });

  it('Höhe zählt: hoch darüber kein Treffer, beim Sinken hinein oder hindurch schon', async () => {
    const { a, g, adaTok, orc, cast, move, latest } = await setup();
    const elevate = (id: string, elevation: number) =>
      g.act({ type: 'token.elevate', id, elevation }, (m) => tokOf(m)?.elevation === elevation);
    await a.act(cast({}), auraOn(adaTok.id));
    await elevate(orc.id, 12);
    await move(orc.id, 150);
    expect((await latest(orc.id)).hp).toBe(30);
    await elevate(orc.id, 1);
    expect((await latest(orc.id)).hp).toBe(25);
    await elevate(orc.id, 12);
    expect((await latest(orc.id)).hp).toBe(25);
    // Durch die Aura hindurch bis tief darunter.
    await elevate(orc.id, -12);
    expect((await latest(orc.id)).hp).toBe(20);
  });

  it('Gruppenbewegung löst Flächen aus; kopierte Figur nimmt die Aura nicht mit', async () => {
    const { g, a, ada, adaTok, orc, sceneId, cast, latest } = await setup();
    await g.act(
      cast({ label: 'Wolke des Todes', as: orc.id, at: { x: 500, y: 100 }, affects: 'all' }),
      (m) => !!sceneOf(m)?.areas?.length,
    );
    const hit = g.next(areaMsg);
    g.send({ type: 'token.moveMany', moves: [{ id: orc.id, x: 500, y: 100 }] });
    await hit;
    expect((await latest(orc.id)).hp).toBe(25);

    await a.act(cast({ as: ada.id }), (m) => !!tokOf(m)?.areas?.length);
    const copy = await g.act(
      { type: 'token.paste', sceneId, copies: [{ id: adaTok.id, x: 100, y: 400 }] },
      (m) => !!tokOf(m) && tokOf(m)!.id !== adaTok.id,
    );
    expect(tokOf(copy)!.areas ?? []).toEqual([]);
  });

  it('Spielerfigur würfelt selbst; Schaden zieht der Server danach ab', async () => {
    const { a, g, adaTok, orc, cast, latest } = await setup();
    await g.act(
      cast({ label: 'Wolke des Todes', as: orc.id, at: { x: 500, y: 100 }, affects: 'all' }),
      (m) => !!sceneOf(m)?.areas?.length,
    );
    const pending = await a.act({ type: 'token.move', id: adaTok.id, x: 500, y: 100 }, areaMsg);
    expect(msgOf(pending)!.save!.targets[0]!.outcome).toBe('pending');
    expect((await latest(adaTok.id)).hp).toBe(30);
    a.send({ type: 'save.roll', messageId: msgOf(pending)!.id, tokenIds: [adaTok.id] });
    await a.next((m) => tokOf(m)?.id === adaTok.id && tokOf(m)!.hp === 25);
  });

  it('verdeckte Fläche bleibt SL-Wissen; Spieler beenden nur eigene', async () => {
    const { a, g, orc, cast, sceneAreas } = await setup();
    const secret = cast({ label: 'Geheimgift', as: orc.id, at: { x: 500, y: 100 }, hidden: true });
    await g.act(secret, (m) => !!sceneOf(m)?.areas?.length);
    await a.settle(a.messages.length);
    expect(JSON.stringify(a.messages)).not.toContain('Geheimgift');
    const err = await a.act(
      { type: 'area.remove', id: sceneAreas()[0]!.id },
      (m) => m.type === 'error',
    );
    expect(err.type === 'error' && err.code).toBe('notFound');
    // Fähigkeit steht nicht im Bogen: abgelehnt.
    const unknown = await a.act(cast({ label: 'Erfunden' }), (m) => m.type === 'error');
    expect(unknown.type === 'error' && unknown.code).toBe('forbidden');
    // Fremder Wirker: abgelehnt.
    const denied = await a.act(cast({ as: orc.id }), (m) => m.type === 'error');
    expect(denied.type).toBe('error');
  });

  it('fremde Fläche im Nebel sehen Spieler erst nach dem Aufdecken', async () => {
    const { a, g, orc, sceneId, cast } = await setup();
    await g.act(
      { type: 'fog.update', sceneId, enabled: true, reset: 'hide' },
      (m) => !!sceneOf(m)?.fog.enabled,
    );
    await g.act(
      cast({ label: 'Nebelgift', as: orc.id, at: { x: 500, y: 100 } }),
      (m) => !!sceneOf(m)?.areas?.length,
    );
    await a.settle(a.messages.length);
    const zones = () => a.messages.map(sceneOf).filter(Boolean).at(-1)?.areas ?? [];
    expect(zones()).toEqual([]);
    g.send({ type: 'fog.update', sceneId, enabled: false });
    await a.next((m) => sceneOf(m)?.areas?.[0]?.name === 'Nebelgift');
  });

  it('zwei Netze zugleich: beide Kampfeffekte bleiben', async () => {
    const { g, orc, adaTok, fight, cast, move } = await setup();
    await fight();
    for (const [label, as] of [
      ['Netz A', orc.id],
      ['Netz B', adaTok.id],
    ] as const)
      await g.act(
        cast({
          label,
          as,
          at: { x: 500, y: 100 },
          affects: 'all',
          concentration: undefined,
          effect: { ability: 'dex', dc: 40, half: false, condition: 'restrained', rounds: 5 },
        }),
        (m) => !!sceneOf(m)?.areas?.some((x) => x.name === label),
      );
    await move(orc.id, 500);
    await g.settle(g.messages.length);
    const combat = g.messages.filter((m) => m.type === 'combat').at(-1)!;
    const effects = combat.state.combatants.find((c) => c.tokenId === orc.id)!.effects;
    expect(effects.map((e) => e.name).sort()).toEqual(['Netz A', 'Netz B']);
  });

  it('Dauer zählt zu Beginn des Wirker-Zugs und läuft ab', async () => {
    const { a, g, adaTok, fight, cast } = await setup();
    await fight();
    await a.act(cast({ rounds: 1 }), auraOn(adaTok.id));
    g.send({ type: 'combat.next' });
    await g.act({ type: 'combat.next' }, (m) => tokOf(m)?.id === adaTok.id && !tokOf(m)!.areas);
  });

  it('Aura des Schutzes: CH-Modifikator auf Rettungswürfe des Trägers', async () => {
    const { a, g, adaTok, orc, cast } = await setup();
    await a.act(
      cast({
        label: 'Aura des Schutzes',
        cells: 2,
        affects: 'allies',
        protect: true,
        effect: null,
        rounds: null,
        concentration: undefined,
      }),
      auraOn(adaTok.id),
    );
    const sent = msgOf(
      await g.act(
        {
          type: 'spell.cast',
          label: 'Test',
          as: orc.id,
          targetIds: [adaTok.id],
          ability: 'dex',
          dc: 10,
          half: false,
        },
        (m) => !!msgOf(m)?.save,
      ),
    )!;
    const rolled = msgOf(
      await a.act(
        { type: 'save.roll', messageId: sent.id, tokenIds: [adaTok.id] },
        (m) => msgOf(m)?.save?.targets[0]?.outcome !== 'pending' && !!msgOf(m)?.save,
      ),
    )!;
    expect(rolled.save!.targets[0]!.roll!.expression).toContain('+3');
  });

  it('Rückgängig setzt nur die Stelle zurück, nicht den Schaden', async () => {
    const { a, g, adaTok, orc, cast, move, latest } = await setup();
    await a.act(cast({}), auraOn(adaTok.id));
    await move(orc.id, 150);
    expect((await latest(orc.id)).hp).toBe(25);
    await g.act({ type: 'history.undo' }, (m) => tokOf(m)?.id === orc.id && tokOf(m)!.x === 1000);
    expect((await latest(orc.id)).hp).toBe(25);
  });

  it.each([
    ['an der alten Stelle des Wegs trifft nicht', { x: 500, y: 100 }, 30],
    ['am Treppenende trifft', { x: 1500, y: 600 }, 25],
  ])('Treppe: Aura auf dem anderen Stockwerk %s', async (_name, at, hp) => {
    const { g, orc, sceneId, cast, latest } = await setup();
    const og = sceneOf(
      await g.act(
        { type: 'floor.add', sceneId, where: 'above', name: 'Oben' },
        (m) => sceneOf(m)?.name === 'Oben',
      ),
    )!;
    const square = (x: number, y: number) =>
      newRegionInput([x - 50, y - 50, x + 50, y - 50, x + 50, y + 50, x - 50, y + 50], 'Treppe');
    const saved = await g.act(
      { type: 'region.save', sceneId: og.id, region: square(1500, 600) },
      (m) => sceneOf(m)?.id === og.id,
    );
    const targetId = sceneOf(saved)!.regions.at(-1)!.id;
    await g.act(
      {
        type: 'region.save',
        sceneId,
        region: { ...square(300, 100), effect: 'teleport', targetId },
      },
      (m) => sceneOf(m)?.id === sceneId,
    );
    const ghost = tokOf(
      await g.act(
        {
          type: 'token.create',
          sceneId: og.id,
          name: 'Geist',
          assetId: null,
          color: '#aa3333',
          ...at,
          size: 1,
          hidden: false,
          ownerPlayerId: null,
        },
        (m) => tokOf(m)?.name === 'Geist',
      ),
    )!;
    await g.act(cast({ as: ghost.id, affects: 'all' }), auraOn(ghost.id));
    g.send({ type: 'token.move', id: orc.id, x: 300, y: 100 });
    expect(await latest(orc.id)).toMatchObject({ sceneId: og.id, hp });
  });
});
