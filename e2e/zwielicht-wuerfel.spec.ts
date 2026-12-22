import { expect, test } from './test';
import { loginGm } from './gm-login';

/* Läuft nach table.spec (Dateiname), das das Konto einrichtet. Würfel für mehr Systeme (#117). */

test('Hilfe im Würfelfeld, Erfolge zählen, Klammern', async ({ browser }) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const res = await gmCtx.request.post('/api/adventures', {
    data: { name: 'Würfel', samples: false },
  });
  const adv = (await res.json()).adventure as { id: string };
  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);

  const help = gm.getByTestId('dice-help');
  await help.getByText('Würfel-Schreibweise').click();
  await help.getByRole('button', { name: '6W10>=8' }).click();
  const field = gm.getByRole('textbox', { name: 'Würfeln' });
  await expect(field).toHaveValue('6W10>=8');
  await field.press('Enter');
  const entry = gm.getByTestId('log-entry').last();
  await expect(entry).toContainText('6W10, Erfolg ab 8');
  await expect(entry.locator('.roll-line')).toContainText(/[0-6]\s*Erfolge/);
  await expect(entry.locator('.rolled-die')).toHaveCount(6);

  await field.fill('(3W6! + 3) * 2');
  await field.press('Enter');
  await expect(entry).toContainText('(3W6!+3)*2');
  await expect(entry.locator('.roll-line')).toContainText('× 2');
  await gm.screenshot({ path: test.info().outputPath('wuerfel.png') });

  await gm.close();
  await gmCtx.close();
});
