import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Character, ClientMessage, Message, ServerMessage, Token } from '@vtt/shared';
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
const errCode = (m: ServerMessage) => (m.type === 'error' ? m.code : null);
const itemOf = (c: Character, name: string) => c.items.find((i) => i.name === name)!;

const ADA = {
  hp: 30,
  hpMax: 30,
  ac: 16,
  spellDc: 15,
  slotMax3: 2,
};
const COUNTERSPELL = {
  kind: 'ability' as const,
  name: 'Gegenzauber',
  qty: 1,
  note: 'Reaktion',
  roll: '',
  uses: null,
  usesMax: null,
  level: 3,
};

/** SL, Spieler Alex mit Ada (Gegenzauber) und ein Monster aus dem Kompendium daneben. */
async function setup(entryId: string, hidden = false) {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm, true);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  open.push(g, a);
  const owner = a.state.me.playerId!;
  const sceneId = g.state.adventure.activeSceneId!;
  const scene = g.state.scenes.find((s) => s.id === sceneId)!;
  g.send({ type: 'fog.update', sceneId, enabled: false });
  const at = (n: number) => ({ x: (n + 60.5) * scene.gridSize, y: 2.5 * scene.gridSize });
  const ada = charOf(
    await g.act(
      { type: 'character.create', name: 'Ada', templateId: 'dnd5e', ownerPlayerId: owner },
      (m) => charOf(m)?.name === 'Ada',
    ),
  )!;
  await g.act(
    { type: 'character.update', id: ada.id, values: ADA, items: [COUNTERSPELL] },
    (m) => charOf(m)?.items.length === 1,
  );
  const look = { size: 1, hidden: false, assetId: null, color: '#3366aa', ownerPlayerId: owner };
  const adaTok = tokOf(
    await g.act(
      { type: 'token.create', sceneId, name: 'Ada', ...look, ...at(2) },
      (m) => tokOf(m)?.name === 'Ada',
    ),
  )!;
  await g.act(
    { type: 'token.update', id: adaTok.id, characterId: ada.id },
    (m) => tokOf(m)?.characterId === ada.id,
  );
  const tok = tokOf(
    await g.act(
      { type: 'compendium.spawn', entryId, sceneId, ...at(4), hidden, assetId: null },
      (m) => !!tokOf(m)?.characterId && tokOf(m)!.id !== adaTok.id,
    ),
  )!;
  const id = tok.characterId!;
  // Neben Ada außerhalb der Karte: Dort steht keine Wand dazwischen.
  g.send({ type: 'token.move', id: tok.id, ...at(4) });
  await g.settle(g.messages.length);
  const entries = [
    { name: 'Monster', tokenId: tok.id, characterId: id, hidden, initiative: 20 },
    { name: 'Ada', tokenId: adaTok.id, characterId: ada.id, hidden: false, initiative: 5 },
  ];
  await g.act({ type: 'combat.add', entries }, (m) => m.type === 'combat');
  await g.act({ type: 'combat.start' }, (m) => m.type === 'combat' && m.state.active);
  const sheet = async () => {
    await g.settle(g.messages.length);
    return g.messages
      .map(charOf)
      .filter((c) => c?.id === id)
      .at(-1)!;
  };
  return { g, a, id, ada, adaTok, tok, sheet };
}

const plain = (as: string, item: string, extra: object = {}): ClientMessage => ({
  type: 'spell.use',
  label: item,
  as,
  use: { item },
  ...extra,
});
const fireball = (as: string, targetIds: string[], hidden?: boolean): ClientMessage => ({
  type: 'spell.cast',
  label: 'Feuerball',
  as,
  ability: 'dex',
  dc: 14,
  half: true,
  damage: '8d6',
  targetIds,
  use: { item: 'Feuerball', slot: 3 },
  ...(hidden ? { hidden } : {}),
});

