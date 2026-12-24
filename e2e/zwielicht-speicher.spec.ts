import { expect, test } from './test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Speicherübersicht (#154): umbenennen,
 * Schlagworte, Unbenutztes löschen; benutzte Dateien bleiben.
 */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

test('Dateien umbenennen, verschlagworten und Unbenutztes löschen', async ({
  browser,
  baseURL,
}) => {
  const ctx = await browser.newContext();
  expect(await loginGm(ctx)).toBe(true);
  const res = await ctx.request.post('/api/adventures', {
    data: { name: 'Speicherprobe', samples: false },
  });
  const adv = (await res.json()).adventure as { id: string };
  const upload = async (name: string) => {
    const r = await ctx.request.post(`/api/adventures/${adv.id}/assets`, {
      multipart: { file: { name: `${name}.png`, mimeType: 'image/png', buffer: PNG } },
    });
    return (await r.json()).asset as { id: string };
  };
  const used = await upload('IMG_1');
  await upload('IMG_2');
  const { ws, act } = await gmSocket(ctx, baseURL!, adv.id);
  await act(
    { type: 'handout.create', title: 'Brief', body: '', assetId: used.id },
    (m) => m.type === 'upsert' && m.kind === 'handout',
  );
  ws.close();

  const page = await ctx.newPage();
  page.on('dialog', (d) => void d.accept());
  await page.goto('/');
  const row = page.getByTestId('adventure').filter({ hasText: 'Speicherprobe' });
  await expect(row.getByTestId('adventure-size')).toContainText('kB');

  await page.goto(`/a/${adv.id}`);
  await page.getByRole('tab', { name: 'Szene' }).click();
  await page.getByRole('button', { name: 'Dateien und Speicher' }).click();
  const dialog = page.getByRole('dialog', { name: 'Dateien und Speicher' });
  const files = dialog.getByTestId('storage-file');
  await expect(files).toHaveCount(2);

  // Schlagworte für alle zugleich; Benutztes bleibt beim Löschen außen vor.
  await dialog.getByRole('button', { name: 'Alle auswählen' }).click();
  await expect(dialog.getByRole('button', { name: 'Löschen (1)' })).toBeEnabled();
  await dialog.getByLabel('Schlagworte der Auswahl (2)').first().getByRole('combobox').fill('Alt');
  await dialog.getByRole('button', { name: 'Hinzufügen' }).click();
  await expect(files.filter({ hasText: 'Alt' })).toHaveCount(2);
  await dialog.getByRole('button', { name: 'Entfernen: Alt' }).click();
  await expect(files.filter({ hasText: 'Alt' })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Auswahl aufheben' }).last().click();

  await dialog.getByRole('button', { name: 'Name und Schlagworte: IMG_1' }).click();
  await dialog.getByLabel('Name', { exact: true }).fill('Brief des Barons');
  await dialog.getByRole('textbox', { name: 'Schlagworte' }).fill('Intrige, Stadt');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect(files.filter({ hasText: 'Brief des Barons' })).toContainText('Intrige');

  await dialog.getByRole('button', { name: 'Unbenutzte auswählen' }).click();
  await dialog.getByRole('button', { name: 'Löschen (1)' }).click();
  await expect(dialog.getByRole('status')).toContainText('Gelöscht: 1');
  await expect(files).toHaveCount(1);
  await page.keyboard.press('Escape');

  // Schlagwort grenzt die Bilder ein, die Suche findet auch danach.
  const pictures = page.locator('.image-grid li');
  await expect(pictures).toHaveCount(1);
  await page.getByRole('button', { name: 'Stadt', exact: true }).click();
  await expect(pictures).toHaveCount(1);
  await page.getByRole('searchbox', { name: 'Name oder Schlagwort suchen' }).fill('hafen');
  await expect(pictures).toHaveCount(0);
  await ctx.close();
});
