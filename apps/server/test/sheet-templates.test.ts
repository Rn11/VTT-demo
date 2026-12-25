import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  SHEET_TEMPLATES_MAX,
  registerTemplates,
  templatesOf,
  type Character,
  type ClientMessage,
  type ServerMessage,
  type SheetTemplate,
  type TemplateDraft,
  type Token,
} from '@vtt/shared';
import { registerStoredTemplates } from '../src/sheetTemplates';
import {
  Client,
  createAdventure,
  joinPlayer,
  setupGm,
  startServer,
  type Agent,
  type Server,
} from './helpers';

/* Eigene Bogen-Vorlagen (#168): Rechte, Verknüpfung mit der Figur, Export und Charakterdatei. */

let srv: Server;
const open: Client[] = [];

beforeEach(async () => {
  srv = await startServer();
});
afterEach(async () => {
  open.splice(0).forEach((c) => c.close());
  await srv.close();
});

const DRAFT: TemplateDraft = {
  name: 'Sternenfahrer',
  sections: [
    {
      title: 'Werte',
      fields: [
        { key: 'x_technik', label: 'Technik', type: 'number', roll: 'd20+@' },
        { key: 'x_huelle', label: 'Hülle', type: 'bar' },
        { key: 'ac', label: 'Panzerung', type: 'number' },
        { key: 'init', label: 'Reaktion', type: 'number', roll: 'd6+@' },
      ],
    },
  ],
};
/** Hülle wird zu den Lebenspunkten, Technik fällt weg. */
const LINKED: TemplateDraft = {
  name: 'Sternenfahrer II',
  sections: [
    { title: 'Werte', fields: [{ key: 'hp', label: 'Hülle', type: 'bar', from: 'x_huelle' }] },
  ],
};

const templates = (m: ServerMessage): SheetTemplate[] | null =>
  m.type === 'sheetTemplates' ? m.state : null;
const characterOf = (m: ServerMessage): Character | null =>
  m.type === 'upsert' && m.kind === 'character' ? m.item : null;
const tokenOf = (m: ServerMessage): Token | null =>
  m.type === 'upsert' && m.kind === 'token' ? m.item : null;

const form = (data: Uint8Array, name: string) => {
  const f = new FormData();
  f.append('file', new Blob([new Uint8Array(data)]), name);
  return f;
};

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const connect = async (agent: Agent, id = adv.id) => {
    const c = await Client.connect(srv.base, id, agent);
    open.push(c);
    return c;
  };
  const g = await connect(gm);
  const a = await connect(alex);
  const save = async (draft = DRAFT, id: string | null = null) =>
    templates(
      await g.act({ type: 'sheetTemplate.save', id, draft }, (m) => templates(m) !== null),
    )!;
  const fails = async (c: Client, msg: ClientMessage) => {
    const m = await c.act(msg, (x) => x.type === 'error');
    return m.type === 'error' ? m.code : null;
  };
  const create = async (c: Client, name: string, templateId: string) =>
    characterOf(
      await c.act(
        { type: 'character.create', name, templateId, ownerPlayerId: null },
        (m) => characterOf(m)?.name === name,
      ),
    )!;
  return { gm, adv, alex, g, a, connect, save, fails, create };
}

