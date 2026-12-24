import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Character, Combat, Message, ServerMessage, Token } from '@vtt/shared';
import { newRegionInput } from '@vtt/shared';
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
const combatOf = (m: ServerMessage): Combat | null => (m.type === 'combat' ? m.state : null);
const msgOf = (m: ServerMessage): Message | null => (m.type === 'message' ? m.item : null);

/** SL + Spieler Alex; Ada (Bewegung 9 m) bei Feld 2, Ork (6 m) direkt daneben bei 3. Raster 1,5 m. Ada am Zug. */
async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm, true);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  open.push(g, a);
  const alexId = a.state.me.playerId!;
  const scene = g.state.scenes.find((s) => s.id === g.state.adventure.activeSceneId)!;
  const cell = scene.gridSize;
  g.send({ type: 'fog.update', sceneId: scene.id, enabled: false });
  await g.settle(g.messages.length);
  const center = (n: number) => (n + 60) * cell + cell / 2;
  const makeToken = async (name: string, cx: number, owner: string | null) =>
    tokOf(
      await g.act(
        {
          type: 'token.create',
          sceneId: scene.id,
          name,
          assetId: null,
          color: '#aa3333',
          x: center(cx),
          y: center(2),
          size: 1,
          hidden: false,
          ownerPlayerId: owner,
        },
        (m) => tokOf(m)?.name === name,
      ),
    )!;
  const makeSheet = async (name: string, owner: string | null, speed: number) => {
    const c = charOf(
      await g.act(
        { type: 'character.create', name, templateId: 'dnd5e', ownerPlayerId: owner },
        (m) => charOf(m)?.name === name,
      ),
    )!;
    await g.act(
      { type: 'character.update', id: c.id, values: { hp: 20, hpMax: 20, ac: 12, speed } },
      (m) => charOf(m)?.id === c.id && charOf(m)!.values['speed'] === speed,
    );
    return c;
  };
  const link = (tok: Token, c: Character) =>
    g.act(
      { type: 'token.update', id: tok.id, characterId: c.id },
      (m) => tokOf(m)?.id === tok.id && tokOf(m)?.characterId === c.id,
    );
  const ada = await makeSheet('Ada', alexId, 9);
  const adaTok = await makeToken('Ada', 2, alexId);
  await link(adaTok, ada);
  const orcSheet = await makeSheet('Ork', null, 6);
  const orc = await makeToken('Ork', 3, null);
  await link(orc, orcSheet);
  await g.act(
    {
      type: 'combat.add',
      entries: [
        { name: 'Ada', tokenId: adaTok.id, characterId: ada.id, hidden: false, initiative: 20 },
        { name: 'Ork', tokenId: orc.id, characterId: orcSheet.id, hidden: false, initiative: 5 },
      ],
    },
    (m) => (combatOf(m)?.combatants.length ?? 0) === 2,
  );
  await g.act({ type: 'combat.start' }, (m) => !!combatOf(m)?.active);
  await a.settle(a.messages.length);
  const move = (c: Client, tok: Token, cx: number, drag?: boolean) =>
    c.act(
      { type: 'token.move', id: tok.id, x: center(cx), y: center(2), ...(drag ? { drag } : {}) },
      (m) => m.type === 'error' || (tokOf(m)?.id === tok.id && tokOf(m)!.x === center(cx)),
    );
  const movedOf = (c: Client, name: string) => {
    const last = [...c.messages].reverse().map(combatOf).find(Boolean)!;
    return last.combatants.find((x) => x.name === name)?.moved ?? 0;
  };
  return { g, a, adaTok, orc, orcSheet, cell, center, move, movedOf, sceneId: scene.id };
}

