import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type {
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
const combatOf = (m: ServerMessage): Combat | null => (m.type === 'combat' ? m.state : null);
const msgOf = (m: ServerMessage): Message | null => (m.type === 'message' ? m.item : null);

const spell = (name: string, level: number): SheetItem => ({
  kind: 'ability',
  name,
  qty: 1,
  note: 'Reaktion',
  roll: '',
  uses: null,
  usesMax: null,
  level,
});

/**
 * SL, Spieler Alex (Magierin Ada: Schild, Gegenzauber) und Bea (ohne Figur);
 * Ork-Magier (Feuerball, Gegenzauber) direkt neben Ada. Kampf läuft, Ada am Zug.
 */
async function setup(orcCell = 3) {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm, true);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const bea = await joinPlayer(srv.base, adv.inviteToken, 'Bea');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  const b = await Client.connect(srv.base, adv.id, bea);
  open.push(g, a, b);
  const alexId = a.state.me.playerId!;
  const scene = g.state.scenes.find((s) => s.id === g.state.adventure.activeSceneId)!;
  const cell = scene.gridSize;
  g.send({ type: 'fog.update', sceneId: scene.id, enabled: false });
  await g.settle(g.messages.length);
  const center = (n: number) => (n + 60) * cell + cell / 2;
  const makeSheet = async (name: string, owner: string | null, values: Character['values']) => {
    const c = charOf(
      await g.act(
        { type: 'character.create', name, templateId: 'dnd5e', ownerPlayerId: owner },
        (m) => charOf(m)?.name === name,
      ),
    )!;
    const items = [spell('Schild', 1), spell('Gegenzauber', 3), spell('Feuerball', 3)];
    await g.act(
      { type: 'character.update', id: c.id, values: { hp: 30, hpMax: 30, ...values }, items },
      (m) => charOf(m)?.id === c.id && charOf(m)!.items.length === 3,
    );
    return c;
  };
  const makeToken = async (name: string, cx: number, characterId: string, owner: string | null) =>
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
  const ada = await makeSheet('Ada', alexId, {
    ac: 10,
    spellDc: 15,
    prof: 3,
    slotMax1: 2,
    slotMax3: 1,
  });
  const adaTok = await makeToken('Ada', 2, ada.id, alexId);
  const ork = await makeSheet('Ork', null, { ac: 10, slotMax3: 1, slotMax5: 1 });
  const orcTok = await makeToken('Ork', orcCell, ork.id, null);
  for (const [t, c] of [
    [adaTok, ada],
    [orcTok, ork],
  ] as const)
    await g.act(
      { type: 'token.update', id: t.id, characterId: c.id } as ClientMessage,
      (m) => tokOf(m)?.id === t.id && tokOf(m)!.characterId === c.id,
    );
  await g.act(
    {
      type: 'combat.add',
      entries: [
        { name: 'Ada', tokenId: adaTok.id, characterId: ada.id, hidden: false, initiative: 20 },
        { name: 'Ork', tokenId: orcTok.id, characterId: ork.id, hidden: false, initiative: 5 },
      ],
    },
    (m) => (combatOf(m)?.combatants.length ?? 0) === 2,
  );
  await g.act({ type: 'combat.start' }, (m) => !!combatOf(m)?.active);
  await a.settle(a.messages.length);
  const state = (c: Client, name: string) => {
    const last = [...c.messages].reverse().map(combatOf).find(Boolean)!;
    return last.combatants.find((x) => x.name === name)!;
  };
  const sheet = (c: Client, id: string) =>
    [...c.messages]
      .reverse()
      .map(charOf)
      .find((x) => x?.id === id)!;
  /** Letzter Stand einer Nachricht beim Client. */
  const message = (c: Client, id: string) =>
    [...c.messages]
      .reverse()
      .map(msgOf)
      .find((x) => x?.id === id) ?? null;
  /** SL greift Ada an, bis Schild den Treffer abwenden würde (W20 10–14 gegen RK 10). */
  const attackUntilOffer = async (hidden = false) => {
    for (let i = 0; i < 80; i++) {
      const m = msgOf(
        await g.act(
          {
            type: 'dice.roll',
            expression: 'd20',
            label: 'Krummsäbel',
            as: orcTok.id,
            hidden,
            attack: { targetIds: [adaTok.id], damage: '1d6' },
          },
          (x) => msgOf(x)?.kind === 'roll',
        ),
      )!;
      const target = m.attack!.targets[0]!;
      // Treffer mit 15+ lässt sich nicht abwenden: kein Angebot.
      if (target.outcome !== 'hit' || m.roll!.total >= 15) expect(m.reactions ?? null).toBeNull();
      else return m;
    }
    throw new Error('kein passender Treffer');
  };
  const cast = async (c: Client, extra: Partial<ClientMessage>) =>
    c.act({ type: 'reaction.cast', ...extra } as ClientMessage, (m) =>
      m.type === 'error' ? true : m.type === 'message' && !!m.item.i18n?.key?.startsWith('log'),
    );
  return { g, a, b, ada, ork, adaTok, orcTok, state, sheet, message, attackUntilOffer, cast };
}

