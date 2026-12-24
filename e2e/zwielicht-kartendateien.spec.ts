import sharp from 'sharp';
import { expect, test, type Page } from './test';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. SL zieht Dateien auf den Tisch:
 * Karten werden verborgene Szenen mit Raster, Bilder auf einer offenen Szene Figur oder Handout.
 */

type Scene = {
  id: string;
  name: string;
  gridSize: number;
  walls: number[][];
  darkness: number;
  fog: { enabled: boolean } | null;
};
type Token = { name: string; hidden: boolean; sceneId: string };
type State = {
  adventure: { activeSceneId: string | null };
  viewSceneId: string | null;
  scenes: Record<string, Scene>;
  tokens: Record<string, Token>;
  handouts: Record<string, { title: string; visibility: string }>;
};

const CELL = 80;
const W = 14 * CELL;
const H = 10 * CELL;

/** Raum im Fels, 14 × 10 Felder; `lines`: Rasterlinien im Bild. */
function mapPng(lines: boolean): Promise<Buffer> {
  const d = [
    ...Array.from({ length: 14 }, (_, i) => `M${i * CELL} 0V${H}`),
    ...Array.from({ length: 10 }, (_, i) => `M0 ${i * CELL}H${W}`),
  ].join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
    <rect width="${W}" height="${H}" fill="#1c1a18"/>
    <rect x="160" y="160" width="800" height="480" fill="#c8bda6"/>
    ${lines ? `<path d="${d}" stroke="#8a8272" stroke-width="2"/>` : ''}</svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

/** Dateien wie aus dem Dateimanager auf die Karte ziehen. */
async function drop(page: Page, files: { name: string; type: string; data: Buffer }[]) {
  const transfer = await page.evaluateHandle(
    (list) => {
      const dt = new DataTransfer();
      for (const f of list) {
        const bytes = Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0));
        dt.items.add(new File([bytes], f.name, { type: f.type }));
      }
      return dt;
    },
    files.map((f) => ({ ...f, data: f.data.toString('base64') })),
  );
  const map = page.locator('.map-canvas canvas');
  await map.dispatchEvent('dragover', { dataTransfer: transfer });
  await expect(page.getByTestId('file-drop-hint')).toBeVisible();
  const box = (await map.boundingBox())!;
  const at = { clientX: box.x + box.width / 2, clientY: box.y + box.height / 2 };
  await map.dispatchEvent('drop', { dataTransfer: transfer, ...at });
  await expect(page.getByTestId('file-drop-hint')).toBeHidden();
}

/** Zustand im Browser lesen; `read` darf nichts von außen benutzen. */
const state = <T>(page: Page, read: (s: State) => T): Promise<T> =>
  page.evaluate(`(${read.toString()})(window.__vtt.getState())`);

test('Kartendateien auf den Tisch ziehen, einrichten; Bild wird Figur oder Handout', async ({
  page,
}) => {
  test.setTimeout(90_000);
  expect(await loginGm(page.context())).toBe(true);
  const adv = (
    await (await page.request.post('/api/adventures', { data: { name: 'Ziehen' } })).json()
  ).adventure as { id: string };
  await page.goto(`/a/${adv.id}`);
  await expect(page.locator('.map-canvas canvas')).toBeVisible();

  // Zwei Karten: Raster einmal aus dem Namen (hier halb so große Felder), einmal aus dem Bild.
  await drop(page, [
    { name: 'Raum_2.png', type: 'image/png', data: await mapPng(true) },
    { name: 'Alte_Gruft_28x20.png', type: 'image/png', data: await mapPng(false) },
    { name: 'liste.txt', type: 'text/plain', data: Buffer.from('x') },
  ]);
  await expect(page.getByText('Diese Dateiart kennt der Spieltisch nicht.')).toBeVisible({
    timeout: 30_000,
  });
  await page.keyboard.press('Escape');
  const setup = page.getByTestId('scene-setup');
  await expect(page.getByRole('dialog', { name: 'Szene einrichten (1/2)' })).toBeVisible();
  await expect
    .poll(() => state(page, (s) => Object.values(s.scenes).map((x) => [x.name, x.gridSize])))
    .toEqual([
      ['Alte Gruft', 40],
      ['Raum 2', 80],
    ]);
  expect(await state(page, (s) => s.adventure.activeSceneId)).toBeNull();

  // Alles an einer Stelle: Wände, Nebel, Dunkelheit, Raster.
  const adopt = setup.getByRole('button', { name: 'Wände übernehmen' });
  await expect(adopt).toBeEnabled({ timeout: 20_000 });
  await adopt.click();
  // Das Häkchen folgt dem Server; check() prüft sofort und scheitert, wenn die Antwort noch unterwegs ist.
  const fog = setup.getByLabel('Karte mit Nebel zudecken');
  await fog.click();
  await expect(fog).toBeChecked();
  await setup.getByLabel('Dunkelheit').selectOption('75');
  await setup.getByLabel('Felder in der Breite').fill('14');
  await setup.getByLabel('Felder in der Breite').blur();
  await expect
    .poll(() =>
      state(page, (s) => {
        const x = s.scenes[s.viewSceneId!]!;
        return [x.walls.length > 0, x.fog?.enabled, x.darkness, x.gridSize];
      }),
    )
    .toEqual([true, true, 0.75, 80]);
  await setup.getByRole('button', { name: 'Nächste Szene' }).click();
  await expect.poll(() => state(page, (s) => s.scenes[s.viewSceneId!]!.name)).toBe('Raum 2');
  await setup.getByRole('button', { name: 'Fertig' }).click();

  // Bild auf die offene Szene: erst fragen, dann verborgene Figur.
  const wolf = { name: 'Wolf.png', type: 'image/png', data: await mapPng(false) };
  await drop(page, [wolf]);
  const choice = page.getByTestId('drop-choice');
  await choice.getByRole('button', { name: /^Figur/ }).click();
  await expect
    .poll(() => state(page, (s) => Object.values(s.tokens).map((x) => [x.name, x.hidden])))
    .toEqual([['Wolf', true]]);

  await drop(page, [wolf]);
  await choice.getByRole('button', { name: /^Handout/ }).click();
  await expect
    .poll(() => state(page, (s) => Object.values(s.handouts).map((x) => [x.title, x.visibility])))
    .toEqual([['Wolf', 'none']]);

  // Neu laden: Die SL sieht eine Szene, obwohl den Spielern noch keine gezeigt wird.
  await page.reload();
  await expect.poll(() => state(page, (s) => s.viewSceneId)).not.toBeNull();
});
