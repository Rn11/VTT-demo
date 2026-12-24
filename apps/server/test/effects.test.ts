import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  Character,
  EffectMods,
  Message,
  ServerMessage,
  Token,
  TokenEffect,
} from '@vtt/shared';
import { Client, createAdventure, joinPlayer, setupGm, startServer, type Server } from './helpers';

/** Nächste Würfel des Servers; leer = Zufall. */
const dice = vi.hoisted(() => [] as number[]);
vi.mock('node:crypto', async (load) => {
  const real = await load<typeof import('node:crypto')>();
  const randomInt = (min: number, max: number) => dice.shift() ?? real.randomInt(min, max);
  return { ...real, randomInt };
});

let srv: Server;
const open: Client[] = [];

beforeEach(async () => {
  srv = await startServer();
});
afterEach(async () => {
  dice.length = 0;
  open.splice(0).forEach((c) => c.close());
  await srv.close();
});

const tokOf = (m: ServerMessage): Token | null =>
  m.type === 'upsert' && m.kind === 'token' ? (m.item as Token) : null;
const charOf = (m: ServerMessage): Character | null =>
  m.type === 'upsert' && m.kind === 'character' ? (m.item as Character) : null;
const msgOf = (m: ServerMessage): Message | null => (m.type === 'message' ? m.item : null);
const combatOf = (m: ServerMessage) => (m.type === 'combat' ? m.state : null);

async function setup(templateId = 'dnd5e', values: Character['values'] = {}) {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm, true);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  open.push(g, a);
  const alexId = a.state.me.playerId!;
  const sceneId = g.state.adventure.activeSceneId!;
  const figure = async (name: string, ownerPlayerId: string | null, x: number) => {
    const c = charOf(
      await g.act(
        { type: 'character.create', name, templateId, ownerPlayerId },
        (m) => charOf(m)?.name === name,
      ),
    )!;
    await g.act(
      { type: 'character.update', id: c.id, values: { hp: 30, hpMax: 30, ac: 12, ...values } },
      (m) => charOf(m)?.id === c.id && charOf(m)!.values['hp'] === 30,
    );
    const token = {
      sceneId,
      name,
      assetId: null,
      color: '#aa3333',
      x,
      y: 100,
      size: 1,
      hidden: false,
      ownerPlayerId,
    };
    const t = tokOf(
      await g.act({ type: 'token.create', ...token }, (m) => tokOf(m)?.name === name),
    )!;
    await g.act(
      { type: 'token.update', id: t.id, characterId: c.id },
      (m) => tokOf(m)?.id === t.id && tokOf(m)?.hp === 30,
    );
    return { c, t };
  };
  const ada = await figure('Ada', alexId, 100);
  const orc = await figure('Ork', null, 160);
  const add = async (id: string, mods: EffectMods, more: Partial<TokenEffect> = {}) =>
    tokOf(
      await g.act(
        {
          type: 'effect.add',
          tokenIds: [id],
          name: 'Hausregel',
          icon: '🔥',
          rounds: 3,
          mods,
          ...more,
        },
        (m) => tokOf(m)?.id === id && !!tokOf(m)!.effects,
      ),
    )!.effects!.at(-1)!;
  const fight = async () => {
    await g.act(
      {
        type: 'combat.add',
        entries: [
          { name: 'Ada', tokenId: ada.t.id, characterId: ada.c.id, hidden: false, initiative: 20 },
          { name: 'Ork', tokenId: orc.t.id, characterId: orc.c.id, hidden: false, initiative: 5 },
        ],
      },
      (m) => (combatOf(m)?.combatants.length ?? 0) === 2,
    );
    await g.act({ type: 'combat.start' }, (m) => !!combatOf(m)?.active);
  };
  return { g, a, gm, adv, ada, orc, add, fight };
}

/** Nächster Wurf im Protokoll nach einer Nachricht. */
const rollAfter = async (c: Client, send: Parameters<Client['send']>[0], sees = c) => {
  const seen = sees.next((m) => !!msgOf(m)?.roll);
  c.send(send);
  return msgOf(await seen)!;
};

