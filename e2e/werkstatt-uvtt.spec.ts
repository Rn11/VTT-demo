import { expect, test } from './test';
import { loginGm } from './gm-login';

/* Läuft nach table.spec (Dateiname), das das Konto per Oberfläche einrichtet. Dungeondraft-Karte (.dd2vtt) als Szene importieren. */

/** Kleinstes gültiges PNG (1 × 1, grau). */
const PNG_1X1 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNoAAAAggCBd81ytgAAAABJRU5ErkJggg==';

const dd2vtt = {
  format: 0.3,
  resolution: { map_origin: { x: 0, y: 0 }, map_size: { x: 6, y: 4 }, pixels_per_grid: 70 },
  line_of_sight: [
    [
      { x: 2, y: 0 },
      { x: 0, y: 0 },
      { x: 0, y: 4 },
      { x: 6, y: 4 },
      { x: 6, y: 0 },
      { x: 3, y: 0 },
    ],
  ],
  portals: [
    {
      bounds: [
        { x: 2, y: 0 },
        { x: 3, y: 0 },
      ],
      closed: true,
    },
  ],
  lights: [{ position: { x: 3, y: 2 }, range: 4, color: 'ffffcc66' }],
  environment: { ambient_light: 'ffffffff' },
  image: PNG_1X1,
};

test('SL importiert eine Dungeondraft-Karte samt Wänden, Tür und Licht', async ({ page }) => {
  const api = page.request;
  expect(await loginGm(page.context())).toBe(true);
  const adv = (await (await api.post('/api/adventures', { data: { name: 'Import' } })).json())
    .adventure as { id: string };

  await page.goto(`/a/${adv.id}`);
  await page.getByRole('tab', { name: /Szene/ }).click();
  await expect(page.getByRole('button', { name: /Karten als Szenen hinzufügen/ })).toBeVisible();
  await page.getByTestId('map-files').setInputFiles({
    name: 'Gruft.dd2vtt',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(JSON.stringify(dd2vtt)),
  });
  const setup = page.getByTestId('scene-setup');
  await expect(setup.getByText('Wände: 5, Türen: 1')).toBeVisible({ timeout: 20_000 });
  await expect(setup.getByText('Spieler sehen diese Szene noch nicht.')).toBeVisible();
  await setup.getByRole('button', { name: 'Fertig' }).click();
  await expect(page.getByRole('button', { name: 'Gruft', exact: true })).toBeVisible();

  // Kaputte Datei: verständliche Fehlermeldung.
  await page.getByTestId('map-files').setInputFiles({
    name: 'kaputt.uvtt',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('{"hallo":1}'),
  });
  await expect(page.getByText(/keine gültige Universal-VTT-Karte/)).toBeVisible();
});