describe('Monster zaubern', () => {
  it('Magier bringt Zauber mit; Feuerball kostet den Platz und lässt sich kontern', async () => {
    const { g, a, id, adaTok, sheet } = await setup('srd-m-mage');
    expect((await sheet()).values).toMatchObject({ spellDc: 14, slot3: 3 });
    const cast = msgOf(
      await g.act(fireball(id, [adaTok.id]), (m) => msgOf(m)?.text === 'Feuerball'),
    )!;
    expect(cast.reactions).toMatchObject({ level: 3, offers: [{ spell: 'counterspell' }] });
    expect((await sheet()).values['slot3']).toBe(2);
    await a.act(
      { type: 'reaction.cast', messageId: cast.id, tokenId: adaTok.id, spell: 'counterspell' },
      (m) => m.type === 'message' && msgOf(m)?.kind === 'system',
    );
  });

  it('verborgen gewirkt: Spieler sehen weder Zauber noch Konter-Angebot', async () => {
    const { g, a, id, adaTok, sheet } = await setup('srd-m-mage', true);
    const cast = msgOf(
      await g.act(fireball(id, [adaTok.id], true), (m) => msgOf(m)?.text === 'Feuerball'),
    )!;
    expect(cast.hidden).toBe(true);
    expect(cast.reactions ?? null).toBeNull();
    await g.act(
      plain(id, 'Nebelschritt', { hidden: true, use: { item: 'Nebelschritt', slot: 2 } }),
      (m) => msgOf(m)?.text === 'Nebelschritt',
    );
    expect((await sheet()).values['slot2']).toBe(2);
    await a.settle(0);
    expect(JSON.stringify(a.messages)).not.toMatch(/Feuerball|Nebelschritt|Zauberwirken/);
  });

  it('Angeborenes: „3/Tag“ zählt herunter, „beliebig oft“ nie, beides mit Grad', async () => {
    const { g, id, sheet } = await setup('srd-m-couatl');
    expect(itemOf(await sheet(), 'Schild').uses).toBe(3);
    const cast = (item: string) =>
      g.act(plain(id, item), (m) => msgOf(m)?.text === item).then((m) => msgOf(m)!);
    expect((await cast('Traum')).reactions?.level).toBe(5);
    expect((await cast('Magie entdecken')).reactions?.level).toBe(1);
    const c = await sheet();
    expect(itemOf(c, 'Traum').uses).toBe(0);
    expect(itemOf(c, 'Magie entdecken')).toMatchObject({ atWill: true, uses: null });
    const err = await g.act(plain(id, 'Traum'), (m) => m.type === 'error');
    expect(errCode(err)).toBe('noUses');
  });

  it('Couatl reagiert mit Schild aus „3/Tag“ statt aus einem Zauberplatz', async () => {
    const { g, id, ada, tok, sheet } = await setup('srd-m-couatl');
    await g.act(
      { type: 'character.update', id, values: { ac: 18 } },
      (m) => charOf(m)?.values['ac'] === 18,
    );
    // Angreifen, bis Schild den Treffer abwenden kann (18–22 gegen RK 18, je Wurf 25 %).
    let hit: Message | null = null;
    for (let i = 0; i < 80 && !hit; i++) {
      const m = msgOf(
        await g.act(
          {
            type: 'dice.roll',
            expression: 'd20+8',
            label: 'Dolch',
            as: ada.id,
            attack: { targetIds: [tok.id], damage: '1d4' },
          },
          (x) => msgOf(x)?.kind === 'roll',
        ),
      )!;
      if (m.reactions?.offers?.length) hit = m;
    }
    expect(hit?.reactions?.offers).toMatchObject([{ spell: 'shield', tokenId: tok.id }]);
    g.send({ type: 'reaction.cast', messageId: hit!.id, tokenId: tok.id, spell: 'shield' });
    expect(itemOf(await sheet(), 'Schild').uses).toBe(2);
  });

  it('spell.use nur für Zauber des eigenen Bogens', async () => {
    const { g, a, id, ada } = await setup('srd-m-mage');
    const denied = async (c: Client, msg: ClientMessage) =>
      errCode(await c.act(msg, (m) => m.type === 'error'));
    expect(await denied(g, plain(id, 'Wunsch'))).toBe('forbidden');
    expect(await denied(a, plain(id, 'Nebelschritt'))).toBeTruthy();
    expect(await denied(a, { type: 'compendium.spells', characterId: ada.id })).toBeTruthy();
  });

  it('vorhandener Bogen: Zauber aus dem Text übernehmen', async () => {
    const { g, id, ada } = await setup('srd-m-mage');
    await g.act(
      { type: 'character.update', id, items: [] },
      (m) => charOf(m)?.id === id && !charOf(m)!.items.length,
    );
    const c = charOf(
      await g.act(
        { type: 'compendium.spells', characterId: id, lang: 'en' },
        (m) => charOf(m)?.id === id && charOf(m)!.items.length > 0,
      ),
    )!;
    expect(itemOf(c, 'Fireball')).toMatchObject({ level: 3, save: { ability: 'dex' } });
    const err = await g.act(
      { type: 'compendium.spells', characterId: ada.id },
      (m) => m.type === 'error',
    );
    expect(errCode(err)).toBe('noMonsterSpells');
  });

  it('Regelstand 2024: Zauber kommen in der neuen Fassung', async () => {
    const { g, id, sheet } = await setup('srd-m-couatl');
    expect(itemOf(await sheet(), 'Wunden heilen').roll).toContain('1d8');
    g.send({ type: 'edition.set', edition: '2024' });
    await g.act(
      { type: 'character.update', id, items: [] },
      (m) => charOf(m)?.id === id && !charOf(m)!.items.length,
    );
    await g.act(
      { type: 'compendium.spells', characterId: id },
      (m) => charOf(m)?.id === id && charOf(m)!.items.length > 0,
    );
    expect(itemOf(await sheet(), 'Wunden heilen').roll).toContain('2d8');
  });
});
