import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Character, Combat, DamageType, ServerMessage, SummonKey, Token } from '@vtt/shared';
import { tokenDefense } from '../src/damage';
import { previewRefresh, type RefreshCtx } from '../src/refresh';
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
      type: 'summon.cast',
      label: 'Vertrauten finden',
      as: ada.id,
      summon: 'findFamiliar',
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

describe('Beschworene Wesen mit Werten je Grad (2024)', () => {
  const ability = (name: string, level: number) => ({
    kind: 'ability' as const,
    name,
    qty: 1,
    note: '',
    roll: '',
    uses: null,
    usesMax: null,
    level,
  });
  /** Ada (Weisheit 20, Übung 3) mit Plätzen Grad 4 und 6. */
  async function setup2024() {
    const t = await setup(false);
    t.g.send({ type: 'edition.set', edition: '2024' });
    await t.g.act(
      {
        type: 'character.update',
        id: t.ada.id,
        values: { spellAbility: 'wis', wis: 20, prof: 3, slotMax4: 1, slotMax6: 1 },
        items: [
          ability('Reittier finden', 2),
          ability('Heilendes Wort', 1),
          ability('Drachen herbeirufen', 5),
          ability('Gegenstände beleben', 5),
        ],
      },
      (m) => charOf(m)?.id === t.ada.id && charOf(m)!.items.length === 4,
    );
    const cast = async (summon: SummonKey, item: string, entryId: string, slot?: number) => {
      const since = t.g.messages.length;
      t.a.send({
        type: 'summon.cast',
        label: item,
        as: t.ada.id,
        summon,
        entryId,
        ...(slot ? { use: { item, slot } } : {}),
      });
      await t.g.settle(since, 300);
      const news = t.g.messages.slice(since);
      return [...summoned(t.g).values()]
        .filter((x) => x.summon!.key === summon)
        .map((tok) => ({
          tok,
          sheet: news
            .map(charOf)
            .filter((c) => c?.id === tok.characterId)
            .at(-1),
        }));
    };
    return { ...t, cast };
  }

  it('Reittier: Werte aus dem bezahlten Platz, verschwindet mit dem Tod des Wirkers', async () => {
    const { g, ada, alexId, cast } = await setup2024();
    const [steed] = await cast('findSteed', 'Reittier finden', 'spirit-steed-fey', 4);
    expect(steed!.tok).toMatchObject({ hp: 45, hpMax: 45, ownerPlayerId: alexId, size: 2 });
    expect(steed!.tok.summon).toEqual({ key: 'findSteed', caster: ada.id, rounds: null });
    expect(steed!.sheet!.values).toMatchObject({ ac: 14, hp: 45, flySpeed: 18 });
    expect(steed!.sheet!.quickRolls[0]!.expression).toBe('d20+8');

    const gone = g.next(removed('token', steed!.tok.id));
    g.send({ type: 'character.update', id: ada.id, conditions: ['dead'] });
    await gone;
  });

  it('Spieler: nur mit dem Zauber im Bogen und gegen seinen Platz', async () => {
    const { a, ada, cast } = await setup2024();
    const [steed] = await cast('findSteed', 'Reittier finden', 'spirit-steed-fey', 4);
    const seen = a.messages.map(tokOf).filter((t) => t?.id === steed!.tok.id);
    expect(seen.length).toBeGreaterThan(0);
    const insect = { summon: 'giantInsect', entryId: 'spirit-insect-wasp' } as const;
    const dragon = { summon: 'summonDragon', entryId: 'spirit-dragon-fire' } as const;
    for (const extra of [insect, dragon, { ...dragon, use: { item: 'Heilendes Wort', slot: 4 } }]) {
      const err = await a.act(
        { type: 'summon.cast', label: 'x', as: ada.id, ...extra },
        (m) => m.type === 'error',
      );
      expect(err.type === 'error' && err.code).toBe('forbidden');
    }
  });

  it('Reittier geht auch beim Tod durch Erschöpfung; Resistenz bleibt SL-Wissen', async () => {
    const { g, a, ada, cast } = await setup2024();
    const [dragon] = await cast('summonDragon', 'Drachen herbeirufen', 'spirit-dragon-fire', 6);
    expect(dragon!.tok.summon!.shares).toBe('fire');
    const seen = a.messages.map(tokOf).filter((t) => t?.id === dragon!.tok.id);
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((t) => t!.summon?.shares === undefined)).toBe(true);
    const [steed] = await cast('findSteed', 'Reittier finden', 'spirit-steed-fey', 4);
    const gone = g.next(removed('token', steed!.tok.id));
    g.send({ type: 'character.update', id: ada.id, values: { exhaustion: 6 } });
    await gone;
  });

  it('Drache: Wirker wird gegen seine Art resistent, bis der Zauber endet', async () => {
    const { g, ada, adaTok, cast } = await setup2024();
    const [dragon] = await cast('summonDragon', 'Drachen herbeirufen', 'spirit-dragon-fire', 6);
    expect(dragon!.sheet!.values).toMatchObject({ ac: 20, hp: 60 });
    const defense = (type: DamageType) => tokenDefense(srv.db, g.state.adventure.id, adaTok, type);
    expect(defense('fire')).toBe('resist');
    expect(defense('cold')).toBeNull();
    const gone = g.next(removed('token', dragon!.tok.id));
    g.send({ type: 'character.update', id: ada.id, conditions: [] });
    await gone;
    expect(defense('fire')).toBeNull();
  });

  it('Auffrischen hält das Insekt nicht für das gleichnamige Tier im Kompendium', async () => {
    const { g, ada, cast } = await setup2024();
    await g.act(
      { type: 'character.update', id: ada.id, items: [ability('Rieseninsekt', 4)] },
      (m) => charOf(m)?.id === ada.id && charOf(m)!.items.length === 1,
    );
    const [spider] = await cast('giantInsect', 'Rieseninsekt', 'spirit-insect-spider', 4);
    expect(spider!.sheet!.name).toBe('Riesenspinne');
    srv.db.prepare('UPDATE characters SET owner_player_id = NULL').run();
    const ctx = { db: srv.db, advId: g.state.adventure.id } as RefreshCtx;
    const ids = previewRefresh(ctx, {}).sheets.map((x) => x.id);
    expect(ids).not.toContain(spider!.sheet!.id);
  });

  it('Gegenstände: Anzahl nach Zaubermodifikator und Größe; Kompendium-Monster abgelehnt', async () => {
    const { g, a, ada, cast } = await setup2024();
    const large = await cast('animateObjects', 'Gegenstände beleben', 'spirit-object-large', 6);
    expect(large.map((x) => x.tok.hp)).toEqual([20, 20]);
    for (const client of [a, g]) {
      const err = await client.act(
        {
          type: 'summon.cast',
          label: 'Reittier finden',
          as: ada.id,
          summon: 'findSteed',
          entryId: 'srd24-m-wolf',
        },
        (m) => m.type === 'error',
      );
      expect(err.type === 'error' && err.code).toBe('summonForm');
    }
  });
});
