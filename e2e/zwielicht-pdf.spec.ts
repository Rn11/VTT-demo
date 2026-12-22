import { expect, test } from './test';
import { loginGm } from './gm-login';
import { simplePdf } from './pdf-file';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. PDF-Handout: hochladen, als SL
 * blättern, eine Seite auf die Bühne bringen (Spieler bekommt nur das Bild), dann freigeben.
 */
test('PDF-Handout: hochladen, Seite auf der Bühne, freigeben und lesen', async ({ browser }) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const adv = (
    await (
      await gmCtx.request.post('/api/adventures', { data: { name: 'PDF', samples: false } })
    ).json()
  ).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext();
  await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });

  const gm = await gmCtx.newPage();
  const player = await pCtx.newPage();
  const csp: string[] = [];
  for (const page of [gm, player])
    page.on('console', (m) => {
      if (/Content Security Policy/i.test(m.text())) csp.push(m.text());
    });
  // Ohne PDF lädt niemand pdf.js.
  const library: string[] = [];
  player.on('request', (r) => {
    if (/pdf\.worker/.test(r.url())) library.push(r.url());
  });
  const fonts: string[] = [];
  gmCtx.on('response', (r) => {
    if (r.url().includes('/pdfjs/standard_fonts/')) fonts.push(`${r.status()}`);
  });
  await gm.goto(`/a/${adv.id}`);
  await player.goto(`/a/${adv.id}`);

  await gm.getByRole('tab', { name: 'Handouts' }).click();
  await gm.getByRole('button', { name: '+ Neues Handout' }).click();
  await gm.getByLabel('Titel').fill('Alter Band');
  await gm.locator('.image-picker input[type=file]').setInputFiles({
    name: 'Band.pdf',
    mimeType: 'application/pdf',
    buffer: simplePdf(['Eins', 'Zwei', 'Drei']),
  });
  await expect(gm.locator('.image-picker select')).not.toHaveValue('');
  await gm.getByRole('button', { name: 'Anlegen', exact: true }).click();

  // SL liest: Seite 1, blättern.
  await gm.getByTestId('handout').getByText('Alter Band').click();
  const viewer = gm.getByTestId('pdf-viewer');
  await expect(viewer).toContainText('Seite 1 von 3');
  await viewer.getByRole('button', { name: 'Nächste Seite' }).click();
  await expect(viewer.locator('canvas[data-page="2"]')).toBeVisible();
  await gm.keyboard.press('Escape');

  // Bühne ab Seite 2, dann weiter zu Seite 3.
  await gm.getByTestId('handout').getByRole('button', { name: 'Zeigen' }).click();
  await gm.getByTestId('stage-page').fill('9');
  await gm.getByTestId('stage-submit').click();
  await expect(gm.getByText('Die PDF hat nur 3 Seiten.')).toBeVisible();
  await gm.getByTestId('stage-page').fill('2');
  await gm.getByTestId('stage-submit').click();
  const img = player.getByTestId('stage').locator('img');
  const loaded = () => img.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0);
  await expect(img).toHaveAttribute('src', /page=2$/);
  await expect.poll(loaded).toBe(true);
  await gm.getByTestId('stage').getByRole('button', { name: 'Nächste Seite' }).click();
  await expect(img).toHaveAttribute('src', /page=3$/);
  await expect.poll(loaded).toBe(true);
  const src = (await img.getAttribute('src'))!;
  const status = async (url: string) => (await pCtx.request.get(url)).status();
  expect(await status(src.replace('page=3', 'page=2'))).toBe(404);
  expect(await status(src.replace('?page=3', ''))).toBe(404);
  expect(library).toEqual([]);
  await gm.getByTestId('stage').getByRole('button', { name: 'Für alle schließen' }).click();
  await expect(player.getByTestId('stage')).toBeHidden();

  // Freigeben: Spieler liest selbst.
  await gm.getByTestId('handout').getByLabel('Sichtbar für').selectOption('all');
  await player.getByRole('tab', { name: 'Handouts' }).click();
  await player.getByTestId('handout').click();
  await expect(player.getByTestId('pdf-viewer')).toContainText('Seite 1 von 3');
  const canvas = player.locator('canvas[data-page="1"]');
  await expect(canvas).toBeVisible();
  // Schrift wirklich gezeichnet (dunkle Bildpunkte auf Weiß).
  const dark = await canvas.evaluate((c: HTMLCanvasElement) => {
    const { data } = c.getContext('2d')!.getImageData(0, 0, c.width, c.height);
    return data.filter((v, i) => i % 4 === 0 && v < 100).length;
  });
  expect(dark).toBeGreaterThan(100);
  expect(fonts.length).toBeGreaterThan(0);
  expect(new Set(fonts)).toEqual(new Set(['200']));
  expect(csp).toEqual([]);
});
