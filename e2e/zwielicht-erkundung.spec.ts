import { expect, test, type Page } from './test';
import { gmSocket, type Msg } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Erkundungsrunden: Zugfolge ohne
 * Kampf, die Uhr rückt vor, eine Begegnung erscheint nur bei der SL, Kampf und zurück.
 */

type State = {
  me: { playerId: string };
  time: { seconds: number } | null;
  scenes: Record<string, { crawl?: { tableId: string | null; chance: number } }>;
  combat: { active: boolean; combatants: unknown[] };
};
const state = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __vtt: { getState(): unknown } }).__vtt.getState(),
  ) as Promise<State>;
const TEN_MINUTES = 600;

test('Erkundungsrunden: reihum, Uhr, Begegnung, Kampf und zurück', async ({ browser, baseURL }) => {
  const ctx = await browser.newContext();
  expect(await loginGm(ctx)).toBe(true);
  const { adventure: adv } = (await (
    await ctx.request.post('/api/adventures', { data: { name: 'Gruft', samples: false } })
  ).json()) as { adventure: { id: string; inviteToken: string } };
  const playerCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await playerCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  const { ws, act } = await gmSocket(ctx, baseURL!, adv.id);
  const kind = (k: string) => (m: Msg) => m.type === 'upsert' && m.kind === k;
  const scene = (await act({ type: 'scene.create', name: 'Gruft' }, kind('scene'))).item as {
    id: string;
  };
  await act({ type: 'scene.activate', id: scene.id }, (m) => m.type === 'upsert');
  await act({ type: 'table.create', name: 'Gruft', rows: ['Drei Ghule'] }, kind('rollTable'));

  const gm = await ctx.newPage();
  const player = await playerCtx.newPage();
  for (const page of [gm, player]) {
    await page.goto(`/a/${adv.id}`);
    await page.waitForFunction(() => !!(window as unknown as { __vttMap?: unknown }).__vttMap);
  }
  const { playerId } = (await state(player)).me;
  for (const [name, x, ownerPlayerId] of [
    ['Alrik', 300, playerId],
    ['Bela', 400, null],
  ] as const)
    await act(
      {
        ...{ type: 'token.create', sceneId: scene.id, name, assetId: null, color: '#3366aa' },
        ...{ x, y: 300, size: 1, hidden: false, ownerPlayerId },
      },
      kind('token'),
    );

  await gm.getByRole('tab', { name: 'Kampf' }).click();
  await gm.getByText('Dauer und Begegnungen dieser Szene').click();
  await gm.getByLabel('Tabelle für Begegnungen').selectOption({ label: 'Gruft' });
  await gm.getByLabel('Begegnung je Probe (%)').fill('100');
  await gm.getByLabel('Begegnung je Probe (%)').blur();
  await expect.poll(async () => (await state(gm)).scenes[scene.id]!.crawl?.chance).toBe(100);
  await gm.getByRole('button', { name: 'Beginnen', exact: true }).click();

  // Ohne Auswahl beginnt nur die Figur des Spielers; Bela kommt per Auswahl dazu.
  const bar = gm.locator('.crawl-bar');
  const phone = player.locator('.crawl-bar');
  await expect(bar.locator('li.current')).toHaveText('Alrik');
  const order = await gm.evaluate(() => {
    const s = (
      window as unknown as { __vtt: { getState(): { tokens: Record<string, { name: string }> } } }
    ).__vtt.getState();
    const id = (name: string) => Object.entries(s.tokens).find(([, t]) => t.name === name)![0];
    return [id('Alrik'), id('Bela')];
  });
  await act({ type: 'crawl.set', ids: order }, (m) => m.type === 'crawl');
  await expect(phone).toContainText('Bela');
  await player.screenshot({ path: 'test-results/erkundung-handy.png' });

  const start = (await state(gm)).time!.seconds;
  await phone.getByRole('button', { name: 'Zug beenden' }).click();
  await expect(bar.locator('li.current')).toHaveText('Bela');
  await expect(phone.getByRole('button', { name: 'Zug beenden' })).toHaveCount(0);
  await bar.getByRole('button', { name: 'Nächster Zug' }).click();
  await expect(bar).toContainText('Erkundung, Runde 2');
  await expect.poll(async () => (await state(gm)).time!.seconds - start).toBe(TEN_MINUTES);
  await expect(gm.getByTestId('table-result')).toContainText('Drei Ghule');
  await expect(player.locator('body')).not.toContainText('Ghule');
  await gm.screenshot({ path: 'test-results/erkundung-sl.png' });

  await gm.getByRole('button', { name: 'In den Kampf' }).click();
  await expect.poll(async () => (await state(gm)).combat.combatants.length).toBe(2);
  await gm.getByRole('button', { name: 'Kampf beginnen' }).click();
  await expect(bar).toHaveCount(0);
  await expect(gm.locator('.initiative-bar')).toHaveCount(1);
  await act({ type: 'combat.end' }, (m) => m.type === 'combat');
  await expect(bar).toContainText('Erkundung, Runde 2');
  await gm.getByRole('button', { name: 'Beenden', exact: true }).click();
  await expect(phone).toHaveCount(0);

  ws.close();
  await playerCtx.close();
  await ctx.close();
});
