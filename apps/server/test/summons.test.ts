import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Character, Combat, ServerMessage, Token } from '@vtt/shared';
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
const removed = (kind: string, id: string) => (m: ServerMessage) =>
  m.type === 'remove' && m.kind === kind && m.id === id;

/** Alle Figuren mit Beschwörung, die ein Client bisher gesehen hat (letzter Stand je ID). */
function summoned(c: Client): Map<string, Token> {
  const out = new Map<string, Token>();
  for (const m of c.messages) {
    const t = tokOf(m);
    if (t?.summon) out.set(t.id, t);
    if (m.type === 'remove' && m.kind === 'token') out.delete(m.id);
  }
  return out;
}

async function setup(withCombat = true) {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm, true);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  open.push(g, a);
  const alexId = a.state.me.playerId!;
  const sceneId = g.state.adventure.activeSceneId!;
  const ada = charOf(
    await g.act(
      { type: 'character.create', name: 'Ada', templateId: 'dnd5e', ownerPlayerId: alexId },
      (m) => charOf(m)?.name === 'Ada',
    ),
  )!;
  await g.act(
    { type: 'character.update', id: ada.id, values: { hp: 30, hpMax: 30, wis: 14 } },
    (m) => charOf(m)?.id === ada.id && charOf(m)!.values['hp'] === 30,
  );
  const adaTok = tokOf(
    await g.act(
      {
        type: 'token.create',
        sceneId,
        name: 'Ada',
        assetId: null,
        color: '#3366aa',
        x: 300,
        y: 300,
        size: 1,
        hidden: false,
        ownerPlayerId: alexId,
      },
      (m) => tokOf(m)?.name === 'Ada' && tokOf(m)!.characterId === ada.id,
    ),
  )!;
  if (withCombat) {
    await g.act(
      {
        type: 'combat.add',
        entries: [
          { name: 'Ada', tokenId: adaTok.id, characterId: ada.id, hidden: false, initiative: 15 },
          { name: 'Ork', tokenId: null, characterId: null, hidden: false, initiative: 20 },
        ],
      },
      (m) => (combatOf(m)?.combatants.length ?? 0) === 2,
    );
    await g.act({ type: 'combat.start' }, (m) => !!combatOf(m)?.active);
  }
  return { g, a, ada, adaTok, alexId };
}

