import { expect, test } from './test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Echte Würfel (#206): Die SL schaltet
 * sie frei, der Spieler trägt die Augen ein oder überlässt den Wurf dem Server.
 */

test('Augen echter Würfel eintragen', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const adv = (
    await (
      await gmCtx.request.post('/api/adventures', {
        data: { name: 'Echte Würfel', samples: false },
      })
    ).json()
  ).adventure as { id: string; inviteToken: string };
  const { act } = await gmSocket(gmCtx, baseURL!, adv.id);
  await act(
    { type: 'scene.create', name: 'Halle' },
    (m) => m.type === 'upsert' && m.kind === 'adventure',
  );
  const pCtx = await browser.newContext({ viewport: { width: 390, height: 800 } });
  await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);

  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await gm.getByRole('tab', { name: 'Spieler' }).click();
  const own = gm.getByRole('checkbox', { name: 'Echte Würfel' });
  await expect(own).not.toBeChecked();
  await own.click();
  await expect(own).toBeChecked();
  await gm.getByRole('tab', { name: 'Protokoll' }).click();

  const chat = player.locator('#chat-input');
  const throwIt = async (command: string) => {
    await chat.fill(command);
    await chat.press('Enter');
    return player.getByTestId('hand-dice');
  };
  const form = await throwIt('/r 2d6!+3');
  const enter = form.getByRole('button', { name: 'Eintragen' });
  const field = (n: number) => form.getByLabel(`Wurf: Würfel ${n}, W6`);
  await expect(field(1)).toBeFocused();
  await field(1).fill('4');
  await field(2).fill('9');
  await expect(enter).toBeDisabled();
  // Eine 6 würfelt weiter: ein Feld mehr.
  await field(2).fill('6');
  await expect(enter).toBeDisabled();
  await field(3).fill('2');
  await player.screenshot({ path: test.info().outputPath('echte-wuerfel.png') });
  await field(3).press('Enter');
  await expect(form).toHaveCount(0);
  const last = gm.getByTestId('roll-total').last();
  await expect(last).toHaveText('15');
  await expect(gm.getByTestId('hand-tag')).toHaveCount(1);

  // Der Server darf weiter würfeln, Abbrechen verwirft den Wurf.
  await (await throwIt('/r d20')).getByRole('button', { name: 'Server würfelt' }).click();
  await expect(gm.getByTestId('roll-total')).toHaveCount(2);
  await expect(gm.getByTestId('hand-tag')).toHaveCount(1);
  await (await throwIt('/r d20')).getByRole('button', { name: 'Abbrechen' }).click();
  await expect(form).toHaveCount(0);
  await expect(gm.getByTestId('roll-total')).toHaveCount(2);

  // Die SL trägt ihre Würfe auf Wunsch ebenfalls ein.
  await gm.getByRole('checkbox', { name: 'Eigene Würfe eintragen' }).check();
  await gm.screenshot({ path: test.info().outputPath('sl.png') });
  await gm.locator('#chat-input').fill('/r 1d6');
  await gm.locator('#chat-input').press('Enter');
  const mine = gm.getByTestId('hand-dice');
  await mine.getByLabel('Wurf: Würfel 1, W6').fill('5');
  await mine.getByRole('button', { name: 'Eintragen' }).click();
  await expect(gm.getByTestId('roll-total').last()).toHaveText('5');
  await expect(gm.getByTestId('hand-tag')).toHaveCount(2);
});
