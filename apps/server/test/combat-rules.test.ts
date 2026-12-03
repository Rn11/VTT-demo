import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Character, Message, ServerMessage, Token } from '@vtt/shared';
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
const msgOf = (m: ServerMessage): Message | null => (m.type === 'message' ? m.item : null);
const isError = (m: ServerMessage) => m.type === 'error';
/** Letzter gesendeter Stand einer Entität (der Snapshot wird nicht fortgeschrieben). */
const latest = <T extends { id: string }>(
  c: Client,
  of: (m: ServerMessage) => T | null,
  id: string,
): T =>
  c.messages
    .map(of)
    .filter((x): x is T => x?.id === id)
    .at(-1)!;

/** SL + Spieler Alex; Ada (Alex, verknüpft) steht direkt neben dem Ork (Bogen mit RK 1). */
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
  const makeToken = async (name: string, x: number, ownerPlayerId: string | null) =>
    tokOf(
      await g.act(
        {
          type: 'token.create',
          sceneId: scene.id,
          name,
          assetId: null,
          color: '#aa3333',
          x,
          y: 2 * cell,
          size: 1,
          hidden: false,
          ownerPlayerId,
        },
        (m) => tokOf(m)?.name === name,
      ),
    )!;
  const makeSheet = async (
    name: string,
    owner: string | null,
    values: Record<string, number | string>,
  ) => {
    const c = charOf(
      await g.act(
        { type: 'character.create', name, templateId: 'dnd5e', ownerPlayerId: owner },
        (m) => charOf(m)?.name === name,
      ),
    )!;
    await g.act(
      { type: 'character.update', id: c.id, values },
      (m) => charOf(m)?.id === c.id && charOf(m)!.values['hp'] === values['hp'],
    );
    return c;
  };
  const link = (tok: Token, c: Character) =>
    g.act(
      { type: 'token.update', id: tok.id, characterId: c.id },
      (m) => tokOf(m)?.id === tok.id && tokOf(m)?.characterId === c.id,
    );
  const ada = await makeSheet('Ada', alexId, { hp: 5, hpMax: 20, ac: 12 });
  const adaTok = await makeToken('Ada', 2 * cell, alexId);
  await link(adaTok, ada);
  const orcSheet = await makeSheet('Ork', null, { hp: 15, hpMax: 15, ac: 1 });
  const orc = await makeToken('Ork', 3 * cell, null);
  await link(orc, orcSheet);
  await a.settle(a.messages.length);
  return { g, a, ada, adaTok, orc, orcSheet, cell };
}

const attack = (c: Client, as: string, targetId: string, expression = 'd20+50') =>
  c.act(
    { type: 'dice.roll', expression, as, attack: { targetIds: [targetId], damage: '1d6' } },
    (m) => isError(m) || !!msgOf(m)?.attack,
  );

describe('Vorteil/Nachteil aus Zuständen', () => {
  it('vergiftet = Nachteil; gelähmtes Ziel hebt das auf', async () => {
    const { g, a, ada, orc, orcSheet } = await setup();
    await g.act(
      { type: 'character.update', id: ada.id, conditions: ['poisoned'] },
      (m) => charOf(m)?.id === ada.id,
    );
    await a.settle(a.messages.length);
    const poisoned = msgOf(await attack(a, ada.id, orc.id))!;
    expect(poisoned.roll!.expression).toContain('2d20kl1');
    expect(poisoned.attack!.advantage).toEqual({
      mode: 'disadvantage',
      sources: [{ condition: 'poisoned', side: 'attacker', effect: 'disadvantage' }],
    });

    await g.act(
      { type: 'character.update', id: orcSheet.id, conditions: ['paralyzed'] },
      (m) => tokOf(m)?.id === orc.id && tokOf(m)!.conditions.includes('paralyzed'),
    );
    await a.settle(a.messages.length);
    // Manueller Vorteil + Nachteil (vergiftet) + Vorteil (gelähmt) = normal.
    const mixed = msgOf(await attack(a, ada.id, orc.id, '2d20kh1+50'))!;
    expect(mixed.attack!.advantage!.mode).toBe('normal');
    expect(mixed.roll!.expression).toMatch(/^1d20\+50$/);
  });

  it('Treffer aus nächster Nähe gegen gelähmtes Ziel ist kritisch', async () => {
    const { g, a, ada, orc, orcSheet } = await setup();
    await g.act(
      { type: 'character.update', id: orcSheet.id, conditions: ['paralyzed'] },
      (m) => tokOf(m)?.id === orc.id && tokOf(m)!.conditions.includes('paralyzed'),
    );
    await a.settle(a.messages.length);
    // Mit Vorteil fällt eine natürliche 1 kaum je; dann zählt der Treffer als Krit.
    let res = msgOf(await attack(a, ada.id, orc.id))!;
    for (let i = 0; i < 3 && res.attack!.targets[0]!.outcome === 'miss'; i++)
      res = msgOf(await attack(a, ada.id, orc.id))!;
    expect(res.roll!.expression).toContain('2d20kh1');
    expect(res.attack!.targets[0]!.outcome).toBe('crit');
    expect(res.attack!.crit).toBe(true);
    expect(res.attack!.damage!.expression).toBe('2d6');
  });

  it('kein Zustand: Angriff bleibt unverändert, ohne Vorteilsangabe', async () => {
    const { a, ada, orc } = await setup();
    const res = msgOf(await attack(a, ada.id, orc.id))!;
    expect(res.roll!.expression).toBe('d20+50');
    expect(res.attack!.advantage).toBeUndefined();
  });
});