describe('Rechte', () => {
  it('nur die SL baut Vorlagen; alle bekommen den Aufbau, auch beim Verbinden', async () => {
    const { alex, a, save, fails, connect } = await setup();
    const seen = a.next((m) => templates(m) !== null);
    const [tpl] = await save();
    expect(templates(await seen)).toEqual([tpl]);
    expect(tpl).toMatchObject(DRAFT);
    expect((await connect(alex)).state.sheetTemplates).toEqual([tpl]);
    expect(await fails(a, { type: 'sheetTemplate.save', id: null, draft: DRAFT })).toBe(
      'forbidden',
    );
    expect(await fails(a, { type: 'sheetTemplate.delete', id: tpl!.id })).toBe('forbidden');
  });

  it('gilt nur im eigenen Abenteuer', async () => {
    const { gm, connect, save, fails } = await setup();
    const [tpl] = await save();
    const other = await connect(gm, (await createAdventure(gm)).id);
    expect(other.state.sheetTemplates).toEqual([]);
    const create = { type: 'character.create', name: 'X', ownerPlayerId: null } as const;
    expect(await fails(other, { ...create, templateId: tpl!.id })).toBe('unknownTemplate');
    expect(await fails(other, { type: 'sheetTemplate.save', id: tpl!.id, draft: DRAFT })).toBe(
      'notFound',
    );
  });

  it('begrenzt die Anzahl und löscht nur Unbenutztes', async () => {
    const { adv, a, g, save, fails, create } = await setup();
    const [tpl] = await save();
    await create(a, 'Ada', tpl!.id);
    expect(await fails(g, { type: 'sheetTemplate.delete', id: tpl!.id })).toBe('templateInUse');
    for (let i = 1; i < SHEET_TEMPLATES_MAX; i++) await save();
    expect(await fails(g, { type: 'sheetTemplate.save', id: null, draft: DRAFT })).toBe(
      'tooManyTemplates',
    );
    const spare = templatesOf(adv.id)[1]!.id;
    const left = await g.act({ type: 'sheetTemplate.delete', id: spare }, (m) => !!templates(m));
    expect(templates(left)).toHaveLength(SHEET_TEMPLATES_MAX - 1);
  });
});

describe('Bogen und Figur', () => {
  it('verknüpfter Balken steuert die Figur, Schaden kommt im Bogen an', async () => {
    const { adv, g, a, save, create } = await setup();
    const [tpl] = await save();
    const ada = await create(a, 'Ada', tpl!.id);
    await a.act(
      {
        type: 'character.update',
        id: ada.id,
        values: { x_technik: 4, x_huelle: 7, x_huelleMax: 12 },
      },
      (m) => characterOf(m)?.values['x_huelle'] === 7,
    );
    await g.act(
      { type: 'scene.create', name: 'Dock' },
      (m) => m.type === 'upsert' && m.kind === 'scene',
    );
    const token = tokenOf(
      await g.act(
        { type: 'character.place', id: ada.id, x: 100, y: 100 },
        (m) => tokenOf(m)?.characterId === ada.id,
      ),
    )!;
    expect(token).toMatchObject({ hp: null, hpMax: null });

    const synced = g.next((m) => tokenOf(m)?.hp === 7);
    const moved = a.next((m) => characterOf(m)?.values['hp'] === 7);
    await save(LINKED, tpl!.id);
    expect(tokenOf(await synced)).toMatchObject({ hp: 7, hpMax: 12 });
    expect(characterOf(await moved)!.values).toEqual({ hp: 7, hpMax: 12 });

    const hurt = await a.act(
      { type: 'token.hpDelta', ids: [token.id], delta: -3 },
      (m) => characterOf(m)?.values['hp'] === 4,
    );
    expect(characterOf(hurt)!.values['hpMax']).toBe(12);
    // Höchstwert an der Figur geändert: Der Balken kennt ihn.
    const raised = await g.act(
      { type: 'token.update', id: token.id, hpMax: 15 },
      (m) => characterOf(m)?.values['hpMax'] === 15,
    );
    expect(characterOf(raised)!.values['hp']).toBe(4);
    // Neustart: Vorlagen kommen aus der Datenbank zurück.
    const stored = templatesOf(adv.id);
    registerTemplates(adv.id, []);
    registerStoredTemplates(srv.db);
    expect(templatesOf(adv.id)).toEqual(stored);
  });

  it('Probe und Initiative würfeln mit den eigenen Feldern', async () => {
    const { g, a, save, create } = await setup();
    const [tpl] = await save();
    const ada = await create(a, 'Ada', tpl!.id);
    await a.act(
      { type: 'character.update', id: ada.id, values: { x_technik: 40, init: 50 } },
      (m) => characterOf(m)?.values['init'] === 50,
    );
    const asked = await g.act(
      { type: 'check.request', field: 'x_technik', characterIds: [ada.id], dc: 30 },
      (m) => m.type === 'message' && !!m.item.check,
    );
    if (asked.type !== 'message') throw new Error('keine Nachricht');
    const rolled = await a.act(
      { type: 'check.roll', messageId: asked.item.id, characterIds: [ada.id] },
      (m) => m.type === 'message' && m.item.check?.targets[0]?.outcome === 'success',
    );
    expect(rolled).toBeTruthy();

    // Reaktion W6 + 50: ohne das Feld käme ein W20 heraus.
    const joined = await g.act(
      {
        type: 'combat.add',
        entries: [
          { name: 'Ada', tokenId: null, characterId: ada.id, hidden: false, initiative: null },
        ],
      },
      (m) => m.type === 'combat' && m.state.combatants.length === 1,
    );
    const id = joined.type === 'combat' ? joined.state.combatants[0]!.id : '';
    const done = await g.act(
      { type: 'combat.roll', ids: [id] },
      (m) => m.type === 'combat' && m.state.combatants[0]?.initiative !== null,
    );
    const initiative = done.type === 'combat' ? done.state.combatants[0]!.initiative : null;
    expect(initiative).toBeGreaterThan(50);
    expect(initiative).toBeLessThan(57);
  });
});

