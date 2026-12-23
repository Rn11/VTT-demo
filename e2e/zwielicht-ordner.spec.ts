import { expect, test } from './test';
import type { Locator, Page } from '@playwright/test';
import { gmSocket, type Msg } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Szenen und Bögen in Ordner legen,
 * per Griff und Pfeiltasten sortieren, ganzes Gebäude kopieren (#159).
 */

async function dragTo(page: Page, handle: Locator, target: Locator, part: number) {
  await handle.scrollIntoViewIfNeeded();
  const from = (await handle.boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  const to = (await target.boundingBox())!;
  await page.mouse.move(to.x + to.width / 2, to.y + to.height * part, { steps: 5 });
  await page.mouse.up();
}

test('Szenen und Bögen in Ordnern sortieren, Gebäude kopieren', async ({ browser, baseURL }) => {
  const ctx = await browser.newContext();
  expect(await loginGm(ctx)).toBe(true);
  const res = await ctx.request.post('/api/adventures', {
    data: { name: 'Ordner', samples: false },
  });
  const adv = (await res.json()).adventure as { id: string };
  const { ws, act } = await gmSocket(ctx, baseURL!, adv.id);
  const upsert = (kind: string) => (m: Msg) => m.type === 'upsert' && m.kind === kind;
  const make = async (msg: Msg, kind: string) =>
    (await act(msg, upsert(kind))).item as { id: string };
  const tower = await make({ type: 'scene.create', name: 'Turm' }, 'scene');
  await make({ type: 'scene.create', name: 'Markt' }, 'scene');
  await make({ type: 'scene.create', name: 'Hafen' }, 'scene');
  for (const name of ['Alma', 'Bert', 'Cora'])
    await make(
      { type: 'character.create', name, templateId: 'dnd5e', ownerPlayerId: null },
      'character',
    );

  const page = await ctx.newPage();
  await page.goto(`/a/${adv.id}`);
  await page.getByRole('tab', { name: 'Szene' }).click();
  const scenes = page.locator('.scene-list li');
  const scene = (name: string) => scenes.filter({ hasText: name });
  // Oberste Zeile dieses Namens (Szene oder Bogen).
  const handle = (name: string) =>
    page
      .locator('[data-sort-id]')
      .filter({ hasText: name })
      .first()
      .getByRole('button', { name: 'Reihenfolge ändern' });
  await expect(scenes).toContainText(['Turm', 'Markt', 'Hafen']);

  // Ziehen vor die erste Zeile, dann mit der Tastatur; der Griff behält den Fokus.
  await dragTo(page, handle('Hafen'), scene('Turm'), 0.2);
  await expect(scenes).toContainText(['Hafen', 'Turm', 'Markt']);
  await handle('Hafen').press('ArrowDown');
  await expect(scenes).toContainText(['Turm', 'Hafen', 'Markt']);
  await expect(handle('Hafen')).toBeFocused();
  await handle('Hafen').press('ArrowDown');
  await expect(scenes).toContainText(['Turm', 'Markt', 'Hafen']);

  // Ordner über das Feld der Szene anlegen, zweite Szene auf den Ordnerkopf ziehen.
  await scene('Markt').getByRole('button', { name: 'Markt', exact: true }).click();
  await page.getByRole('combobox', { name: 'Ordner' }).fill('Stadt');
  await page.keyboard.press('Enter');
  const folder = page.getByTestId('folder');
  await expect(folder.locator('li')).toContainText(['Markt']);
  await dragTo(page, handle('Hafen'), folder.locator('summary'), 0.5);
  await expect(folder.locator('li')).toContainText(['Markt', 'Hafen']);

  // Gebäude mit Stockwerk kopieren.
  await act(
    { type: 'floor.add', sceneId: tower.id, where: 'above', name: 'Turm – 1. OG' },
    upsert('scene'),
  );
  await expect(scenes).toHaveCount(4);
  await scene('1. OG').getByRole('button', { name: 'Szene kopieren' }).click();
  const form = page.getByRole('form', { name: 'Szene kopieren: Turm – 1. OG' });
  await form.getByRole('checkbox', { name: 'Ganzes Gebäude kopieren' }).check();
  await expect(form.getByLabel('Name der Szene')).toHaveValue('Turm (Kopie)');
  await form.getByLabel('Name der Szene').fill('Alter Turm');
  await form.getByRole('button', { name: 'Kopieren', exact: true }).click();
  await expect(scenes).toHaveCount(6);
  await expect(scene('Alter Turm – 1. OG')).toHaveCount(1);

  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/szenen.png` });

  // Bögen: ziehen öffnet den Bogen nicht.
  await page.getByRole('tab', { name: 'Charaktere' }).click();
  const sheets = page.getByTestId('character');
  await expect(sheets).toContainText(['Alma', 'Bert', 'Cora']);
  await dragTo(page, handle('Alma'), sheets.filter({ hasText: 'Cora' }), 0.8);
  await expect(sheets).toContainText(['Bert', 'Cora', 'Alma']);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await sheets.filter({ hasText: 'Cora' }).click();
  await page.getByRole('dialog').getByRole('combobox', { name: 'Ordner' }).fill('NSC');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await expect(folder.getByTestId('character')).toContainText(['Cora']);
  ws.close();
  await ctx.close();
});

test('am Handy mit dem Finger sortieren', async ({ browser, baseURL }) => {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  expect(await loginGm(ctx)).toBe(true);
  const res = await ctx.request.post('/api/adventures', {
    data: { name: 'Finger', samples: false },
  });
  const adv = (await res.json()).adventure as { id: string };
  const { ws, act } = await gmSocket(ctx, baseURL!, adv.id);
  for (const name of ['Eins', 'Zwei', 'Drei mit einem ziemlich langen Namen'])
    await act({ type: 'scene.create', name }, (m) => m.type === 'upsert' && m.kind === 'scene');
  ws.close();
  const page = await ctx.newPage();
  await page.goto(`/a/${adv.id}`);
  await page.getByRole('tab', { name: 'Szene' }).click();
  const scenes = page.locator('.scene-list li');
  await expect(scenes).toContainText(['Eins', 'Zwei', 'Drei']);
  await scenes.last().evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const from = (await scenes
    .first()
    .getByRole('button', { name: 'Reihenfolge ändern' })
    .boundingBox())!;
  const to = (await scenes.last().boundingBox())!;
  const cdp = await ctx.newCDPSession(page);
  const touch = (type: string, x?: number, y?: number) =>
    cdp.send('Input.dispatchTouchEvent', {
      type: type as 'touchStart',
      touchPoints: x === undefined ? [] : [{ x, y: y! }],
    });
  const x = from.x + from.width / 2;
  const end = to.y + to.height * 0.8;
  await touch('touchStart', x, from.y + from.height / 2);
  for (const f of [0.3, 0.6, 1]) await touch('touchMove', x, from.y + (end - from.y) * f);
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/handy.png` });
  await touch('touchEnd');
  await expect(scenes).toContainText(['Zwei', 'Drei', 'Eins']);
  await ctx.close();
});