describe('Todesrettungswürfe', () => {
  it('0 TP = bewusstlos, Schaden = Misserfolg, Wurf zählt, Heilung setzt zurück', async () => {
    const { g, a, ada, adaTok } = await setup();
    const sheet = () => latest(g, charOf, ada.id);
    const hp = (delta: number, until: (c: Character) => boolean) =>
      g.act({ type: 'token.hpDelta', ids: [adaTok.id], delta }, (m) => {
        const c = charOf(m);
        return !!c && c.id === ada.id && until(c);
      });

    // Noch bei Bewusstsein: kein Todesrettungswurf.
    const early = await a.act({ type: 'death.save', as: ada.id }, (m) => isError(m));
    expect(early.type === 'error' && early.code).toBe('deathSaveNotDying');

    await hp(-10, (c) => c.conditions.includes('unconscious'));
    expect(sheet().values['hp']).toBe(0);
    await hp(-3, (c) => c.values['deathFail'] === 1);

    const roll = msgOf(
      await a.act(
        { type: 'death.save', as: ada.id },
        (m) => !!msgOf(m)?.i18n?.key.startsWith('death_'),
      ),
    )!;
    expect(roll.characterName).toBe('Ada');
    expect(roll.roll!.expression).toBe('1d20');
    await g.settle(g.messages.length);
    const s = sheet().values;
    const n = roll.roll!.total;
    if (n === 20) expect(s['hp']).toBe(1);
    else if (n >= 10) expect(s['deathSuccess']).toBe(1);
    else expect(s['deathFail']).toBe(n === 1 ? 3 : 2);

    if (n !== 20 && n > 1) {
      await hp(5, (c) => !c.conditions.includes('unconscious'));
      expect(sheet().values['deathFail']).toBe(0);
      expect(sheet().values['deathSuccess']).toBe(0);
    }
  });

  it('drei Misserfolge durch Schaden = tot', async () => {
    const { g, ada, adaTok } = await setup();
    g.send({ type: 'token.hpDelta', ids: [adaTok.id], delta: -10 });
    for (let i = 0; i < 3; i++) g.send({ type: 'token.hpDelta', ids: [adaTok.id], delta: -1 });
    await g.next((m) => {
      const c = charOf(m);
      return !!c && c.id === ada.id && c.conditions.includes('dead');
    });
    await g.settle(g.messages.length);
    expect(latest(g, tokOf, adaTok.id).conditions).toContain('dead');
  });
});

describe('Massiver Schaden', () => {
  it('Rest nach 0 TP mindestens TP-Maximum = sofort tot; Heilung weckt Tote nicht', async () => {
    const { g, ada, adaTok } = await setup();
    await g.act({ type: 'token.hpDelta', ids: [adaTok.id], delta: -30 }, (m) => {
      const c = charOf(m);
      return !!c && c.id === ada.id && c.conditions.includes('dead');
    });
    await g.act({ type: 'token.hpDelta', ids: [adaTok.id], delta: 5 }, (m) => {
      const c = charOf(m);
      return !!c && c.id === ada.id && c.values['hp'] === 5;
    });
    await g.settle(g.messages.length);
    const c = latest(g, charOf, ada.id);
    expect(c.conditions).toContain('dead');
    expect(c.values['deathFail']).toBe(3);
  });
});