describe('Reaktionszauber', { timeout: 30_000 }, () => {
  it('Schild: Angebot nur an die Besitzerin, Treffer wird zum Fehlschlag, kostet Reaktion + Platz', async () => {
    const { g, a, b, ada, adaTok, state, sheet, message, attackUntilOffer, cast } = await setup();
    const hit = await attackUntilOffer();
    expect(hit.reactions?.offers).toEqual([
      expect.objectContaining({ spell: 'shield', tokenId: adaTok.id, name: 'Ada' }),
    ]);
    await a.settle(a.messages.length);
    await b.settle(b.messages.length);
    expect(message(a, hit.id)?.reactions?.offers).toHaveLength(1);
    // Auch dass jemand reagieren könnte, geht Bea nichts an.
    expect(message(b, hit.id)).toMatchObject({ reactions: null });

    const res = await cast(a, { messageId: hit.id, tokenId: adaTok.id, spell: 'shield' });
    expect(res.type === 'message' && res.item.i18n?.key).toBe('logShieldMiss');
    await g.settle(g.messages.length);
    const after = message(g, hit.id)!;
    expect(after.attack!.targets[0]).toMatchObject({ outcome: 'miss', shield: true, ac: 15 });
    expect(after.attack!.damage).toBeNull();
    expect(after.reactions!.offers).toEqual([]);
    expect(state(g, 'Ada')).toMatchObject({ reaction: true, shield: true });
    expect(sheet(g, ada.id).values['slot1']).toBe(1);

    // Zweites Mal: Angebot ist weg.
    const again = await cast(a, { messageId: hit.id, tokenId: adaTok.id, spell: 'shield' });
    expect(again.type === 'error' && again.code).toBe('reactionExpired');
  });

  it('Schild wirkt bis zum eigenen Zug: nächster Angriff gegen RK 15, danach weg', async () => {
    const { g, a, adaTok, orcTok, state, attackUntilOffer, cast } = await setup();
    const hit = await attackUntilOffer();
    await cast(a, { messageId: hit.id, tokenId: adaTok.id, spell: 'shield' });
    const next = msgOf(
      await g.act(
        {
          type: 'dice.roll',
          expression: 'd20',
          as: orcTok.id,
          attack: { targetIds: [adaTok.id] },
        },
        (x) => msgOf(x)?.kind === 'roll',
      ),
    )!;
    expect(next.attack!.targets[0]).toMatchObject({ ac: 15, shield: true });
    await g.act({ type: 'combat.next' }, (m) => !!combatOf(m));
    await g.act({ type: 'combat.next' }, (m) => !!combatOf(m));
    await g.settle(g.messages.length);
    expect(state(g, 'Ada').shield).toBeUndefined();
  });

  it('verdeckter Angriff der SL: kein Angebot an Spieler', async () => {
    const { attackUntilOffer } = await setup();
    const hit = await attackUntilOffer(true);
    expect(hit.hidden).toBe(true);
    expect(hit.reactions ?? null).toBeNull();
  });

  it('Gegenzauber: Ada unterbricht den Feuerball des Orks (Platz ≥ Grad), Rettungen gesperrt', async () => {
    const { g, a, ada, adaTok, ork, sheet, message, cast } = await setup();
    const fire = msgOf(
      await g.act(
        {
          type: 'spell.cast',
          label: 'Feuerball',
          as: ork.id,
          targetIds: [adaTok.id],
          ability: 'dex',
          dc: 13,
          half: true,
          damage: '8d6',
          use: { item: 'Feuerball', slot: 3 },
        },
        (x) => msgOf(x)?.text === 'Feuerball',
      ),
    )!;
    expect(fire.reactions).toMatchObject({
      level: 3,
      offers: [expect.objectContaining({ spell: 'counterspell', tokenId: adaTok.id })],
    });
    await a.settle(a.messages.length);
    // Spieler sehen den Grad nicht.
    expect(message(a, fire.id)!.reactions!.level).toBeUndefined();

    // Eintrag ohne Grad mit Nutzungen: kostet trotzdem einen Platz Grad 3.
    await g.act(
      {
        type: 'character.update',
        id: ada.id,
        items: [{ ...spell('Gegenzauber', 0), uses: 5, usesMax: 5 }],
      },
      (m) => charOf(m)?.id === ada.id && charOf(m)!.items.length === 1,
    );
    const res = await cast(a, { messageId: fire.id, tokenId: adaTok.id, spell: 'counterspell' });
    expect(res.type === 'message' && res.item.i18n?.key).toBe('logCounterOk');
    await g.settle(g.messages.length);
    expect(message(g, fire.id)!.reactions!.countered).toEqual({ by: 'Ada', ok: true });
    expect(sheet(g, ada.id).values['slot3']).toBe(0);
    const err = await a.act(
      { type: 'save.roll', messageId: fire.id, tokenIds: [adaTok.id] },
      (m) => m.type === 'error',
    );
    expect(err.type === 'error' && err.code).toBe('spellCountered');
  });

  it('Gegenzauber 2024: Der Unterbrochene würfelt KO, bei Misserfolg bleibt sein Platz', async () => {
    const { g, a, adaTok, ada, ork, message, sheet, cast } = await setup();
    g.send({ type: 'edition.set', edition: '2024' });
    await g.settle(g.messages.length);
    const interrupt = async (label: string, con: number) => {
      await g.act(
        { type: 'character.update', id: ork.id, values: { con, slot5: 1 } },
        (m) => charOf(m)?.id === ork.id && charOf(m)!.values['con'] === con,
      );
      await g.act(
        { type: 'character.update', id: ada.id, values: { slot3: 1, slotTurn: '' } },
        (m) => charOf(m)?.id === ada.id,
      );
      const fire = msgOf(
        await g.act(
          {
            type: 'spell.cast',
            label,
            as: ork.id,
            targetIds: [adaTok.id],
            ability: 'dex',
            dc: 13,
            half: true,
            use: { item: 'Feuerball', slot: 5 },
          },
          (x) => msgOf(x)?.text === label,
        ),
      )!;
      await g.settle(g.messages.length);
      expect(sheet(g, ork.id).values['slot5']).toBe(0);
      expect(fire.reactions).toMatchObject({ level: 5, caster: ork.id, paid: true });
      await a.settle(a.messages.length);
      // Wer zaubert und womit er zahlt, erfahren Spieler nicht.
      expect(message(a, fire.id)!.reactions).not.toHaveProperty('caster');
      expect(message(a, fire.id)!.reactions).not.toHaveProperty('paid');
      const save = g.next((m) => msgOf(m)?.i18n?.key === 'logCounterSave');
      const seen = a.messages.length;
      await cast(a, { messageId: fire.id, tokenId: adaTok.id, spell: 'counterspell' });
      const roll = msgOf(await save)!;
      await g.settle(g.messages.length);
      // Der Rettungsbonus des Orks bleibt bei der SL.
      const news = await a.settle(seen);
      expect(news.some((m) => msgOf(m)?.i18n?.key === 'logCounterSave')).toBe(false);
      return { roll, countered: message(g, fire.id)!.reactions!.countered };
    };
    // KO 1 (−5) gegen SG 15: nur mit 20 geschafft; die Rechnung stimmt in jedem Fall.
    const weak = await interrupt('Kältekegel', 1);
    expect(weak.roll).toMatchObject({ characterName: 'Ork' });
    const ok = weak.roll.roll!.total < 15;
    expect(weak.countered).toEqual({ by: 'Ada', ok });
    expect(sheet(g, ork.id).values['slot5']).toBe(ok ? 1 : 0);
  });

  it('Gegenzauber 2024: Gratisnutzung bringt keinen Zauberplatz zurück', async () => {
    const { g, adaTok, ork } = await setup();
    g.send({ type: 'edition.set', edition: '2024' });
    const gift = { ...spell('Feuerball', 3), alwaysPrepared: true, uses: 1, usesMax: 1 };
    await g.act(
      { type: 'character.update', id: ork.id, items: [gift] },
      (m) => charOf(m)?.id === ork.id && charOf(m)!.items.length === 1,
    );
    const fire = msgOf(
      await g.act(
        {
          type: 'spell.cast',
          label: 'Feuerball',
          as: ork.id,
          targetIds: [adaTok.id],
          ability: 'dex',
          dc: 13,
          half: true,
          use: { item: 'Feuerball' },
        },
        (x) => msgOf(x)?.text === 'Feuerball',
      ),
    )!;
    expect(fire.reactions).toMatchObject({ level: 3, caster: ork.id });
    expect(fire.reactions).not.toHaveProperty('paid');
  });

  it('Gegenzauber gegen höheren Grad: Probe gegen SG 10 + Grad', async () => {
    const { g, a, adaTok, ork, message, cast } = await setup();
    const fire = msgOf(
      await g.act(
        {
          type: 'spell.cast',
          label: 'Kältekegel',
          as: ork.id,
          targetIds: [adaTok.id],
          ability: 'con',
          dc: 13,
          half: true,
          use: { item: 'Feuerball', slot: 5 },
        },
        (x) => msgOf(x)?.text === 'Kältekegel',
      ),
    )!;
    expect(fire.reactions?.level).toBe(5);
    const check = a.next((m) => msgOf(m)?.text === 'Gegenzauber (SG 15)');
    await cast(a, { messageId: fire.id, tokenId: adaTok.id, spell: 'counterspell' });
    const roll = msgOf(await check)!;
    // Zaubermodifikator aus SG 15 − 8 − Übung 3 = +4.
    expect(roll.roll!.expression).toBe('1d20+4');
    await g.settle(g.messages.length);
    expect(message(g, fire.id)!.reactions!.countered).toEqual({
      by: 'Ada',
      ok: roll.roll!.total >= 15,
    });
  });

  it('Gegenzauber außer Reichweite (über 18 m) oder vom eigenen Lager: kein Angebot', async () => {
    const { g, a, ada, ork, adaTok } = await setup(30);
    const far = msgOf(
      await g.act(
        {
          type: 'spell.cast',
          label: 'Feuerball',
          as: ork.id,
          targetIds: [adaTok.id],
          ability: 'dex',
          dc: 13,
          half: true,
          use: { item: 'Feuerball', slot: 3 },
        },
        (x) => msgOf(x)?.text === 'Feuerball',
      ),
    )!;
    expect(far.reactions ?? null).toBeNull();
    // Ada wirkt selbst: der Ork ist zu weit weg, eigene Figur bietet sich nicht an.
    const own = msgOf(
      await a.act(
        {
          type: 'spell.cast',
          label: 'Feuerball',
          as: ada.id,
          targetIds: [],
          ability: 'dex',
          dc: 13,
          half: true,
          use: { item: 'Feuerball', slot: 3 },
        },
        (x) => msgOf(x)?.text === 'Feuerball',
      ),
    )!;
    expect(own.reactions ?? null).toBeNull();
  });

  it('NSC mit Gegenzauber: Angebot an die SL, nicht an Spieler', async () => {
    const { g, a, ada, orcTok } = await setup();
    const sent = a.act(
      {
        type: 'spell.cast',
        label: 'Feuerball',
        as: ada.id,
        targetIds: [orcTok.id],
        ability: 'dex',
        dc: 13,
        half: true,
        use: { item: 'Feuerball', slot: 3 },
      },
      (x) => msgOf(x)?.text === 'Feuerball',
    );
    const mine = msgOf(await sent)!;
    expect(mine.reactions?.offers ?? []).toEqual([]);
    await g.settle(g.messages.length);
    const gmView = [...g.messages].map(msgOf).find((x) => x?.id === mine.id)!;
    expect(gmView.reactions!.offers).toEqual([
      expect.objectContaining({ spell: 'counterspell', tokenId: orcTok.id, owner: null }),
    ]);
  });
});