describe('Mitnehmen', () => {
  it('Export und Kopie bringen Vorlage, Bögen und Makros mit neuer ID mit', async () => {
    const { gm, adv, g, a, connect, save, create } = await setup();
    const [tpl] = await save();
    await create(a, 'Ada', tpl!.id);
    const macro = { kind: 'request', label: 'Technik', templateId: tpl!.id, field: 'x_technik' };
    await g.act({ type: 'macro.set', slot: 0, macro } as ClientMessage, (m) => m.type === 'macros');

    const { raw } = await gm.get(`/api/adventures/${adv.id}/export`);
    const zip = new Uint8Array(await raw.arrayBuffer());
    const imported = await gm.request('POST', '/api/import', form(zip, 'a.zip'));
    expect(imported.status).toBe(200);
    const s = (await connect(gm, imported.json.adventure.id as string)).state;
    expect(s.sheetTemplates).toEqual([{ ...tpl, id: expect.any(String) as string }]);
    const id = s.sheetTemplates[0]!.id;
    expect(id).not.toBe(tpl!.id);
    expect(s.characters.map((c) => c.templateId)).toEqual([id]);
    expect(s.macros?.[0]).toMatchObject({ templateId: id });

    // Fremde oder erfundene Vorlage im Bogen: fällt auf „Frei“ zurück.
    const files = unzipSync(zip);
    const json = JSON.parse(strFromU8(files['adventure.json']!));
    json.adventure.sheetTemplates = [];
    const bad = zipSync({ ...files, 'adventure.json': strToU8(JSON.stringify(json)) });
    const second = await gm.request('POST', '/api/import', form(bad, 'b.zip'));
    const s2 = (await connect(gm, second.json.adventure.id as string)).state;
    expect(s2.characters[0]!.templateId).toBe('free');

    // Ungültiger Aufbau: ganze Datei abgelehnt.
    json.adventure.sheetTemplates = [{ ...tpl, sections: [{ title: 'X', fields: [{}] }] }];
    const broken = zipSync({ ...files, 'adventure.json': strToU8(JSON.stringify(json)) });
    expect((await gm.request('POST', '/api/import', form(broken, 'c.zip'))).status).toBe(400);
  });

  it('Charakterdatei legt die Vorlage einmal an und verrät keine ID', async () => {
    const { gm, adv, a, alex, connect, save, create } = await setup();
    const [tpl] = await save();
    const ada = await create(a, 'Ada', tpl!.id);
    const { json: file } = await alex.get(`/api/adventures/${adv.id}/characters/${ada.id}/export`);
    expect(file.character.templateId).toBe('custom');
    expect(JSON.stringify(file)).not.toContain(tpl!.id);

    const target = await createAdventure(gm);
    const load = (content: unknown) =>
      gm.request(
        'POST',
        `/api/adventures/${target.id}/characters/import`,
        form(strToU8(JSON.stringify(content)), 'ada.vttchar'),
      );
    expect((await load(file)).status).toBe(200);
    expect((await load(file)).status).toBe(200);
    const s = (await connect(gm, target.id)).state;
    expect(s.sheetTemplates).toHaveLength(1);
    expect(s.sheetTemplates[0]).toMatchObject(DRAFT);
    expect(new Set(s.characters.map((c) => c.templateId))).toEqual(
      new Set([s.sheetTemplates[0]!.id]),
    );

    const { template: _t, ...without } = file;
    expect((await load(without)).status).toBe(400);
    const evil = { ...file, template: { ...DRAFT, sections: [{ title: 'X', fields: [] }] } };
    expect((await load(evil)).status).toBe(400);
  });
});