describe('Sichtbarkeit der Gründe', () => {
  it('Zustände eines verdeckten Ziels sieht nur die SL (und der Werfer)', async () => {
    const { visibleMessage } = await import('../src/visibility');
    const m: Message = {
      id: 'm1',
      kind: 'roll',
      authorId: 'gm',
      authorName: 'SL',
      characterName: null,
      text: '',
      roll: null,
      target: null,
      hidden: false,
      createdAt: 0,
      attack: {
        targets: [{ tokenId: 't1', name: 'Schatten', ac: 12, outcome: 'hit', secret: true }],
        damage: null,
        crit: false,
        advantage: {
          mode: 'normal',
          sources: [
            { condition: 'poisoned', side: 'attacker', effect: 'disadvantage' },
            { condition: 'invisible', side: 'target', effect: 'disadvantage' },
            { reason: 'longRange', effect: 'disadvantage' },
          ],
        },
        kind: 'ranged',
      },
    };
    const player = visibleMessage({ role: 'player', playerId: 'p1', name: 'Alex' }, m)!;
    expect(player.attack!.advantage!.sources.map((x) => ('side' in x ? x.side : x.reason))).toEqual(
      ['attacker'],
    );
    expect(player.attack!.advantage!.mode).toBe('disadvantage');
    // Nah-/Fernkampf und lange Reichweite verraten den Abstand zum verdeckten Ziel.
    expect(player.attack!.kind).toBeUndefined();
    const gm = visibleMessage({ role: 'gm', gmId: 'g1', name: 'SL' }, m)!;
    expect(gm.attack!.advantage!.sources).toHaveLength(3);
    expect(gm.attack!.kind).toBe('ranged');
  });
});

describe('Schadensarten und Abwehr', () => {
  /** Ork: resistent gegen Feuer, immun gegen Gift, verwundbar gegen Wucht. */
  async function withDefenses() {
    const s = await setup();
    await s.g.act(
      {
        type: 'character.update',
        id: s.orcSheet.id,
        values: {
          hp: 40,
          hpMax: 40,
          dmgResist: 'Feuer',
          dmgImmune: 'Gift',
          dmgVuln: 'bludgeoning',
        },
      },
      (m) => tokOf(m)?.id === s.orc.id && tokOf(m)!.hp === 40,
    );
    await s.a.settle(s.a.messages.length);
    return s;
  }
  const hit = (
    g: Client,
    orcId: string,
    damageType: 'fire' | 'poison' | 'bludgeoning',
    hp: number,
  ) =>
    g.act({ type: 'token.hpDelta', ids: [orcId], delta: -10, damageType }, (m) => {
      const t = tokOf(m);
      return isError(m) || (t?.id === orcId && t.hp === hp);
    });

  it('Schaden anwenden: halb, verdoppelt; Immunität lässt TP unverändert', async () => {
    const { g, orc } = await withDefenses();
    expect(tokOf(await hit(g, orc.id, 'fire', 35))?.hp).toBe(35);
    expect(tokOf(await hit(g, orc.id, 'bludgeoning', 15))?.hp).toBe(15);
    const n = g.messages.length;
    g.send({ type: 'token.hpDelta', ids: [orc.id], delta: -10, damageType: 'poison' });
    await g.act({ type: 'token.hpDelta', ids: [orc.id], delta: -1 }, (m) => tokOf(m)?.hp === 14);
    const updates = g.messages
      .slice(n)
      .map(tokOf)
      .filter((t) => t?.id === orc.id);
    // Nur der Schaden ohne Art kommt an.
    expect(updates.map((t) => t!.hp)).toEqual([14]);
  });

  it('Angriff: Art und Abwehr im Protokoll, Abwehr nur für die SL', async () => {
    const { g, a, ada, orc } = await withDefenses();
    const n = g.messages.length;
    const res = await a.act(
      {
        type: 'dice.roll',
        expression: 'd20+50',
        as: ada.id,
        attack: { targetIds: [orc.id], damage: '1d6', damageType: 'fire' },
      },
      (m) => isError(m) || !!msgOf(m)?.attack,
    );
    const mine = msgOf(res)!.attack!;
    if (mine.targets[0]!.outcome === 'miss') return; // natürliche 1: nichts zu prüfen
    expect(mine.damageType).toBe('fire');
    expect(mine.targets[0]!.defense).toBeUndefined();
    await g.settle(n);
    const gm = g.messages.map(msgOf).find((m) => m?.id === msgOf(res)!.id)!.attack!;
    expect(gm.targets[0]!.defense).toBe('resist');
  });

  it('Zauber mit Rettungswurf trägt Art und Abwehr', async () => {
    const { g, orc } = await withDefenses();
    const res = await g.act(
      {
        type: 'spell.cast',
        label: 'Giftwolke',
        targetIds: [orc.id],
        ability: 'con',
        dc: 12,
        half: true,
        damage: '2d6',
        damageType: 'poison',
      },
      (m) => isError(m) || !!msgOf(m)?.save,
    );
    const save = msgOf(res)!.save!;
    expect(save.damageType).toBe('poison');
    expect(save.targets[0]!.defense).toBe('immune');
  });
});
