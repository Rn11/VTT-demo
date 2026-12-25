import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  BUILTIN_ENTRIES,
  type Character,
  type ClientMessage,
  type Combat,
  type Message,
  type QuickRoll,
  type ServerMessage,
  type SheetItem,
  type Token,
} from '@vtt/shared';
import { Client, createAdventure, joinPlayer, setupGm, startServer, type Server } from './helpers';
import { ability, latest } from './heroFight';

let srv: Server;
const open: Client[] = [];

beforeEach(async () => {
  srv = await startServer();
});
afterEach(async () => {
  open.splice(0).forEach((c) => c.close());
  await srv.close();
});

const OGRE = BUILTIN_ENTRIES.find((e) => e.nameEn === 'Ogre' && e.monster)!;
const isError = (m: ServerMessage) => m.type === 'error';

/** Drei Goblins (Felder 1, 2, 9) einer Gruppe gegen Ada (Feld 3, Spielerin) und Bo (Feld 10, NSC). */
async function table(
  opts: {
    rolls?: QuickRoll[];
    ada?: Character['values'];
    spells?: SheetItem[];
    goblin?: Character['values'];
  } = {},
) {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm, true);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  open.push(g, a);
  const scene = g.state.scenes.find((s) => s.id === g.state.adventure.activeSceneId)!;
  const cell = scene.gridSize;
  g.send({ type: 'fog.update', sceneId: scene.id, enabled: false });
  const rolls: QuickRoll[] = opts.rolls ?? [
    { label: 'Säbel', expression: 'd20+50', range: { melee: 1.5 } },
    { label: 'Säbel ⚔', expression: '1d2+4', damageType: 'slashing' },
  ];
  const make = async (
    name: string,
    owner: string | null,
    at: number,
    sheet: Pick<Partial<Character>, 'values' | 'quickRolls' | 'items'>,
    hidden = false,
  ) => {
    const made = await g.act(
      { type: 'character.create', name, templateId: 'dnd5e', ownerPlayerId: owner },
      (m) => m.type === 'upsert' && m.kind === 'character' && m.item.name === name,
    );
    const id = (made as { item: Character }).item.id;
    const values = { hp: 30, hpMax: 30, ac: 10, ...sheet.values };
    g.send({
      type: 'character.update',
      id,
      values,
      quickRolls: sheet.quickRolls ?? [],
      items: sheet.items ?? [],
    });
    const placed = await g.act(
      {
        type: 'token.create',
        sceneId: scene.id,
        name,
        assetId: null,
        color: '#aa3333',
        x: (at + 60) * cell + cell / 2,
        y: 62 * cell + cell / 2,
        size: 1,
        hidden,
        ownerPlayerId: owner,
      },
      (m) => m.type === 'upsert' && m.kind === 'token' && m.item.name === name,
    );
    const token = (placed as { item: Token }).item.id;
    await g.act(
      { type: 'token.update', id: token, characterId: id },
      (m) => m.type === 'upsert' && m.kind === 'token' && m.item.characterId === id,
    );
    return { id, token, name, hidden };
  };
  const goblin = { quickRolls: rolls, ...(opts.goblin ? { values: opts.goblin } : {}) };
  const gob = [
    await make('Goblin', null, 1, goblin),
    await make('Goblin 2', null, 2, goblin),
    await make('Goblin 3', null, 9, goblin, true),
  ];
  const ada = await make('Ada', a.state.me.playerId!, 3, {
    values: opts.ada ?? {},
    items: opts.spells ?? [],
  });
  const bo = await make('Bo', null, 10, {});
  const entry = (x: typeof ada, initiative: number) => ({
    name: x.name,
    tokenId: x.token,
    characterId: x.id,
    hidden: x.hidden,
    initiative,
  });
  g.send({ type: 'combat.settings', groupNpcs: true });
  g.send({ type: 'combat.add', entries: gob.map((x) => entry(x, 20)) });
  g.send({ type: 'combat.add', entries: [entry(ada, 10), entry(bo, 5)] });
  await g.act({ type: 'combat.start' }, (m) => m.type === 'combat' && m.state.active);
  await g.settle(0);
  const run = async (c: Client, msg: ClientMessage) => {
    const since = c.messages.length;
    c.send(msg);
    const got = await c.settle(since, 20);
    const err = got.find(isError);
    return err?.type === 'error' ? err : null;
  };
  /** Angriffe der Gruppe, wie `c` sie sieht (jeweils letzter Stand). */
  const attacks = (c: Client): Message[] => {
    const all = c.messages.flatMap((m) =>
      m.type === 'message' && m.item.attack?.mob ? [m.item] : [],
    );
    return [...new Map(all.map((m) => [m.id, m])).values()];
  };
  const swing = (targetIds: string[], extra: object = {}) =>
    run(g, { type: 'mob.attack', labels: ['Säbel'], targetIds, ...extra } as ClientMessage);
  const combat = (): Combat => latest(g).combat;
  const hp = (x: typeof ada) => latest(g).token(x.token).hp;
  return { g, a, gob, ada, bo, run, attacks, swing, combat, hp };
}

