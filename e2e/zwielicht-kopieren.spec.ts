import { expect, test } from './test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Szene samt NSC kopieren und ganzes
 * Abenteuer als Vorlage kopieren (#107).
 */

test('Szene und Abenteuer kopieren', async ({ browser, baseURL }) => {
  const ctx = await browser.newContext();
  expect(await loginGm(ctx)).toBe(true);
  const adv = (
    await (
      await ctx.request.post('/api/adventures', { data: { name: 'Kopierprobe', samples: false } })
    ).json()
  ).adventure as { id: string };
  const { ws, act } = await gmSocket(ctx, baseURL!, adv.id);
  const made = await act({ type: 'scene.create', name: 'Taverne' }, (m) => m.type === 'upsert');
  await act(
    {
      type: 'token.create',
      sceneId: (made.item as { id: string }).id,
      name: 'Marga',
      assetId: null,
      color: '#3366aa',
      x: 300,
      y: 300,
      size: 1,
      hidden: false,
      ownerPlayerId: null,
    },
    (m) => m.type === 'upsert' && m.kind === 'token',
  );
  ws.close();

  const page = await ctx.newPage();
  await page.goto(`/a/${adv.id}`);
  await page.getByRole('tab', { name: 'Szene' }).click();
  await page.getByRole('button', { name: 'Szene kopieren' }).click();
  const form = page.getByRole('form', { name: 'Szene kopieren: Taverne' });
  await expect(form.getByLabel('Name der Szene')).toHaveValue('Taverne (Kopie)');
  await form.getByLabel('Name der Szene').fill('Taverne nachts');
  await form.getByRole('button', { name: 'Kopieren', exact: true }).click();
  await expect(form).toHaveCount(0);
  await expect(page.locator('.scene-list li')).toHaveCount(2);
  await expect(page.locator('.scene-list')).toContainText('Taverne nachts');
  const tokens = () =>
    page.evaluate(
      () =>
        Object.keys(
          (
            window as unknown as { __vtt: { getState(): { tokens: Record<string, unknown> } } }
          ).__vtt.getState().tokens,
        ).length,
    );
  await expect.poll(tokens).toBe(2);

  await page.goto('/');
  const row = page.getByTestId('adventure').filter({ hasText: 'Kopierprobe' });
  page.once('dialog', (d) => void d.accept('Vorlage'));
  await row.getByRole('button', { name: 'Kopieren', exact: true }).click();
  const copy = page.getByTestId('adventure').filter({ hasText: 'Vorlage' });
  await expect(copy).toHaveCount(1);
  await copy.getByRole('button', { name: 'Öffnen' }).click();
  await page.getByRole('tab', { name: 'Szene' }).click();
  await expect(page.locator('.scene-list li')).toHaveCount(2);
  await ctx.close();
});