describe('Berechnete Felder', () => {
  const field = (key: string, formula?: string) => ({
    key,
    label: key,
    type: 'number' as const,
    ...(formula ? { formula } : {}),
  });
  const COMPUTED: TemplateDraft = {
    name: 'Rechnen',
    sections: [
      {
        title: 'Werte',
        fields: [
          field('x_kraft'),
          { key: 'hp', label: 'LP', type: 'bar', formula: '@{x_kraft} * 2' },
          field('ac', '10 + @{x_kraft}'),
        ],
      },
    ],
  };

  it('Maximum folgt dem Bogen bis zur Figur; Eintragen von Hand zählt nicht', async () => {
    const { g, save, create } = await setup();
    const [tpl] = await save(COMPUTED);
    const nova = await create(g, 'Nova', tpl!.id);
    const update = (values: Character['values']) => ({
      type: 'character.update' as const,
      id: nova.id,
      values,
    });
    await g.act(update({ hp: 6, x_kraft: 5 }), (m) => characterOf(m)?.values['hp'] === 6);
    await g.act(
      { type: 'scene.create', name: 'Dock' },
      (m) => m.type === 'upsert' && m.kind === 'scene',
    );
    const token = tokenOf(
      await g.act({ type: 'character.place', id: nova.id, x: 100, y: 100 }, (m) => !!tokenOf(m)),
    )!;
    expect(token).toMatchObject({ hp: 6, hpMax: 10 });

    const moved = g.next((m) => tokenOf(m)?.hpMax === 14);
    const sheet = characterOf(
      await g.act(update({ x_kraft: 7, ac: 99 }), (m) => characterOf(m)?.values['x_kraft'] === 7),
    )!;
    expect(sheet.values).toMatchObject({ hpMax: 14, ac: 17 });
    await moved;
  });

  it('eine geänderte Formel rechnet bestehende Bögen sofort neu', async () => {
    const { g, save, create } = await setup();
    const [tpl] = await save(COMPUTED);
    const nova = await create(g, 'Nova', tpl!.id);
    const [section] = COMPUTED.sections;
    const next = {
      ...COMPUTED,
      sections: [{ ...section!, fields: [field('x_kraft'), field('ac', '12 + @{x_kraft}')] }],
    };
    const seen = g.next((m) => characterOf(m)?.id === nova.id);
    await save(next, tpl!.id);
    expect(characterOf(await seen)!.values).toMatchObject({ ac: 12 });
  });

  it('ohne Formel bleibt der zuletzt berechnete Wert stehen', async () => {
    const { g, save, create } = await setup();
    const fields = [field('x_kraft'), field('ac', '10 + @{x_kraft}')];
    const sections = [{ title: 'W', fields }];
    const [tpl] = await save({ name: 'R', sections });
    const nova = await create(g, 'Nova', tpl!.id);
    for (const n of [3, 5])
      await g.act(
        { type: 'character.update', id: nova.id, values: { x_kraft: n } },
        (m) => characterOf(m)?.values['ac'] === 10 + n,
      );
    await save(
      { name: 'R', sections: [{ title: 'W', fields: [fields[0]!, field('ac')] }] },
      tpl!.id,
    );
    const sheet = characterOf(
      await g.act(
        { type: 'character.update', id: nova.id, values: { x_kraft: 9 } },
        (m) => characterOf(m)?.values['x_kraft'] === 9,
      ),
    )!;
    expect(sheet.values['ac']).toBe(15);
  });

  it('Kreisbezug lehnt der Server ab', async () => {
    const { g, fails } = await setup();
    const draft = {
      name: 'Kreis',
      sections: [{ title: 'W', fields: [field('x_eins', '@{x_eins} + 1')] }],
    };
    expect(await fails(g, { type: 'sheetTemplate.save', id: null, draft })).not.toBeNull();
  });
});