describe('Gruppenangriff', { timeout: 30_000 }, () => {
  const bow: QuickRoll[] = [
    { label: 'Säbel', expression: 'd20+50', range: { melee: 1.5, normal: 60, long: 60 } },
    { label: 'Säbel ⚔', expression: '1d2+4', damageType: 'slashing' },
  ];
  const hitsOf = (list: Message[]) =>
    list.filter((m) => m.attack!.targets[0]!.outcome !== 'miss' && m.attack!.damage);

  it('greift mit allen in Reichweite an, jeder mit eigenem Wurf, und bucht die Aktion', async () => {
    const x = await table();
    // Goblin steht zwei Felder entfernt, Goblin 2 daneben, Goblin 3 weit weg.
    expect(await x.swing([x.ada.token])).toBeNull();
    const [only, ...rest] = x.attacks(x.g);
    expect(rest).toEqual([]);
    expect(only).toMatchObject({
      text: 'Säbel',
      characterName: 'Goblin 2',
      attack: { mob: { skipped: { reach: 2, spent: 0, unable: 0 } } },
    });
    expect(
      x
        .combat()
        .combatants.filter((c) => c.action)
        .map((c) => c.name),
    ).toEqual(['Goblin 2']);
    expect(await x.swing([x.ada.token])).toMatchObject({
      code: 'mobNobody',
      params: { reach: 2, spent: 1, unable: 0 },
    });
  });

  it('wählt bei mehreren Zielen das nächste; Verdeckte würfeln verdeckt', async () => {
    const x = await table();
    expect(await x.swing([x.ada.token, x.bo.token])).toBeNull();
    const seen = x.attacks(x.g).map((m) => [m.characterName, m.attack!.targets[0]!.name, m.hidden]);
    expect(seen).toEqual([
      ['Goblin 2', 'Ada', false],
      ['Goblin 3', 'Bo', true],
    ]);
    // Spieler: nur der offene Angriff, ohne Hinweis auf die übrigen.
    const shown = x.attacks(x.a);
    expect(shown).toHaveLength(1);
    expect(shown[0]!.attack!.mob).toEqual({ id: expect.any(String), by: expect.any(String) });
  });

  it('verdeckte Mitglieder würfeln auch dann verdeckt, wenn die SL offen würfelt', async () => {
    const x = await table();
    expect(await x.swing([x.ada.token, x.bo.token], { hidden: false })).toBeNull();
    expect(x.attacks(x.g).map((m) => m.hidden)).toEqual([false, true]);
    expect(x.attacks(x.a)).toHaveLength(1);
  });

  it('von selbst gebucht: Gefallene trifft die Gruppe nicht weiter', async () => {
    const x = await table({ rolls: bow, ada: { hp: 5 } });
    await x.run(x.g, { type: 'autoHp.set', mode: 'all' });
    expect(await x.swing([x.ada.token])).toBeNull();
    const hits = hitsOf(x.attacks(x.g));
    expect(hits.length).toBeGreaterThan(1);
    expect(x.hp(x.ada)).toBe(0);
    const logs = () =>
      new Set(x.g.messages.flatMap((m) => (m.type === 'message' && m.item.hp ? [m.item.id] : [])));
    expect(logs().size).toBe(1);
    // Den nächsten Treffer bucht erst der Klick der SL.
    const mobId = hits[0]!.attack!.mob!.id;
    expect(await x.run(x.g, { type: 'mob.apply', mobId })).toBeNull();
    expect(logs().size).toBe(2);
  });

  it('Gelöschte Figuren greifen nicht mehr an', async () => {
    const x = await table();
    await x.run(x.g, { type: 'token.delete', id: x.gob[1]!.token });
    const err = await x.swing([x.ada.token]);
    expect(err).toMatchObject({ code: 'mobNobody', params: { reach: 2 } });
  });

  it('Treffer auf Immune sind nach dem Anwenden erledigt', async () => {
    const x = await table({ rolls: bow });
    await x.run(x.g, {
      type: 'character.update',
      id: x.bo.id,
      values: { hp: 30, hpMax: 30, ac: 10, dmgImmune: 'Hieb' },
    });
    await x.swing([x.bo.token]);
    const [first] = hitsOf(x.attacks(x.g));
    const mobId = first!.attack!.mob!.id;
    expect(await x.run(x.g, { type: 'mob.apply', mobId })).toBeNull();
    expect(x.hp(x.bo)).toBe(30);
    expect(hitsOf(x.attacks(x.g)).every((m) => m.attack!.mob!.settled)).toBe(true);
    expect(x.attacks(x.a).some((m) => 'settled' in m.attack!.mob!)).toBe(false);
  });

  it('lässt Gefallene und Handlungsunfähige aus', async () => {
    const x = await table();
    await x.run(x.g, { type: 'character.update', id: x.gob[1]!.id, conditions: ['stunned'] });
    expect(await x.swing([x.ada.token])).toMatchObject({
      code: 'mobNobody',
      params: { reach: 2, unable: 1 },
    });
  });

  it('Mehrfachangriff: alle Angriffe der Aktion auf einmal', async () => {
    const x = await table({ goblin: { features: 'Mehrfachangriff: Zwei Säbel.' } });
    expect(await x.swing([x.ada.token], { labels: ['Säbel', 'Säbel', 'Säbel'] })).toBeNull();
    const all = x.attacks(x.g);
    expect(all).toHaveLength(2);
    expect(new Set(all.map((m) => m.attack!.mob!.by)).size).toBe(1);
  });

  it('nur die Spielleitung, nur im Kampf, nur mit bekannten Zielen', async () => {
    const x = await table();
    const msg: ClientMessage = {
      type: 'mob.attack',
      labels: ['Säbel'],
      targetIds: [x.ada.token],
    };
    expect(await x.run(x.a, msg)).toMatchObject({ code: 'forbidden' });
    await x.swing([x.ada.token]);
    const mobId = x.attacks(x.g)[0]!.attack!.mob!.id;
    expect(await x.run(x.a, { type: 'mob.apply', mobId })).toMatchObject({ code: 'forbidden' });
    expect(await x.swing(['fehlt'])).toMatchObject({ code: 'notFound' });
    await x.run(x.g, { type: 'combat.end' });
    expect(await x.swing([x.ada.token])).toMatchObject({ code: 'noCombat' });
  });

  it('wendet jeden offenen Treffer einmal an; zurückgenommene sind wieder offen', async () => {
    const x = await table({ rolls: bow });
    expect(await x.swing([x.ada.token])).toBeNull();
    const all = x.attacks(x.g);
    expect(all).toHaveLength(3);
    const mobId = all[0]!.attack!.mob!.id;
    const sum = hitsOf(all).reduce((n, m) => n + m.attack!.damage!.total, 0);
    expect(await x.run(x.g, { type: 'mob.apply', mobId })).toBeNull();
    expect(x.hp(x.ada)).toBe(30 - sum);
    expect(await x.run(x.g, { type: 'mob.apply', mobId })).toBeNull();
    expect(x.hp(x.ada)).toBe(30 - sum);
    const logged = x.g.messages.flatMap((m) =>
      m.type === 'message' && m.item.hp?.source && !m.item.hp.undone ? [m.item] : [],
    );
    expect(await x.run(x.g, { type: 'hp.undo', messageId: logged.at(-1)!.id })).toBeNull();
    expect(x.hp(x.ada)).toBeGreaterThan(30 - sum);
    expect(await x.run(x.g, { type: 'mob.apply', mobId })).toBeNull();
    expect(x.hp(x.ada)).toBe(30 - sum);
  });

  it('hält an, wenn das Ziel fällt: kein Todesrettungs-Fehlschlag aus demselben Klick', async () => {
    const x = await table({ rolls: bow, ada: { hp: 1 } });
    await x.swing([x.ada.token]);
    const all = x.attacks(x.g);
    const mobId = all[0]!.attack!.mob!.id;
    await x.run(x.g, { type: 'mob.apply', mobId });
    expect(x.hp(x.ada)).toBe(0);
    const applied = x.g.messages.filter((m) => m.type === 'message' && m.item.hp?.source);
    expect(new Set(applied.map((m) => (m as { item: Message }).item.id)).size).toBe(1);
  });

  it('Schild gilt auch gegen die späteren Angriffe derselben Gruppe', async () => {
    const x = await table({
      rolls: [{ ...bow[0]!, expression: 'd20' }, bow[1]!],
      ada: { slotMax1: 4, slot1: 4 },
      spells: [{ ...ability('Schild', 1), note: 'Reaktion', level: 1, uses: null, usesMax: null }],
    });
    for (let i = 0; i < 60; i++) {
      const before = x.attacks(x.g).length;
      expect(await x.swing([x.ada.token])).toBeNull();
      const round = x.attacks(x.g).slice(before);
      const at = round.findIndex((m) => m.reactions?.offers.some((o) => o.spell === 'shield'));
      if (at >= 0 && at < 2) {
        // Solange Schild möglich ist, wartet der Schaden auf die Reaktion.
        const mobId = round[at]!.attack!.mob!.id;
        expect(await x.run(x.g, { type: 'mob.apply', mobId })).toMatchObject({
          code: 'mobReaction',
        });
        expect(x.hp(x.ada)).toBe(30);
        const cast: ClientMessage = {
          type: 'reaction.cast',
          messageId: round[at]!.id,
          tokenId: x.ada.token,
          spell: 'shield',
        };
        expect(await x.run(x.a, cast)).toBeNull();
        const after = x.attacks(x.g).slice(before);
        after.forEach((m, j) => {
          const [t] = m.attack!.targets;
          expect(t).toMatchObject({ ac: j < at ? 10 : 15 });
          const total = m.roll!.total;
          const hit = total === 20 ? 'crit' : total > 1 && total >= t!.ac! ? 'hit' : 'miss';
          expect(t!.outcome).toBe(hit);
          expect(!!m.attack!.damage).toBe(hit !== 'miss');
        });
        return;
      }
      for (const c of x.combat().combatants.filter((y) => y.action))
        await x.run(x.g, { type: 'combat.economy', id: c.id, slot: 'action', used: false });
    }
    throw new Error('kein passender Wurf');
  });
});