describe('Bewegung im Kampf', () => {
  it('zählt die Strecke und stoppt Spieler an der Bewegungsrate', async () => {
    const { g, a, adaTok, move, movedOf, center } = await setup();
    expect((await move(a, adaTok, 0)).type).toBe('upsert');
    await a.settle(a.messages.length);
    expect(movedOf(a, 'Ada')).toBe(3);
    // 3 + 6 = 9 m: genau ausgeschöpft.
    await move(a, adaTok, 4);
    await a.settle(a.messages.length);
    expect(movedOf(a, 'Ada')).toBe(9);
    // Weiter geht es nicht; Figur bleibt stehen.
    const since = a.messages.length;
    const err = await move(a, adaTok, 5);
    expect(err.type === 'error' && err.code).toBe('movementExceeded');
    expect(err.type === 'error' && err.params).toEqual({ left: 0 });
    const back = (await a.settle(since)).map(tokOf).filter(Boolean).at(-1)!;
    expect(back.x).toBe(center(4));
    // Spielleitung darf überschreiten.
    expect((await move(g, adaTok, 6)).type).toBe('upsert');
    await g.settle(g.messages.length);
    expect(movedOf(g, 'Ada')).toBe(12);
  });

  it('Steigen kostet Bewegung, stoppt an der Bewegungsrate und provoziert', async () => {
    const { g, a, adaTok, movedOf } = await setup();
    const rise = (elevation: number) =>
      a.act(
        { type: 'token.elevate', id: adaTok.id, elevation },
        (m) => m.type === 'error' || tokOf(m)?.elevation === elevation,
      );
    const since = g.messages.length;
    expect((await rise(4)).type).toBe('upsert');
    const seen = await g.settle(since);
    expect(movedOf(a, 'Ada')).toBe(6);
    expect(seen.map(msgOf).some((m) => m?.i18n?.key === 'logOpportunity')).toBe(true);
    expect(await rise(7)).toMatchObject({ code: 'movementExceeded', params: { left: 3 } });
    expect((await rise(6)).type).toBe('upsert');
  });

  it('viele winzige Höhenschritte sind nicht umsonst', async () => {
    const { a, adaTok, movedOf } = await setup();
    for (const elevation of [0.03, 0.06, 0.09])
      await a.act(
        { type: 'token.elevate', id: adaTok.id, elevation },
        (m) => tokOf(m)?.elevation === elevation,
      );
    await a.settle(a.messages.length);
    expect(movedOf(a, 'Ada')).toBeCloseTo(0.3);
  });

  it('Spurt verdoppelt, liegend halbiert, Zugwechsel setzt zurück', async () => {
    const { g, a, adaTok, move, movedOf } = await setup();
    await g.act(
      { type: 'token.update', id: adaTok.id, conditions: ['prone'] },
      (m) => tokOf(m)?.id === adaTok.id && tokOf(m)!.conditions.includes('prone'),
    );
    await a.settle(a.messages.length);
    // Liegend: 4,5 m. 3 Felder gehen, 4 nicht.
    expect((await move(a, adaTok, -2)).type).toBe('error');
    await a.act({ type: 'combat.dash', on: true }, (m) => !!combatOf(m)?.combatants[0]?.dash);
    expect((await move(a, adaTok, -2)).type).toBe('upsert');
    await a.settle(a.messages.length);
    expect(movedOf(a, 'Ada')).toBe(6);
    await a.act(
      { type: 'combat.next' },
      (m) => combatOf(m)?.combatants[1]?.id === combatOf(m)?.currentId,
    );
    await g.act({ type: 'combat.next' }, (m) => combatOf(m)?.round === 2);
    const c = [...g.messages].reverse().map(combatOf).find(Boolean)!;
    expect(c.combatants[0]).toMatchObject({ moved: 0, dash: false });
  });

  it('Aufstehen kostet die halbe Rate, Gekrochenes zählt doppelt; ohne Rest geht es nicht', async () => {
    const { g, a, adaTok, move, movedOf } = await setup();
    const fall = () =>
      g.act(
        { type: 'token.update', id: adaTok.id, conditions: ['prone'] },
        (m) => tokOf(m)?.id === adaTok.id && tokOf(m)!.conditions.includes('prone'),
      );
    const stand = (c: Client) =>
      c.act(
        { type: 'combat.stand' },
        (m) => m.type === 'error' || (tokOf(m)?.id === adaTok.id && !tokOf(m)!.conditions.length),
      );
    expect(await stand(a)).toMatchObject({ code: 'notProne' });
    await fall();
    await a.settle(a.messages.length);
    // 1,5 m gekrochen (kostet 3 m) + 4,5 m Aufstehen = 7,5 von 9 m.
    expect((await move(a, adaTok, 1)).type).toBe('upsert');
    const since = a.messages.length;
    expect((await stand(a)).type).toBe('upsert');
    const seen = await a.settle(since);
    expect(movedOf(a, 'Ada')).toBe(7.5);
    expect(seen.map(msgOf).some((m) => m?.i18n?.key === 'logStand')).toBe(true);
    await fall();
    await a.settle(a.messages.length);
    expect(await stand(a)).toMatchObject({ code: 'standNoMove' });
    // Spielleitung darf es trotzdem.
    expect((await stand(g)).type).toBe('upsert');
  });

  it('vor dem Sturz Gelaufenes zählt beim Aufstehen nur einmal', async () => {
    const { g, a, adaTok, move, movedOf } = await setup();
    await move(a, adaTok, 0);
    await g.act(
      { type: 'token.update', id: adaTok.id, conditions: ['prone'] },
      (m) => tokOf(m)?.id === adaTok.id && tokOf(m)!.conditions.includes('prone'),
    );
    await a.settle(a.messages.length);
    const up = await a.act(
      { type: 'combat.stand' },
      (m) => m.type === 'error' || (tokOf(m)?.id === adaTok.id && !tokOf(m)!.conditions.length),
    );
    expect(up.type).toBe('upsert');
    await a.settle(a.messages.length);
    expect(movedOf(a, 'Ada')).toBe(7.5);
  });

  it('gepackt: keine Bewegung; Spieler dürfen keinen fremden Spurt setzen', async () => {
    const { g, a, adaTok, move } = await setup();
    await g.act(
      { type: 'token.update', id: adaTok.id, conditions: ['grappled'] },
      (m) => tokOf(m)?.id === adaTok.id && tokOf(m)!.conditions.includes('grappled'),
    );
    await a.settle(a.messages.length);
    const err = await move(a, adaTok, 1);
    expect(err.type === 'error' && err.code).toBe('movementExceeded');
    await a.act(
      { type: 'combat.next' },
      (m) => combatOf(m)?.currentId === combatOf(m)?.combatants[1]?.id,
    );
    const deny = await a.act({ type: 'combat.dash', on: true }, (m) => m.type === 'error');
    expect(deny.type === 'error' && deny.code).toBe('forbidden');
  });

  it('kleine Schritte unter einem halben Feld zählen mit', async () => {
    const { a, adaTok, cell, movedOf } = await setup();
    // Zehn Schritte à 0,4 Feld = 4 Felder = 6 m (kein Schlupfloch durch Runden).
    for (let i = 1; i <= 10; i++) {
      const x = adaTok.x - Math.round(i * 0.4 * cell);
      await a.act(
        { type: 'token.move', id: adaTok.id, x, y: adaTok.y },
        (m) => m.type === 'error' || (tokOf(m)?.id === adaTok.id && tokOf(m)!.x === x),
      );
    }
    await a.settle(a.messages.length);
    expect(movedOf(a, 'Ada')).toBeCloseTo(6, 0);
  });

  it('Ziehen zählt einmal vom Startpunkt', async () => {
    const { a, adaTok, move, movedOf } = await setup();
    await move(a, adaTok, 1, true);
    await move(a, adaTok, 0, true);
    await move(a, adaTok, 1, true);
    await a.settle(a.messages.length);
    expect(movedOf(a, 'Ada')).toBe(0);
    await move(a, adaTok, 0);
    await a.settle(a.messages.length);
    expect(movedOf(a, 'Ada')).toBe(3);
  });

  it('Gelegenheitsangriff: SL bekommt verdeckten Hinweis, Spieler nicht', async () => {
    const { g, a, adaTok, orc, move } = await setup();
    const gSince = g.messages.length;
    const aSince = a.messages.length;
    await move(a, adaTok, 0);
    const gm = (await g.settle(gSince)).map(msgOf).filter(Boolean);
    const hint = gm.find((m) => m!.i18n?.key === 'logOpportunity')!;
    expect(hint.hidden).toBe(true);
    expect(hint.i18n!.params).toMatchObject({ attackerId: orc.id, targetId: adaTok.id });
    const pl = (await a.settle(aSince)).map(msgOf).filter(Boolean);
    expect(pl.some((m) => m!.i18n?.key === 'logOpportunity')).toBe(false);
  });

  it('kein Hinweis, wenn die Figur in Reichweite bleibt oder kampfunfähig ist', async () => {
    const { g, a, adaTok, orc, move } = await setup();
    const gSince = g.messages.length;
    // Von 2 auf 4: am Ork (3) vorbei, bleibt daneben.
    await move(a, adaTok, 4);
    await move(a, adaTok, 2);
    await g.act(
      { type: 'token.update', id: orc.id, conditions: ['stunned'] },
      (m) => tokOf(m)?.id === orc.id && tokOf(m)!.conditions.includes('stunned'),
    );
    await move(a, adaTok, 0);
    const gm = (await g.settle(gSince)).map(msgOf).filter(Boolean);
    expect(gm.some((m) => m!.i18n?.key === 'logOpportunity')).toBe(false);
  });

  it('Gelegenheitsangriff: auch im Vorbeigehen, je Paar einmal pro Zug, mit Zug-Kennung', async () => {
    const { g, a, adaTok, orc, move } = await setup();
    const gSince = g.messages.length;
    // Von 2 auf 5: am Ork (3) vorbei, danach außer Reichweite.
    await move(a, adaTok, 5);
    await move(a, adaTok, 4);
    await move(a, adaTok, 6);
    const hints = (await g.settle(gSince))
      .map(msgOf)
      .filter((m) => m?.i18n?.key === 'logOpportunity');
    expect(hints).toHaveLength(1);
    expect(hints[0]!.i18n!.params).toMatchObject({ attackerId: orc.id, turn: expect.any(String) });
  });

  it('kein Gelegenheitsangriff-Hinweis, wenn die Reaktion verbraucht ist', async () => {
    const { g, a, adaTok, move } = await setup();
    const c = [...g.messages].reverse().map(combatOf).find(Boolean)!;
    const orcC = c.combatants.find((x) => x.name === 'Ork')!;
    await g.act(
      { type: 'combat.economy', id: orcC.id, slot: 'reaction', used: true },
      (m) => !!combatOf(m)?.combatants.find((x) => x.id === orcC.id)?.reaction,
    );
    const gSince = g.messages.length;
    await move(a, adaTok, 0);
    const gm = (await g.settle(gSince)).map(msgOf).filter(Boolean);
    expect(gm.some((m) => m!.i18n?.key === 'logOpportunity')).toBe(false);
  });

  /** Bogen des Orks mit Angriffen dieser Reichweiten; liefert die verlassenen Reichweiten je Hinweis. */
  async function withReach(s: Awaited<ReturnType<typeof setup>>, reaches: number[]) {
    await s.g.act(
      {
        type: 'character.update',
        id: s.orcSheet.id,
        quickRolls: reaches.map((melee) => ({
          label: `Hieb ${melee}`,
          expression: 'd20+4',
          range: { melee },
        })),
      },
      (m) => charOf(m)?.id === s.orcSheet.id && charOf(m)!.quickRolls.length === reaches.length,
    );
    const since = s.g.messages.length;
    return async () =>
      (await s.g.settle(since))
        .map(msgOf)
        .filter((m) => m?.i18n?.key === 'logOpportunity')
        .map((m) => m!.i18n!.params!['reaches']);
  }

  it('Gelegenheitsangriff mit 3 m: erst beim Verlassen der 3 m', async () => {
    const s = await setup();
    const hints = await withReach(s, [3]);
    await s.move(s.a, s.adaTok, 1);
    expect(await hints()).toEqual([]);
    await s.move(s.a, s.adaTok, 0);
    expect(await hints()).toEqual(['3']);
  });

  it('Gelegenheitsangriff: jede Reichweite zählt für sich', async () => {
    const s = await setup();
    const hints = await withReach(s, [1.5, 3]);
    await s.move(s.a, s.adaTok, 1);
    await s.move(s.a, s.adaTok, 0);
    expect(await hints()).toEqual(['1.5', '3']);
  });

  it('Gelegenheitsangriff: beide Reichweiten auf einmal verlassen = ein Hinweis', async () => {
    const s = await setup();
    const hints = await withReach(s, [1.5, 3]);
    await s.move(s.a, s.adaTok, 0);
    expect(await hints()).toEqual(['1.5|3']);
  });

  it('kein Gelegenheitsangriff durch eine Wand', async () => {
    const s = await setup();
    const hints = await withReach(s, [3]);
    // Wand zwischen Feld 1 und 2: Ada steht nach dem ersten Schritt dahinter, noch keine 3 m weg.
    const x = 62 * s.cell;
    await s.g.act(
      { type: 'walls.update', sceneId: s.sceneId, add: [x, 0, x, 100 * s.cell] },
      (m) => m.type === 'upsert' && m.kind === 'scene',
    );
    await s.move(s.g, s.adaTok, 1);
    await s.move(s.g, s.adaTok, 0);
    expect(await hints()).toEqual([]);
  });

  it('schwieriges Gelände (Region) kostet doppelt', async () => {
    const { g, a, adaTok, move, movedOf, cell, sceneId } = await setup();
    // Feld 0 (Rasterspalte 60) ist schwierig.
    const [x0, x1] = [60 * cell, 61 * cell];
    const points = [x0, 0, x1, 0, x1, 100 * cell, x0, 100 * cell];
    await g.act(
      {
        type: 'region.save',
        sceneId,
        region: { ...newRegionInput(points, 'Geröll') },
      },
      (m) => m.type === 'upsert' && m.kind === 'scene',
    );
    await a.settle(a.messages.length);
    // Ada von Feld 2 nach 1: frei → 1,5 m.
    await move(a, adaTok, 1);
    await a.settle(a.messages.length);
    expect(movedOf(a, 'Ada')).toBe(1.5);
    // Feld 1 → 0: Feld 0 ist schwierig → 3 m.
    await move(a, adaTok, 0);
    await a.settle(a.messages.length);
    expect(movedOf(a, 'Ada')).toBe(4.5);
  });
});

