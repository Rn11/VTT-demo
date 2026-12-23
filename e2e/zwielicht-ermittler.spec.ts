import { expect, test } from './test';
import { loginGm } from './gm-login';

/*
 * Geführte Erstellung für Call of Cthulhu (Spieler würfelt die Werte) und Delta Green (SL verteilt
 * feste Werte). Fertigkeiten ohne eigenes Bogenfeld sind danach am Bogen würfelbar.
 */

test('Ermittler und Agent geführt erstellen', async ({ browser }) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const adv = (
    await (
      await gmCtx.request.post('/api/adventures', { data: { name: 'Arkham', samples: false } })
    ).json()
  ).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext();
  expect(
    (await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Ivy' } })).ok(),
  ).toBe(true);

  await test.step('Call of Cthulhu', async () => {
    const page = await pCtx.newPage();
    await page.goto(`/a/${adv.id}`);
    await page.getByRole('tab', { name: 'Charaktere' }).click();
    await page.getByRole('button', { name: '+ Neuer Charakter' }).click();
    await page.getByTestId('chargen-open-coc').click();
    const wiz = page.getByTestId('chargen');
    const next = wiz.getByRole('button', { name: 'Weiter' });

    await expect(next).toBeDisabled();
    await wiz.getByRole('button', { name: '🎲 Würfeln' }).click();
    await expect(wiz.getByTestId('stat-edu')).toContainText(/\d/);
    await next.click();

    await wiz.getByLabel('Alter', { exact: true }).fill('45');
    await expect(next).toBeDisabled();
    await wiz.getByRole('button', { name: '🎲 Bildung würfeln' }).click();
    await expect(next).toBeEnabled();
    await expect(wiz.getByTestId('aged-app')).toContainText('→');
    const shift = wiz.getByLabel('Abzug: Stärke (ST)');
    const before = Number(await shift.inputValue());
    await shift.fill(String(before + 5));
    await expect(next).toBeDisabled();
    await shift.fill(String(before));
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-alter.png` });
    await next.click();
    await wiz.getByText('Gauner', { exact: true }).click();
    await next.click();

    await wiz.getByLabel('Weitere Berufsfertigkeit').selectOption({ label: 'Klettern' });
    await wiz.getByLabel('Weitere Berufsfertigkeit').selectOption({ label: 'Medizin' });
    await wiz.getByRole('button', { name: 'Medizin entfernen' }).click();
    await expect(wiz.getByTestId('skill-medicine')).toBeHidden();
    await wiz.getByRole('button', { name: 'Gleichmäßig verteilen' }).click();
    await expect(wiz.getByTestId('skill-climb')).not.toHaveText('20');
    await next.click();

    const swim = wiz.getByLabel('Punkte: Schwimmen');
    await swim.fill('60');
    await expect(wiz.getByTestId('skill-swim')).toHaveText('80');
    await expect(next).toBeDisabled();
    await swim.fill('25');
    await next.click();
    await wiz.getByLabel('Wohnort').fill('Arkham');
    await next.click();
    await expect(wiz.getByTestId('chargen-summary')).toContainText('Gauner');
    await wiz.getByRole('button', { name: 'Charakter erstellen' }).click();

    await page.getByTestId('character').filter({ hasText: 'Ivy' }).click();
    await expect(page.getByLabel('Beruf', { exact: true })).toHaveValue('Gauner');
    await expect(page.getByLabel('Wohnort', { exact: true })).toHaveValue('Arkham');
    await expect(page.getByLabel('Alter', { exact: true })).toHaveValue('45');
    await expect(page.getByLabel('Glück', { exact: true })).toHaveValue(/^\d+$/);
    await page.getByRole('button', { name: 'Würfeln: Schwimmen' }).click();
    await page.keyboard.press('Escape');
    await page.getByRole('tab', { name: 'Protokoll' }).click();
    await expect(page.getByText('Ivy: Glück 3W6 × 5 =')).toBeVisible();
    await expect(page.getByText('Schwimmen', { exact: true }).last()).toBeVisible();
  });

  await test.step('Delta Green', async () => {
    const page = await gmCtx.newPage();
    await page.goto(`/a/${adv.id}`);
    await page.getByRole('tab', { name: 'Charaktere' }).click();
    await page.getByRole('button', { name: '+ Neuer Charakter' }).click();
    await page.getByTestId('chargen-open-dg').click();
    const wiz = page.getByTestId('chargen');
    const next = wiz.getByRole('button', { name: 'Weiter' });

    await wiz.getByRole('radio', { name: 'Feste Werte' }).check();
    await wiz.getByLabel('Wertesatz').selectOption({ label: '17, 14, 13, 10, 10, 8' });
    await next.click();
    await wiz.getByText('Soldat', { exact: true }).click();
    await next.click();
    await expect(next).toBeDisabled();
    for (const name of ['Durchsuchen', 'Schwimmen', 'Fahren', 'Okkultismus'])
      await wiz.getByRole('button', { name: `${name} +20` }).click({ clickCount: 2 });
    await expect(wiz.getByTestId('skill-search')).toHaveText('60');
    await next.click();
    await wiz.getByLabel('Bindung 1').fill('Tochter Lena');
    await next.click();
    await wiz.getByLabel('Name', { exact: true }).fill('Agent Cole');
    await wiz.getByRole('button', { name: 'Charakter erstellen' }).click();

    await page.getByTestId('character').filter({ hasText: 'Agent Cole' }).click();
    await expect(page.getByLabel('Beruf', { exact: true })).toHaveValue('Soldat');
    await expect(page.getByLabel('Bindungen', { exact: true })).toHaveValue('Tochter Lena: 8');
    await expect(page.getByRole('button', { name: 'Würfeln: Taktik' })).toBeVisible();
  });
});
