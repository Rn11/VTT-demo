import { expect, test } from './test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. SL gruppiert zwei Goblins, würfelt
 * einmal für beide, führt sie im gemeinsamen Zug; der überraschte Spieler sieht Marke und Timer.
 */

test('Gruppeninitiative, Überraschung und Zug-Timer', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const adv = (
    await (
      await gmCtx.request.post('/api/adventures', { data: { name: 'Überfall', samples: false } })
    ).json()
  ).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext();
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  expect(join.ok()).toBe(true);

  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  const { ws, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const isCombat = (m: { type: string }) => m.type === 'combat';

  await gm.getByRole('tab', { name: 'Kampf' }).click();
  await gm.getByText('Gruppen, Timer, Hort, Überraschung').click();
  await gm.getByLabel('Gleichartige NSC gruppieren').click();
  await expect(gm.getByLabel('Gleichartige NSC gruppieren')).toBeChecked();
  await gm.getByLabel('Zug-Timer').selectOption('60');
  const npc = (name: string, initiative: number | null = null) => ({
    name,
    tokenId: null,
    characterId: null,
    hidden: false,
    initiative,
  });
  await act({ type: 'combat.add', entries: [npc('Goblin'), npc('Goblin 2')] }, isCombat);
  await act({ type: 'combat.add', entries: [npc('Wache', -5)] }, isCombat);

  const group = gm.getByTestId('combat-group');
  await expect(group).toContainText('Goblin ×2');
  await group.getByRole('button', { name: 'Initiative würfeln: Goblin ×2' }).click();
  await expect(group.getByLabel('Initiative: Goblin ×2')).not.toHaveValue('');
  await gm.getByRole('button', { name: 'Überrascht setzen: Wache' }).click();
  await gm.getByRole('button', { name: 'Kampf beginnen' }).click();

  const bar = player.locator('.initiative-bar');
  await expect(bar.locator('li.current')).toContainText('Goblin ×2');
  await expect(bar.getByTestId('turn-timer')).toContainText(/0:5\d|1:00/);
  await expect(bar.getByTestId('surprised')).toHaveCount(1);

  const focus = gm.getByRole('group', { name: 'Wer aus der Gruppe handelt' }).first();
  await focus.getByRole('button', { name: 'Goblin 2' }).click();
  await expect(focus.getByRole('button', { name: 'Goblin 2' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await gm.screenshot({ path: 'test-results/gruppenini.png' });

  const next = gm.locator('.initiative-bar').getByRole('button', { name: /Nächster Zug/ });
  await next.click();
  await expect(bar.locator('li.current')).toContainText('Wache');
  await next.click();
  await expect(bar.locator('li.current')).toContainText('Goblin ×2');
  await expect(bar.getByTestId('surprised')).toHaveCount(0);

  ws.close();
  await gmCtx.close();
  await pCtx.close();
});
