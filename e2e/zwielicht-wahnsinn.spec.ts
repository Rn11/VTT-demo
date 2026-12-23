import { expect, test, type Page } from './test';
import { gmSocket, type Msg } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Wahnsinn und Bindungen (#183):
 * Anfall in Call of Cthulhu, Abwälzen, Störung und Zwischenzeit in Delta Green. Spieler am Handy.
 */

const shot = async (page: Page, name: string) => {
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-${name}.png` });
};
const isSheet = (m: Msg) => m.type === 'upsert' && m.kind === 'character';

test('Wahnsinn, Bindungen und Zwischenzeit', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const created = await gmCtx.request.post('/api/adventures', {
    data: { name: 'Wahnsinn', samples: false },
  });
  const adv = (await created.json()).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  expect(join.ok()).toBe(true);

  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const ownerPlayerId = snapshot.players.find((p) => p.name === 'Alex')!.id;
  const make = async (name: string, templateId: string, values: object) => {
    const made = await act({ type: 'character.create', name, templateId, ownerPlayerId }, isSheet);
    const { id } = made.item as { id: string };
    await act({ type: 'character.update', id, values }, isSheet);
    return id;
  };
  const ivy = await make('Ivy', 'coc7', { san: 60, int: 99 });
  const dana = await make('Dana', 'deltagreen', {
    san: 50,
    pow: 10,
    cha: 12,
    wp: 9,
    bp: 45,
    bonds: 'Anna: 12\nMax: 8',
  });
  const ask = (id: string) =>
    act(
      {
        type: 'check.request',
        field: 'san',
        characterIds: [id],
        sanity: { success: '20', fail: '20' },
      },
      (m) => m.type === 'message',
    );

  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  await player.getByRole('tab', { name: 'Protokoll' }).click();
  await ask(ivy);
  await player.getByTestId('check-roll').last().click();
  await expect(player.getByText('Ivy ist wahnsinnig, auf unbestimmte Zeit.')).toBeVisible();
  await expect(player.getByText(/Anfall von Ivy/)).toBeVisible();
  await shot(player, 'anfall');

  await ask(dana);
  await player.getByTestId('check-roll').last().click();
  const bonds = player.getByTestId('bond-project');
  await expect(bonds).toHaveCount(2);
  await shot(player, 'abwaelzen');
  await bonds.first().click();
  await expect(player.getByText(/auf eine Bindung abgewälzt/)).toBeVisible();
  await expect(bonds).toHaveCount(0);
  await player.getByTestId('disorder-roll').click();
  await expect(player.getByText(/Neue Störung/)).toBeVisible();

  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await gm.getByRole('tab', { name: 'Charaktere' }).click();
  await gm.getByTestId('downtime-open').click();
  await gm.getByTestId('downtime-start').click();
  await expect(gm.getByRole('button', { name: 'Zwischenzeit beenden' })).toBeVisible();

  await player.getByRole('tab', { name: 'Charaktere' }).click();
  await player.getByTestId('character').filter({ hasText: 'Dana' }).click();
  await expect(player.getByTestId('mind-trait')).toHaveCount(1);
  const form = player.getByTestId('downtime-form');
  await form.getByLabel('Womit verbringst du die Zeit?').selectOption('newBond');
  await expect(form.getByTestId('downtime-spend')).toBeDisabled();
  await form.getByLabel('Welche Bindung kommt zu kurz?').selectOption('Max');
  await form.getByLabel('Name der neuen Bindung').fill('Eva');
  await form.scrollIntoViewIfNeeded();
  await shot(player, 'zwischenzeit');
  await form.getByTestId('downtime-spend').click();
  await expect(form).toHaveCount(0);

  // SL beendet den Wahnsinn am Bogen.
  await gm.getByTestId('character').filter({ hasText: 'Ivy' }).click();
  const mind = gm.getByTestId('sheet-mind');
  await expect(mind.getByTestId('madness-state')).toContainText('auf unbestimmte Zeit');
  await mind.scrollIntoViewIfNeeded();
  await shot(gm, 'sl');
  await mind.getByRole('button', { name: 'Wahnsinn beenden' }).click();
  await expect(mind.getByTestId('madness-state')).toContainText('Bei klarem Verstand');
  ws.close();
});