describe('Eigene Effekte', () => {
  it('rechnet in Angriff, Schaden und RK; Verdecktes bleibt bei der SL', async () => {
    const { g, a, ada, orc, add } = await setup();
    await add(ada.t.id, { attack: '+50', damage: '+7', attackMode: 'advantage' }, { hidden: true });
    await add(orc.t.id, { ac: 3 });
    const attack: Parameters<Client['send']>[0] = {
      type: 'dice.roll',
      expression: '1d20',
      as: ada.c.id,
      label: 'Hieb',
      hidden: false,
      attack: { targetIds: [orc.t.id], damage: '1' },
    };
    const gmSees = g.next((m) => !!msgOf(m)?.attack);
    const seen = await rollAfter(a, attack);
    expect(seen.roll!.expression).toMatch(/kh1.*\+50/);
    // Spieler erfahren den verdeckten Grund nicht.
    expect(seen.attack!.advantage).toBeUndefined();
    const full = msgOf(await gmSees)!;
    expect(full.attack!.advantage!.sources).toEqual([
      { reason: 'effect', effect: 'advantage', secret: true },
    ]);
    expect(full.attack!.targets[0]!.ac).toBe(15);
    expect(full.attack!.damage!.total).toBeGreaterThanOrEqual(8);
  });

  it('rechnet in Rettungswürfe und Proben, vom Bogen und angefordert', async () => {
    const { g, a, ada, add } = await setup();
    await add(ada.t.id, { save: '+2', check: '+1d4', checkMode: 'disadvantage' });
    const roll = (rollKind: 'save' | 'check') =>
      rollAfter(a, {
        type: 'dice.roll',
        expression: '1d20',
        as: ada.c.id,
        rollKind,
        hidden: false,
      });
    expect((await roll('save')).roll!.expression).toBe('1d20+2');
    expect((await roll('check')).roll!.expression).toBe('2d20kl1+1d4');
    const asked = msgOf(
      await g.act(
        { type: 'check.request', field: 'perception', characterIds: [ada.c.id], dc: 10 },
        (m) => !!msgOf(m)?.check,
      ),
    )!;
    const done = a.next((m) => !!msgOf(m)?.check?.targets[0]?.roll);
    a.send({ type: 'check.roll', messageId: asked.id, characterIds: [ada.c.id] });
    expect(msgOf(await done)!.check!.targets[0]!.roll!.expression).toMatch(/kl1.*\+1d4$/);
  });

  it('wirkt zu Beginn des eigenen Zugs, zählt herunter und endet mit Meldung', async () => {
    const { g, orc, add, fight } = await setup('dnd5e', { immune: '' });
    await fight();
    await add(orc.t.id, { turn: { kind: 'damage', roll: '4' } }, { rounds: 2 });
    const hurt = g.next((m) => tokOf(m)?.id === orc.t.id && tokOf(m)!.hp === 26);
    g.send({ type: 'combat.next' });
    expect(tokOf(await hurt)!.effects![0]!.rounds).toBe(2);
    // Erst am Ende des eigenen Zugs ist eine Runde um.
    await g.act(
      { type: 'combat.next' },
      (m) => tokOf(m)?.id === orc.t.id && tokOf(m)!.effects?.[0]?.rounds === 1,
    );
    await g.act({ type: 'combat.next' }, (m) => tokOf(m)?.id === orc.t.id && tokOf(m)!.hp === 22);
    const over = g.next((m) => msgOf(m)?.i18n?.key === 'logEffectEnded');
    const gone = g.next((m) => tokOf(m)?.id === orc.t.id && !tokOf(m)!.effects);
    g.send({ type: 'combat.next' });
    await over;
    expect(tokOf(await gone)!.hp).toBe(22);
  });

  it('heilt nicht über das Maximum und läuft außerhalb des Kampfs mit der Spielzeit ab', async () => {
    const { g, ada, add, fight } = await setup();
    await add(ada.t.id, { turn: { kind: 'heal', roll: '5' } }, { rounds: 100 });
    await g.act(
      { type: 'token.hpDelta', ids: [ada.t.id], delta: -3 },
      (m) => tokOf(m)?.id === ada.t.id && tokOf(m)!.hp === 27,
    );
    const healed = g.next((m) => tokOf(m)?.id === ada.t.id && tokOf(m)!.hp === 30);
    await fight();
    await healed;
    await g.act({ type: 'combat.end' }, (m) => combatOf(m)?.active === false);
    const gone = g.next((m) => tokOf(m)?.id === ada.t.id && !tokOf(m)!.effects);
    g.send({ type: 'time.advance', seconds: 3600 });
    await gone;
  });

  it('Spieler: sehen Verdecktes nie, Zahlen nur an der Gruppe, dürfen nichts ändern', async () => {
    const { g, a, ada, orc, add } = await setup();
    const own = a.next((m) => tokOf(m)?.id === ada.t.id && !!tokOf(m)!.effects);
    await add(ada.t.id, { ac: 2 });
    expect(tokOf(await own)!.effects![0]!.mods).toEqual({ ac: 2 });
    const foe = a.next((m) => tokOf(m)?.id === orc.t.id && !!tokOf(m)!.effects);
    await add(orc.t.id, { ac: 9 }, { hidden: true });
    const second = await add(orc.t.id, { ac: 2 });
    expect(tokOf(await foe)!.effects).toEqual([{ ...second, mods: {} }]);
    const denied = a.next((m) => m.type === 'error');
    a.send({ type: 'effect.remove', tokenId: ada.t.id, effectId: 'x' });
    await denied;
    await g.act(
      { type: 'effect.remove', tokenId: orc.t.id, effectId: second.id },
      (m) => tokOf(m)?.id === orc.t.id && tokOf(m)!.effects?.length === 1,
    );
  });

  it('Vorlagen: gleicher Name ersetzt, nur die SL bekommt sie', async () => {
    const { g, a, gm, adv } = await setup();
    const save = (ac: number) =>
      g.act(
        { type: 'effect.template.save', name: 'Segen', icon: '🍀', rounds: null, mods: { ac } },
        (m) => m.type === 'effectTemplates' && m.state[0]?.mods.ac === ac,
      );
    let leaked = false;
    void a
      .next((m) => m.type === 'effectTemplates')
      .then(
        () => (leaked = true),
        () => undefined,
      );
    await save(1);
    await save(2);
    expect(leaked).toBe(false);
    const again = await Client.connect(srv.base, adv.id, gm);
    open.push(again);
    expect(again.state.effectTemplates).toHaveLength(1);
    expect(a.state.effectTemplates).toBeUndefined();
    const id = again.state.effectTemplates![0]!.id;
    await g.act(
      { type: 'effect.template.remove', id },
      (m) => m.type === 'effectTemplates' && m.state.length === 0,
    );
  });

  it('Delta Green: Vorteil auf Proben hebt den Zielwert', async () => {
    const { a, ada, add } = await setup('deltagreen', { alertness: 40 });
    await add(ada.t.id, { checkMode: 'advantage' });
    const m = await rollAfter(a, {
      type: 'dice.roll',
      expression: 'd100',
      as: ada.c.id,
      field: 'alertness',
      hidden: false,
    });
    expect(m.target).toBe(60);
  });

  it('Mörk Borg: Abwehr des Gegners erhöht die DR, sein Angriffsbonus erschwert die Abwehr', async () => {
    const { g, a, ada, orc, add } = await setup('morkborg', { agility: 0, strength: 0 });
    for (const { c } of [ada, orc])
      await g.act(
        {
          type: 'character.update',
          id: c.id,
          items: [
            {
              kind: 'item',
              name: 'Schwert',
              qty: 1,
              note: '',
              roll: '1W6',
              uses: null,
              usesMax: null,
              weapon: 'str',
            },
          ],
        },
        (m) => charOf(m)?.id === c.id && charOf(m)!.items.length === 1,
      );
    const strike = (c: Client, as: string, targetId: string) => {
      const seen = g.next((m) => !!msgOf(m)?.attack?.mb);
      // Kein Patzer: Eine 1 zerbräche die Waffe vor dem nächsten Schlag.
      if (c === a) dice.push(10);
      c.send({ type: 'mb.attack', as, targetId, label: 'Schwert' });
      return seen.then((m) => msgOf(m)!);
    };
    const plain = (await strike(a, ada.c.id, orc.t.id)).attack!.mb!.dr;
    await add(orc.t.id, { ac: 4, attack: '+2' });
    expect((await strike(a, ada.c.id, orc.t.id)).attack!.mb!.dr).toBe(plain + 4);
    const announced = await strike(g, orc.t.id, ada.t.id);
    const roll = await rollAfter(a, { type: 'mb.defend', messageId: announced.id });
    expect(roll.roll!.expression).toMatch(/-2$/);
  });

  it('entfernt den Effekt an allen Figuren desselben Charakters', async () => {
    const { g, a, ada, add } = await setup();
    const { id: _id, conditions: _c, ...look } = ada.t;
    const twin = tokOf(
      await g.act(
        { type: 'token.create', ...look, name: 'Ada 2' } as Parameters<Client['send']>[0],
        (m) => tokOf(m)?.name === 'Ada 2',
      ),
    )!;
    await g.act(
      { type: 'token.update', id: twin.id, characterId: ada.c.id },
      (m) => tokOf(m)?.id === twin.id && tokOf(m)?.characterId === ada.c.id,
    );
    const e = await add(ada.t.id, { save: '+2' });
    await g.act(
      { type: 'effect.remove', tokenId: twin.id, effectId: e.id },
      (m) => tokOf(m)?.id === ada.t.id && !tokOf(m)!.effects,
    );
    const m = await rollAfter(a, {
      type: 'dice.roll',
      expression: '1d20',
      as: ada.c.id,
      rollKind: 'save',
      hidden: false,
    });
    expect(m.roll!.expression).toBe('1d20');
  });
});