describe('Gruppenangriff und Merkmale', { timeout: 30_000 }, () => {
  it('Unglaubliches Ausweichen halbiert nur den einen Treffer; Höllischer Tadel hält nichts auf', async () => {
    const far = { melee: 1.5, normal: 60, long: 60 };
    const x = await table({
      rolls: [
        { label: 'Säbel', expression: 'd20+50', range: far },
        { label: 'Säbel ⚔', expression: '7', damageType: 'slashing' },
      ],
      ada: { class: 'Schurke 5', slotMax1: 1 },
      spells: [{ ...ability('Höllischer Tadel', 1), level: 1, uses: null, usesMax: null }],
    });
    expect(await x.swing([x.ada.token])).toBeNull();
    const [first, ...rest] = x.attacks(x.g).filter((m) => m.attack!.targets[0]!.outcome !== 'miss');
    const mobId = first!.attack!.mob!.id;
    expect(first!.reactions!.offers.map((o) => o.spell)).toEqual(['dodge', 'rebuke']);
    expect(await x.run(x.g, { type: 'mob.apply', mobId })).toMatchObject({ code: 'mobReaction' });
    const dodge = { type: 'reaction.cast', messageId: first!.id, tokenId: x.ada.token } as const;
    expect(await x.run(x.a, { ...dodge, spell: 'dodge' })).toBeNull();
    expect(await x.run(x.g, { type: 'mob.apply', mobId })).toBeNull();
    expect(x.hp(x.ada)).toBe(30 - 3 - 7 * rest.length);
  });
});

describe('TP würfeln beim Setzen', { timeout: 30_000 }, () => {
  it('nimmt die Trefferwürfel des Monsters, sonst den Durchschnitt', async () => {
    const x = await table();
    const sceneId = x.g.state.adventure.activeSceneId!;
    const spawned = async (rollHp: boolean) => {
      const since = x.g.messages.length;
      const at = { x: 100, y: 100, hidden: true, assetId: null };
      expect(
        await x.run(x.g, { type: 'compendium.spawn', entryId: OGRE.id, sceneId, ...at, rollHp }),
      ).toBeNull();
      const made = x.g.messages
        .slice(since)
        .flatMap((m) => (m.type === 'upsert' && m.kind === 'token' ? [m.item] : []));
      return made.at(-1)!;
    };
    const average = await spawned(false);
    expect(average.hp).toBe(OGRE.monster!.hp);
    const seen = new Set<number>();
    for (let i = 0; i < 12; i++) {
      const tok = await spawned(true);
      expect(tok.hp).toBe(tok.hpMax);
      seen.add(tok.hp!);
    }
    expect(seen.size).toBeGreaterThan(1);
  });
});
