import sharp from 'sharp';
import { expect, test } from './test';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Figuren-Ringe: Porträt
 * hochladen, im Dialog zuschneiden, Haltung wählen; die Figur trägt den quadratischen Ausschnitt.
 */

type Tok = { name: string; stance: string; assetId: string | null };
type State = {
  tokens: Record<string, Tok>;
  assets: Record<string, { width: number; height: number }>;
};

test('Figuren-Ringe: Porträt zuschneiden und Haltung setzen', async ({ browser }) => {
  const ctx = await browser.newContext();
  expect(await loginGm(ctx)).toBe(true);
  const res = await ctx.request.post('/api/adventures', { data: { name: 'Ringe', samples: true } });
  const adv = (await res.json()).adventure as { id: string };
  const page = await ctx.newPage();
  await page.goto(`/a/${adv.id}`);
  await page.waitForFunction(() => !!(window as unknown as { __vttMap?: unknown }).__vttMap);
  const state = () =>
    page.evaluate(() =>
      (window as unknown as { __vtt: { getState(): unknown } }).__vtt.getState(),
    ) as Promise<State>;

  await page.getByRole('tab', { name: 'Szene' }).click();
  const form = page.locator('.token-form');
  await form.getByLabel('Name').fill('Ork');
  const buffer = await sharp({
    create: { width: 600, height: 300, channels: 3, background: '#3a7' },
  })
    .png()
    .toBuffer();
  await page
    .getByTestId('token-image-file')
    .setInputFiles({ name: 'ork.png', mimeType: 'image/png', buffer });
  const dialog = page.getByRole('dialog', { name: 'Bild zuschneiden' });
  await dialog.getByLabel('Ausschnitt').press('+');
  await dialog.getByRole('button', { name: 'Übernehmen' }).click();
  await expect(dialog).toBeHidden();
  await form.getByLabel('Haltung').selectOption('foe');
  await form.getByRole('button', { name: 'Figur auf die Karte setzen' }).click();

  const ork = async () => Object.values((await state()).tokens).find((tk) => tk.name === 'Ork');
  await expect.poll(async () => (await ork())?.stance).toBe('foe');
  const asset = (await state()).assets[(await ork())!.assetId!]!;
  expect(asset.width).toBe(asset.height);
  // Kurze Kante 300, einmal um 1,1 vergrößert.
  expect(asset.width).toBe(273);
  await ctx.close();
});
