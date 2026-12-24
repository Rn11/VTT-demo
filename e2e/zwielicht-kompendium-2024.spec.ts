import { expect, test } from './test';
import { loginGm } from './gm-login';

/*
 * Kompendium nach Regelstand: Vorgabe folgt dem Abenteuer, die andere Fassung zeigt der Filter.
 */
test('Kompendium zeigt Zauber und Monster des Regelstands, der Filter auch die anderen', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  const gm = await ctx.newPage();
  expect(await loginGm(ctx)).toBe(true);
  const made = await ctx.request.post('/api/adventures', { data: { name: 'Neue Regeln' } });
  const { adventure } = (await made.json()) as { adventure: { id: string } };

  await gm.goto(`/a/${adventure.id}`);
  await gm.getByRole('tab', { name: 'Kompendium' }).click();
  await gm.getByRole('button', { name: 'Zauber', exact: true }).click();
  const filter = gm.getByTestId('compendium').getByLabel('Regelstand');
  await expect(filter).toHaveValue('2014');
  await gm.getByLabel(/^Suchen/).fill('Eismesser');
  await expect(gm.getByTestId('comp-entry')).toHaveCount(0);

  await filter.selectOption('2024');
  const entry = gm.getByTestId('comp-entry');
  await expect(entry).toHaveCount(1);
  await expect(entry).toContainText('2024');

  await filter.selectOption('all');
  await gm.getByLabel(/^Suchen/).fill('Wunden heilen');
  await expect(entry.filter({ hasText: /^Wunden heilen2014/ })).toHaveCount(1);
  await expect(entry.filter({ hasText: /^Wunden heilen2024/ })).toHaveCount(1);
  await gm.getByTestId('compendium').screenshot({ path: test.info().outputPath('kompendium.png') });

  // Monster haben den Filter ebenso, umbenannte finden sich unter dem alten Namen.
  await gm.getByRole('button', { name: 'Monster', exact: true }).click();
  await filter.selectOption('2024');
  await gm.getByLabel(/^Suchen/).fill('Käferschwarm');
  await expect(entry).toHaveCount(1);
  await expect(entry).toContainText('Insektenschwarm');
  await ctx.close();
});
