import { expect, test, type Locator } from './test';
import { gmSocket, type Msg } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Eigenes Material (#233): Die SL legt
 * eine Klasse als Kopie des Barbaren an, ein Spieler erstellt damit geführt einen Charakter und
 * wählt beim Aufstieg die eigene Unterklasse.
 */

const isSheet = (m: Msg) => m.type === 'upsert' && m.kind === 'character';
const isEntry = (m: Msg) => m.type === 'upsert' && m.kind === 'compendium';

const entry = (build: { type: string }, name: string) => ({
  ...{ kind: build.type, name, nameEn: '', meta: '', text: '', roll: '', level: null, uses: null },
  ...{ monster: null, creature: null, system: 'dnd5e', assetId: null, build },
});
const feature = (level: number, name: string, more = {}) => ({
  ...{ level, name, text: '', roll: '', uses: null, refresh: 'long', spells: [], ...more },
});

async function pick(group: Locator, n: number) {
  for (let i = 0; i < n; i++) {
    await group.locator('input[type=checkbox]:not(:checked):not(:disabled)').first().click();
    await expect(group.locator('input[type=checkbox]:checked:not(:disabled)')).toHaveCount(i + 1);
  }
}

test('Eigene Klasse anlegen, damit erstellen und aufsteigen', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const created = await gmCtx.request.post('/api/adventures', {
    data: { name: 'Sturmküste', samples: false },
  });
  const adv = (await created.json()).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext();
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Mira' } });
  expect(join.ok()).toBe(true);

  const gm = await gmCtx.newPage();
  const shot = async (page: typeof gm, name: string) => {
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-${name}.png` });
  };
  await gm.goto(`/a/${adv.id}`);
  await gm.getByRole('tab', { name: 'Kompendium' }).click();
  const comp = gm.getByTestId('compendium');
  await comp.getByRole('button', { name: 'Klassen', exact: true }).click();
  await shot(gm, 'liste');
  await comp.getByRole('button', { name: '+ Neuer Eintrag' }).click();
  const dialog = gm.getByRole('dialog');
  await dialog.getByLabel('Kopie aus dem SRD').selectOption({ label: 'Barbar' });
  await expect(dialog.getByTestId('build-feature').first()).toContainText('Kampfrausch');
  const rage = dialog.getByTestId('build-feature').first();
  await rage.locator('summary').click();
  await expect(rage.getByLabel('Zählt wie')).toHaveValue('rage');
  await shot(gm, 'merkmal');
  const save = dialog.getByRole('button', { name: 'Speichern' });
  // „Barbar“ hieße auf dem Bogen die SRD-Klasse.
  await dialog.getByLabel('Name', { exact: true }).first().fill('Barbar');
  await save.click();
  await expect(dialog.getByRole('alert')).toContainText('SRD');
  await dialog.getByLabel('Name', { exact: true }).first().fill('Sturmrufer');
  await dialog.getByRole('button', { name: '+ Merkmal hinzufügen' }).click();
  const added = dialog.getByTestId('build-feature').last();
  await added.getByLabel('Name').fill('Donnerstimme');
  await added.getByLabel('Stufe').fill('2');
  await added.getByLabel('Nutzungen').selectOption({ label: 'Übungsbonus' });
  await shot(gm, 'editor');
  await save.click();
  await expect(comp.getByTestId('comp-entry')).toContainText('Sturmrufer');
  await comp.getByRole('button', { name: /Sturmrufer/ }).click();
  await expect(comp.getByTestId('build-block')).toContainText('Donnerstimme');
  await shot(gm, 'eintrag');

  const { ws, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const eye = { type: 'subclass', cls: 'own:Sturmrufer', features: [feature(3, 'Sturmauge')] };
  await act({ type: 'compendium.create', entry: entry(eye, 'Auge des Orkans') }, isEntry);
  const gull = {
    ...{ type: 'species', speed: 9, darkvision: 0, resist: 'cold', hpPerLevel: 0 },
    ...{ bonus: { str: 2, dex: 0, con: 1, int: 0, wis: 0, cha: 0 }, freeBonus: 0, skills: [] },
    ...{ freeSkills: 0, originFeat: false, languages: 'Gemeinsprache' },
    features: [feature(1, 'Windfeder', { uses: 1, text: 'Gleitet sanft zu Boden.' })],
  };
  await act({ type: 'compendium.create', entry: entry(gull, 'Möwenvolk') }, isEntry);

  const page = await pCtx.newPage();
  await page.goto(`/a/${adv.id}`);
  await page.getByRole('tab', { name: 'Charaktere' }).click();
  await page.getByRole('button', { name: '+ Neuer Charakter' }).click();
  await page.getByTestId('chargen-open').click();
  const wiz = page.getByTestId('chargen');
  const next = wiz.getByRole('button', { name: 'Weiter' });
  await wiz.getByText('Möwenvolk', { exact: true }).click();
  await shot(page, 'volk');
  await next.click();
  await wiz.getByText('Sturmrufer', { exact: true }).click();
  await next.click();
  await next.click();
  await next.click();
  await pick(wiz.getByTestId('chargen-class-skills'), 2);
  await next.click();
  await next.click();
  await wiz.getByLabel('Name').fill('Skadi');
  await expect(wiz.getByTestId('chargen-summary')).toContainText('Sturmrufer 1');
  await shot(page, 'uebersicht');
  const [, sheet] = await Promise.all([
    wiz.getByRole('button', { name: 'Charakter erstellen' }).click(),
    new Promise<Msg>((done) => {
      const on = (raw: unknown) => {
        const m = JSON.parse(String(raw)) as Msg;
        if (isSheet(m)) done(m);
      };
      ws.on('message', on);
    }),
  ]);
  const { id, items } = sheet.item as { id: string; items: { name: string; usesMax: number }[] };
  expect(items.find((i) => i.name === 'Kampfrausch')?.usesMax).toBe(2);
  expect(items.find((i) => i.name === 'Windfeder')?.usesMax).toBe(1);

  // Auf Stufe 2 bringt die SL den Bogen, Stufe 3 wählt Mira selbst.
  const cls = String(
    (
      (await act({ type: 'character.levelUp', id, hp: 'average', lang: 'de' }, isSheet)).item as {
        values: Record<string, unknown>;
      }
    ).values['class'],
  );
  expect(cls).toContain('2');
  await page.getByText('Skadi').first().click();
  await page.getByRole('button', { name: 'Stufenaufstieg' }).click();
  const up = page.getByTestId('levelup');
  await expect(up.getByLabel('Unterklasse')).toHaveValue('own:Auge des Orkans');
  await expect(up.getByTestId('levelup-preview')).toContainText('Sturmauge');
  await shot(page, 'aufstieg');
  await up.getByRole('button', { name: 'Aufsteigen' }).click();
  await expect(page.getByLabel('Klasse & Stufe')).toHaveValue('Sturmrufer (Auge des Orkans) 3');

  // Umbenennen zieht den Bogen und die Unterklasse nach (#253).
  await comp.getByRole('button', { name: 'Bearbeiten' }).click();
  await dialog.getByLabel('Name', { exact: true }).first().fill('Orkanrufer');
  await save.click();
  await expect(page.getByLabel('Klasse & Stufe')).toHaveValue('Orkanrufer (Auge des Orkans) 3');

  // Eigener Zauber mit Klassenliste.
  await comp.getByRole('button', { name: 'Zauber', exact: true }).click();
  await comp.getByRole('button', { name: '+ Neuer Eintrag' }).click();
  await dialog.getByLabel('Name', { exact: true }).first().fill('Sturmfaust');
  await dialog.getByTestId('spell-classes').getByLabel('Magier').check();
  await shot(gm, 'zauber');
  await save.click();
  await comp.getByRole('button', { name: /Sturmfaust/ }).click();
  await expect(comp.getByText('Auf der Liste von Magier')).toBeVisible();
  ws.close();
  await gmCtx.close();
  await pCtx.close();
});