describe('Beschwörungen', () => {
  it('Spirituelle Waffe: gehört dem Spieler, folgt der Initiative, endet mit dem Kampf', async () => {
    const { g, a, ada, alexId } = await setup();
    const gmSees = g.next((m) => tokOf(m)?.summon?.key === 'spiritualWeapon');
    const playerSees = a.next((m) => tokOf(m)?.summon?.key === 'spiritualWeapon');
    const gmCombat = g.next((m) => (combatOf(m)?.combatants.length ?? 0) === 3);
    const playerCombat = a.next((m) => (combatOf(m)?.combatants.length ?? 0) === 3);
    a.send({
      type: 'summon.cast',
      label: 'Spirituelle Waffe',
      as: ada.id,
      summon: 'spiritualWeapon',
      cost: 'bonus',
    });
    const weapon = tokOf(await gmSees)!;
    expect(weapon.ownerPlayerId).toBe(alexId);
    expect(weapon.summon).toEqual({ key: 'spiritualWeapon', caster: ada.id, rounds: 10 });
    // Spieler erfahren den Wirker nicht.
    expect(tokOf(await playerSees)!.summon!.caster).toBeNull();
    const list = combatOf(await gmCombat)!.combatants;
    expect(list.map((c) => c.name)).toEqual(['Ork', 'Ada', 'Spirituelle Waffe']);
    expect(list[2]!.initiative).toBe(15);
    expect(list[2]!.follows).toBe(ada.id);
    expect(combatOf(await playerCombat)!.combatants[2]!.follows).toBeUndefined();

    const gone = g.next(removed('token', weapon.id));
    g.send({ type: 'combat.end' });
    await gone;
  });

  it('Spirituelle Waffe braucht im Regelstand 2024 Konzentration', async () => {
    const { g, a, ada } = await setup(false);
    const before = g.messages.length;
    g.send({ type: 'edition.set', edition: '2024' });
    await g.settle(before);
    const appeared = g.next((m) => tokOf(m)?.summon?.key === 'spiritualWeapon');
    const focused = g.next(
      (m) => charOf(m)?.id === ada.id && charOf(m)!.conditions.includes('concentrating'),
    );
    a.send({
      type: 'summon.cast',
      label: 'Spirituelle Waffe',
      as: ada.id,
      summon: 'spiritualWeapon',
      cost: 'bonus',
    });
    const weapon = tokOf(await appeared)!;
    await focused;
    const gone = g.next(removed('token', weapon.id));
    g.send({ type: 'character.update', id: ada.id, conditions: [] });
    await gone;
    // „Tiere beschwören“ setzt 2024 keine Tiere mehr.
    const refused = a.next((m) => m.type === 'error' && m.code === 'summonForm');
    a.send({
      type: 'summon.cast',
      label: 'Tiere beschwören',
      as: ada.id,
      summon: 'conjureAnimals',
      entryId: 'srd-m-wolf',
    });
    await refused;
    // Der Vertraute kommt mit den Werten von 2024, die alten nimmt der Server nicht mehr an.
    const familiar = {
      ...{ type: 'summon.cast', label: 'Vertrauten finden', as: ada.id },
      ...{ summon: 'findFamiliar' },
    } as const;
    const outdated = a.next((m) => m.type === 'error' && m.code === 'summonForm');
    a.send({ ...familiar, entryId: 'srd-m-owl' });
    await outdated;
    const owl = g.next((m) => tokOf(m)?.summon?.key === 'findFamiliar');
    a.send({ ...familiar, entryId: 'srd24-m-owl' });
    expect(tokOf(await owl)!.name).toBe('Eule');
  });

  it('Tiere beschwören: acht Wölfe, enden mit der Konzentration', async () => {
    const { g, a, ada } = await setup(false);
    const since = g.messages.length;
    const focused = a.next(
      (m) => charOf(m)?.id === ada.id && charOf(m)!.conditions.includes('concentrating'),
    );
    a.send({
      type: 'summon.cast',
      label: 'Tiere beschwören',
      as: ada.id,
      summon: 'conjureAnimals',
      entryId: 'srd-m-wolf',
    });
    await focused;
    await g.settle(since, 300);
    const wolves = [...summoned(g).values()];
    expect(wolves).toHaveLength(8);
    expect(wolves.every((w) => w.characterId && w.summon?.key === 'conjureAnimals')).toBe(true);
    // Die Bögen der Wölfe gehören dem Spieler (er würfelt ihre Angriffe).
    const wolfSheets = new Set(wolves.map((w) => w.characterId));
    const owned = a.messages.map(charOf).filter((c) => c && wolfSheets.has(c.id));
    expect(new Set(owned.map((c) => c!.id)).size).toBe(8);

    const before = g.messages.length;
    a.send({ type: 'character.update', id: ada.id, conditions: [] });
    await g.settle(before, 300);
    expect(summoned(g).size).toBe(0);
  });

  it('Vertrauter: falsche Gestalt abgelehnt, bei 0 TP verschwunden', async () => {
    const { g, a, ada } = await setup(false);
    const err = await a.act(
      {
        type: 'summon.cast',
        label: 'Vertrauten finden',
        as: ada.id,
        summon: 'findFamiliar',
        entryId: 'srd-m-dire-wolf',
      },
      (m) => m.type === 'error',
    );
    expect(err.type === 'error' && err.code).toBe('summonForm');

    const owl = tokOf(
      await a.act(
        {
          type: 'summon.cast',
          label: 'Vertrauten finden',
          as: ada.id,
          summon: 'findFamiliar',
          entryId: 'srd-m-owl',
        },
        (m) => tokOf(m)?.summon?.key === 'findFamiliar' && tokOf(m)!.hp === 1,
      ),
    )!;
    expect(owl.summon!.rounds).toBeNull();
    const gone = g.next(removed('token', owl.id));
    a.send({ type: 'token.hpDelta', ids: [owl.id], delta: -3 });
    await gone;
  });

  it('verdeckt beschworen: Spieler bekommen weder Figur noch Bogen', async () => {
    const { g, a, adaTok } = await setup(false);
    const since = a.messages.length;
    const owl = tokOf(
      await g.act(
        {
          type: 'summon.cast',
          label: 'Vertrauten finden',
          as: adaTok.id,
          summon: 'findFamiliar',
          entryId: 'srd-m-owl',
          hidden: true,
        },
        (m) => tokOf(m)?.summon?.key === 'findFamiliar' && !!tokOf(m)!.characterId,
      ),
    )!;
    expect(owl.ownerPlayerId).toBeNull();
    expect(owl.hidden).toBe(true);
    const seen = await a.settle(since, 300);
    expect(seen.some((m) => tokOf(m)?.id === owl.id)).toBe(false);
    expect(seen.some((m) => charOf(m)?.id === owl.characterId)).toBe(false);
  });

  it('Begleiter: Bogen am Charakter, Figur daneben, Initiative wie der Charakter', async () => {
    const { g, a, ada, adaTok } = await setup();
    const since = a.messages.length;
    a.send({ type: 'companion.add', characterId: ada.id, entryId: 'srd-m-wolf' });
    const fresh = await a.settle(since, 300);
    const sheet = fresh.map(charOf).find((c) => c?.companionOf)!;
    expect(sheet.companionOf).toBe(ada.id);
    const tok = fresh.map(tokOf).find((t) => t?.name === sheet.name)!;
    expect(Math.abs(tok.x - adaTok.x) + Math.abs(tok.y - adaTok.y)).toBeGreaterThan(0);

    const combat = combatOf(
      await g.act(
        {
          type: 'combat.add',
          entries: [{ name: sheet.name, tokenId: tok.id, characterId: sheet.id, hidden: false }],
        },
        (m) => (combatOf(m)?.combatants.length ?? 0) === 3,
      ),
    )!;
    expect(combat.combatants.map((c) => c.name)).toEqual(['Ork', 'Ada', sheet.name]);
    expect(combat.combatants[2]!.initiative).toBe(15);

    // Spieler dürfen keine fremden Gestalten wählen.
    const err = await a.act(
      { type: 'companion.add', characterId: ada.id, entryId: 'srd-m-adult-red-dragon' },
      (m) => m.type === 'error',
    );
    expect(err.type === 'error' && err.code).toBe('summonForm');

    const gone = g.next(removed('character', sheet.id));
    a.send({ type: 'companion.remove', id: sheet.id });
    await gone;
  });
});
