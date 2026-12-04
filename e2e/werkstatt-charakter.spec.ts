import { expect, test } from './test';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Ein Spieler erstellt geführt eine
 * Tiefling-Hexenmeisterin: Attribute per 4W6 (Server würfelt, Protokoll zeigt es), Fertigkeiten,
 * Ausrüstung, Zauber. Der fertige Bogen hat Stufe 1, Zauberplätze und Inventar.
 */

test('Geführte Charaktererstellung D&D 5e', async ({ browser }) => {
  const gmCtx = await browser.newContext();
  const api = gmCtx.request;
  const me = await (await api.get('/api/me')).json();
  const creds = { name: 'Leitung', password: 'geheim123' };
  expect((await api.post(me.needsSetup ? '/api/setup' : '/api/login', { data: creds })).ok()).toBe(
    true,
  );
  const adv = (
    await (
      await api.post('/api/adventures', { data: { name: 'Werkstatt', samples: false } })
    ).json()
  ).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext();
  expect(
    (await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Mira' } })).ok(),
  ).toBe(true);

  const page = await pCtx.newPage();
  await page.goto(`/a/${adv.id}`);
  await page.getByRole('tab', { name: 'Charaktere' }).click();
  await page.getByRole('button', { name: '+ Neuer Charakter' }).click();
  await page.getByTestId('chargen-open').click();
  const wiz = page.getByTestId('chargen');
  const next = wiz.getByRole('button', { name: 'Weiter' });

  await wiz.getByText('Tiefling', { exact: true }).click();
  await next.click();
  await wiz.getByText('Hexenmeister', { exact: true }).click();
  await next.click();
  await next.click(); // Tempeldiener

  await wiz.getByRole('radio', { name: '4W6 würfeln' }).check();
  await expect(next).toBeDisabled();
  await wiz.getByRole('button', { name: '🎲 Würfeln' }).click();
  await expect(next).toBeEnabled();
  await next.click();

  const skills = wiz.getByTestId('chargen-class-skills');
  await skills.getByRole('checkbox', { name: 'Arkane Kunde' }).check();
  await skills.getByRole('checkbox', { name: 'Täuschen' }).check();
  await next.click();
  await wiz.getByText('Paket 1').click();
  await next.click();

  await wiz
    .getByTestId('chargen-cantrips')
    .getByRole('checkbox', { name: 'Schauerlicher Strahl' })
    .check();
  await wiz.getByTestId('chargen-cantrips').getByRole('checkbox', { name: 'Magierhand' }).check();
  await wiz
    .getByTestId('chargen-spells')
    .getByRole('checkbox', { name: 'Höllischer Tadel' })
    .check();
  await wiz
    .getByTestId('chargen-spells')
    .getByRole('checkbox', { name: 'Person bezaubern' })
    .check();
  await next.click();

  await expect(wiz.getByTestId('chargen-summary')).toContainText('Hexenmeister 1');
  await wiz.getByRole('button', { name: 'Charakter erstellen' }).click();

  await page.getByTestId('character').filter({ hasText: 'Mira' }).click();
  await expect(page.getByLabel('Klasse & Stufe')).toHaveValue('Hexenmeister 1');
  await expect(page.getByLabel('Grad: Höllischer Tadel', { exact: true })).toBeVisible();
  // Lederrüstung ist angelegt (RK aus Ausrüstung).
  await expect(page.getByLabel('Ablegen: Lederrüstung')).toBeVisible();
});

test('Geführte Charaktererstellung Shadowdark', async ({ browser }) => {
  const gmCtx = await browser.newContext();
  const api = gmCtx.request;
  const me = await (await api.get('/api/me')).json();
  const creds = { name: 'Leitung', password: 'geheim123' };
  expect((await api.post(me.needsSetup ? '/api/setup' : '/api/login', { data: creds })).ok()).toBe(
    true,
  );
  const adv = (
    await (
      await api.post('/api/adventures', { data: { name: 'Dunkelwerkstatt', samples: false } })
    ).json()
  ).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext();
  expect(
    (await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Pip' } })).ok(),
  ).toBe(true);

  const page = await pCtx.newPage();
  await page.goto(`/a/${adv.id}`);
  await page.getByRole('tab', { name: 'Charaktere' }).click();
  await page.getByRole('button', { name: '+ Neuer Charakter' }).click();
  await page.getByTestId('chargen-open-sd').click();
  const wiz = page.getByTestId('chargen');
  const next = wiz.getByRole('button', { name: 'Weiter' });

  // 3W6 der Reihe nach: erst würfeln, dann weiter.
  await expect(next).toBeDisabled();
  await wiz.getByRole('button', { name: '🎲 Würfeln' }).click();
  await expect(next).toBeEnabled();
  await expect(wiz.getByTestId('sd-score-str')).toContainText(/\d/);
  await next.click();

  await wiz.getByText('Halbling', { exact: true }).click();
  await next.click();
  await wiz.getByText('Magier', { exact: true }).click();
  await expect(wiz.getByRole('table', { name: 'Talenttabelle (2W6)' })).toBeVisible();
  await next.click();
  await wiz.getByLabel('Gottheit').fill('Der Mond');
  await next.click();

  const spells = wiz.getByTestId('sd-spells');
  await expect(next).toBeDisabled();
  await spells.getByRole('checkbox', { name: 'Frostpfeil' }).check();
  await spells.getByRole('checkbox', { name: 'Licht' }).check();
  await spells.getByRole('checkbox', { name: 'Federschritt' }).check();
  await next.click();

  await expect(wiz.getByTestId('chargen-summary')).toContainText('Halbling · Magier');
  await wiz.getByRole('button', { name: 'Charakter erstellen' }).click();

  await page.getByTestId('character').filter({ hasText: 'Pip' }).click();
  await expect(page.getByLabel('Klasse', { exact: true })).toHaveValue('Magier');
  await expect(page.getByLabel('Gottheit', { exact: true })).toHaveValue('Der Mond');
  await expect(page.getByRole('button', { name: 'Würfeln: Frostpfeil' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Würfeln: Zauberprobe' })).toBeVisible();
});
