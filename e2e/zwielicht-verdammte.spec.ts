import { expect, test, type Page } from './test';
import { loginGm } from './gm-login';

/*
 * Geführte Erstellung für Mörk Borg (#181): Der Spieler am Handy geht Schritt für Schritt, die SL
 * würfelt einen NSC mit einem Klick und findet Gegner im Kompendium.
 */

const shot = async (page: Page, name: string) => {
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-${name}.png` });
};

test('Mörk Borg: Held Schritt für Schritt und auf einen Klick', async ({ browser }) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const created = await gmCtx.request.post('/api/adventures', {
    data: { name: 'Letzter Winter', samples: false },
  });
  const adv = (await created.json()).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
  });
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Mara' } });
  expect(join.ok()).toBe(true);

  const openWizard = async (page: Page) => {
    await page.goto(`/a/${adv.id}`);
    await page.getByRole('tab', { name: 'Charaktere' }).click();
    await page.getByRole('button', { name: '+ Neuer Charakter' }).click();
    await page.getByTestId('chargen-open-mb').click();
    return page.getByTestId('chargen');
  };

  await test.step('Schritt für Schritt', async () => {
    const page = await pCtx.newPage();
    const wiz = await openWizard(page);
    const next = wiz.getByRole('button', { name: 'Weiter' });
    await expect(next).toBeDisabled();
    await wiz.getByRole('button', { name: '🎲 Würfeln' }).click();
    await expect(wiz.getByTestId('mb-score-toughness')).toContainText(/\d/);
    await shot(page, 'werte');
    await next.click();

    // Ohne Klasse müssen zwei Fähigkeiten gewählt sein.
    await expect(next).toBeDisabled();
    await wiz.getByText('Aschenmönch', { exact: true }).click();
    await wiz.getByLabel('Gabe').selectOption({ label: 'Weihrauchkessel' });
    await shot(page, 'klasse');
    await next.click();
    await wiz.getByLabel('Laster').selectOption({ label: 'Stiehlt nur linke Schuhe.' });
    await next.click();

    // Mit Schriftrolle nur leichte Waffen.
    const weapon = wiz.getByLabel('Waffe');
    await expect(weapon.getByRole('option', { name: /Henkersklinge/ })).toHaveCount(0);
    await weapon.selectOption({ label: 'Jagdbogen (1W6)' });
    await wiz.getByLabel('Werkzeug').selectOption({ label: 'Laterne' });
    await shot(page, 'ausruestung');
    await next.click();
    await expect(wiz.getByTestId('chargen-summary')).toContainText('Aschenmönch');
    await wiz.getByRole('button', { name: 'Charakter erstellen' }).click();

    await page.getByTestId('character').filter({ hasText: 'Mara' }).click();
    await expect(page.getByLabel('Klasse', { exact: true })).toHaveValue('Aschenmönch');
    await expect(page.getByLabel('Eigenschaften & Gebrechen')).toHaveValue(/linke Schuhe/);
    await expect(page.getByLabel('Omen', { exact: true })).toHaveValue(/^[1-4]$/);
    await expect(page.getByRole('button', { name: 'Würfeln: Jagdbogen' })).toBeVisible();
    await shot(page, 'bogen');
  });

  await test.step('Auf einen Klick, Gegner im Kompendium', async () => {
    const page = await gmCtx.newPage();
    const wiz = await openWizard(page);
    await wiz.getByTestId('mb-random').click();
    await expect(page.getByTestId('character')).toHaveCount(2);
    await page.getByRole('tab', { name: 'Protokoll' }).click();
    await expect(page.getByText(/\(Mörk Borg, .+\): \d+ TP, \d Omen/)).toHaveCount(2);
    await page.getByRole('tab', { name: 'Kompendium' }).click();
    await expect(page.getByText('Knochenchor', { exact: true })).toBeVisible();
    await shot(page, 'kompendium');
  });
});