describe('Wegpunkte und Zurücknehmen', () => {
  const pathOf = (m: ServerMessage) => (m.type === 'tokenPath' ? m : null);

  it('Wegpunkte: Kosten je Teilstrecke, Pfad an alle, die die Figur sehen', async () => {
    const { g, a, adaTok, center, movedOf } = await setup();
    const gSince = g.messages.length;
    // Feld 2 → (2|4) → (1|2): 2 + 2 Felder = 6 m statt 1,5 m Luftlinie.
    const wp = { x: center(2), y: center(4) };
    await a.act(
      { type: 'token.move', id: adaTok.id, x: center(1), y: center(2), path: [wp] },
      (m) => tokOf(m)?.id === adaTok.id && tokOf(m)!.x === center(1),
    );
    await a.settle(a.messages.length);
    expect(movedOf(a, 'Ada')).toBe(6);
    const seen = (await g.settle(gSince)).map(pathOf).find(Boolean)!;
    expect(seen).toMatchObject({ id: adaTok.id, undo: false });
    expect(seen.points).toEqual([{ x: adaTok.x, y: adaTok.y }, wp, { x: center(1), y: center(2) }]);
    // Über das Limit (9 m) per Umweg: abgelehnt.
    const err = await a.act(
      {
        type: 'token.move',
        id: adaTok.id,
        x: center(1),
        y: center(2),
        path: [{ x: center(1), y: center(5) }],
      },
      (m) => m.type === 'error',
    );
    expect(err.type === 'error' && err.code).toBe('movementExceeded');
  });

  it('zurücknehmen: Figur zurück, Strecke gutgeschrieben, Zugwechsel sperrt Spieler, SL immer', async () => {
    const { g, a, adaTok, move, movedOf, center } = await setup();
    await move(a, adaTok, 0);
    await move(a, adaTok, -1);
    await a.settle(a.messages.length);
    expect(movedOf(a, 'Ada')).toBe(4.5);
    const back = await a.act({ type: 'token.undoMove', id: adaTok.id }, (m) => !!pathOf(m));
    expect(pathOf(back)).toMatchObject({
      undo: true,
      points: [
        { x: center(-1), y: center(2) },
        { x: center(0), y: center(2) },
      ],
    });
    await a.settle(a.messages.length);
    expect(movedOf(a, 'Ada')).toBe(3);
    // Zugwechsel: Spieler darf nicht mehr, SL schon.
    await a.act(
      { type: 'combat.next' },
      (m) => combatOf(m)?.currentId === combatOf(m)?.combatants[1]?.id,
    );
    const denied = await a.act(
      { type: 'token.undoMove', id: adaTok.id },
      (m) => m.type === 'error',
    );
    expect(denied.type === 'error' && denied.code).toBe('nothingToUndo');
    await g.act(
      { type: 'token.undoMove', id: adaTok.id },
      (m) => tokOf(m)?.id === adaTok.id && tokOf(m)!.x === adaTok.x,
    );
    const none = await g.act({ type: 'token.undoMove', id: adaTok.id }, (m) => m.type === 'error');
    expect(none.type === 'error' && none.code).toBe('nothingToUndo');
  });

  it('Spieler: fremde Figur nicht zurücknehmen; Wegpunkt durch eine Wand abgelehnt', async () => {
    const { g, a, adaTok, orc, center } = await setup();
    await g.act(
      { type: 'token.move', id: orc.id, x: center(4), y: center(2) },
      (m) => tokOf(m)?.id === orc.id && tokOf(m)!.x === center(4),
    );
    const deny = await a.act({ type: 'token.undoMove', id: orc.id }, (m) => m.type === 'error');
    expect(deny.type === 'error' && deny.code).toBe('forbidden');
    // Versteckte Figur: Spieler bekommen ihren Pfad nicht.
    await g.act(
      { type: 'token.update', id: orc.id, hidden: true },
      (m) => tokOf(m)?.id === orc.id && tokOf(m)!.hidden,
    );
    const aSince = a.messages.length;
    await g.act(
      {
        type: 'token.move',
        id: orc.id,
        x: center(6),
        y: center(2),
        path: [{ x: center(5), y: center(4) }],
      },
      (m) => tokOf(m)?.id === orc.id && tokOf(m)!.x === center(6),
    );
    expect((await a.settle(aSince)).some((m) => pathOf(m)?.id === orc.id)).toBe(false);
    // Wand quer über Zeile 3: Weg über (2|4) zurück nach (1|2) kreuzt sie zweimal.
    const sceneId = g.state.adventure.activeSceneId!;
    const wy = center(3);
    await g.act(
      { type: 'walls.update', sceneId, add: [center(-5), wy, center(5), wy] },
      (m) => m.type === 'upsert' && m.kind === 'scene',
    );
    await a.settle(a.messages.length);
    const err = await a.act(
      {
        type: 'token.move',
        id: adaTok.id,
        x: center(1),
        y: center(2),
        path: [{ x: center(2), y: center(4) }],
      },
      (m) => m.type === 'error',
    );
    expect(err.type === 'error' && err.code).toBe('blockedByWall');
  });
});
