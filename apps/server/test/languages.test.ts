import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ServerMessage } from '@vtt/shared';
import { createAdventure, joinPlayer, setupGm, startServer, Client, type Server } from './helpers';

let srv: Server;
beforeAll(async () => {
  srv = await startServer();
});
afterAll(() => srv.close());

const isMessage = (m: ServerMessage) => m.type === 'message';
const isError = (m: ServerMessage) => m.type === 'error';
const item = (m: ServerMessage) => {
  if (m.type !== 'message') throw new Error(m.type);
  return m.item;
};

describe('Sprachen', () => {
  it('schickt den Text nur an Spieler, die die Sprache beim Sprechen konnten', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm);
    const [alex, kim, jo] = [
      await joinPlayer(srv.base, adv.inviteToken, 'Alex'),
      await joinPlayer(srv.base, adv.inviteToken, 'Kim'),
      await joinPlayer(srv.base, adv.inviteToken, 'Jo'),
    ];
    const g = await Client.connect(srv.base, adv.id, gm);
    const a = await Client.connect(srv.base, adv.id, alex);
    const k = await Client.connect(srv.base, adv.id, kim);
    const j = await Client.connect(srv.base, adv.id, jo);
    const idOf = (c: Client) => c.state.me.playerId!;
    const sheet = async (name: string, owner: Client, languages: string) => {
      const made = await g.act(
        { type: 'character.create', name, templateId: 'dnd5e', ownerPlayerId: idOf(owner) },
        (m) => m.type === 'upsert' && m.kind === 'character',
      );
      const id = (made as unknown as { item: { id: string } }).item.id;
      await g.act(
        { type: 'character.update', id, values: { languages } },
        (m) => m.type === 'upsert' && m.kind === 'character',
      );
      return id;
    };
    const elf = await sheet('Elandra', a, 'Gemeinsprache, Elfisch');
    const mule = await sheet('Lasttier', a, '');
    await sheet('Kaia', k, 'Elvish');
    const dwarf = await sheet('Jorn', j, 'Zwergisch');

    // Spieler spricht: Kim versteht, Jo erfährt nur die Sprache.
    const since = j.messages.length;
    const got = [g, k, j].map((c) => c.next(isMessage));
    const sent = item(
      await a.act(
        { type: 'chat.send', text: 'Geheimer Treffpunkt', as: elf, language: 'Elfisch' },
        isMessage,
      ),
    );
    const [atGm, atKim, atJo] = (await Promise.all(got)).map(item);
    expect(sent).toMatchObject({ text: 'Geheimer Treffpunkt', language: { name: 'Elfisch' } });
    expect(sent.language).not.toHaveProperty('readers');
    expect([...atGm!.language!.readers!].sort()).toEqual([idOf(a), idOf(k)].sort());
    expect(atKim).toMatchObject({ text: 'Geheimer Treffpunkt', language: { name: 'Elfisch' } });
    expect(atKim!.language).not.toHaveProperty('readers');
    expect(atJo).toMatchObject({
      text: '',
      characterName: 'Elandra',
      language: { name: 'Elfisch', unknown: true },
    });
    const raw = JSON.stringify(await j.settle(since));
    expect(raw).not.toContain('Treffpunkt');
    expect(raw).not.toContain(idOf(k) + '"]');

    // Später gelernt: Altes bleibt unverständlich, auch nach Neuverbinden, im Protokoll und in der
    // Spieleransicht der SL.
    await g.act(
      { type: 'character.update', id: dwarf, values: { languages: 'Zwergisch, Elfisch' } },
      (m) => m.type === 'upsert' && m.kind === 'character',
    );
    const again = await Client.connect(srv.base, adv.id, jo);
    expect(JSON.stringify(again.state.messages)).not.toContain('Treffpunkt');
    const log = await jo.get(`/api/adventures/${adv.id}/log`);
    expect(JSON.stringify(log.json)).toContain('Elfisch');
    expect(JSON.stringify(log.json)).not.toContain('Treffpunkt');
    const preview = await Client.connect(srv.base, adv.id, gm, idOf(j));
    expect(JSON.stringify(preview.state.messages)).not.toContain('Treffpunkt');

    // Neues versteht Jo jetzt; die SL spricht jede Sprache, auch ohne Zuhörer.
    const heard = j.next(isMessage);
    await g.act({ type: 'chat.send', text: 'Willkommen', language: 'Elvish' }, isMessage);
    expect(item(await heard).text).toBe('Willkommen');
    const nobody = [a, k, j].map((c) => c.next(isMessage));
    const own = item(
      await g.act({ type: 'chat.send', text: 'Fhtagn', language: 'Rlyehisch' }, isMessage),
    );
    expect(own).toMatchObject({ text: 'Fhtagn', language: { readers: [] } });
    for (const m of await Promise.all(nobody)) expect(item(m).text).toBe('');

    // Spieler sprechen nur, was der gewählte Charakter kann.
    for (const msg of [
      { as: mule, language: 'Elfisch' },
      { as: elf, language: 'Zwergisch' },
      { as: null, language: 'Zwergisch' },
    ])
      expect(await a.act({ type: 'chat.send', text: 'x', ...msg }, isError)).toMatchObject({
        code: 'languageUnknown',
      });
    expect(
      item(await a.act({ type: 'chat.send', text: 'Ja', language: 'elvish' }, isMessage)).text,
    ).toBe('Ja');

    // Geflüstert: Wer nicht gemeint ist, erfährt auch die Sprache nicht.
    const before = (await k.settle(0)).length;
    await a.act(
      { type: 'chat.send', text: 'Psst', as: elf, language: 'Elfisch', to: [idOf(j)] },
      isMessage,
    );
    expect((await k.settle(before)).filter(isMessage)).toEqual([]);
  });
});
