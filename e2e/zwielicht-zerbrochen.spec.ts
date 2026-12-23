import { expect, test } from './test';
import { gmSocket, type Msg } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Mörk Borg (#193): Last und
 * Zweihänder im Bogen, Heilmittel, Omen für DR −4 am Handy; Verbessern durch die SL.
 */

const isSheet = (m: Msg) => m.type === 'upsert' && m.kind === 'character';
const entry = (name: string, extra: object = {}) => ({
  kind: 'item',
  name,
  qty: 1,
  note: '',
  roll: '',
  uses: null,
  usesMax: null,
  ...extra,
});

test('Mörk Borg: Last, Zweihänder, Heilmittel, DR −4 und Verbessern', async ({
  browser,
  baseURL,
}) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const created = await gmCtx.request.post('/api/adventures', {
    data: { name: 'Nach dem Ende', samples: false },
  });
  const adv = (await created.json()).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  expect(join.ok()).toBe(true);
  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const alex = snapshot.players.find((p) => p.name === 'Alex')!.id;
  const { id } = (
    await act(
      { type: 'character.create', name: 'Grim', templateId: 'morkborg', ownerPlayerId: alex },
      isSheet,
    )
  ).item as { id: string };
  await act(
    {
      type: 'character.update',
      id,
      // Präsenz −30: Jede Probe misslingt.
      values: { hp: 2, hpMax: 3, strength: -6, presence: -30, omens: 3, powersLeft: 3 },
      items: [
        entry('Henkersklinge', { roll: '1d10', weapon: 'str', note: 'Braucht beide Hände.' }),
        entry('Seil'),
        entry('Bitterwurz', { roll: '1d6', uses: 2, usesMax: 2 }),
        entry('Schwarze Flamme', { kind: 'ability', level: 1, roll: '1d8' }),
      ],
    },
    isSheet,
  );

  await player.getByRole('tab', { name: 'Charaktere' }).click();
  await player.getByTestId('character').filter({ hasText: 'Grim' }).click();
  await expect(player.getByTestId('mb-load')).toContainText('Last 3/2');
  await expect(player.getByTestId('mb-load')).toContainText('Überladen');
  const cast = player.getByTestId('cast-Schwarze Flamme');
  await expect(cast.getByTestId('mb-power-block')).toContainText('Zweihänder');
  await player.getByLabel('in den Händen: Henkersklinge').uncheck();
  await expect(cast.getByTestId('spell-check')).toBeVisible();
  await player.getByTestId('mb-use-Bitterwurz').click();
  await expect(player.getByLabel('TP aktuell', { exact: true })).toHaveValue('3');
  if (process.env.SHOT) {
    await player.getByTestId('mb-load').scrollIntoViewIfNeeded();
    await player.screenshot({ path: `${process.env.SHOT}-bogen.png` });
  }
  await player.keyboard.press('Escape');

  // Verdeckte DR: Das Omen steht immer zur Wahl, sonst verriete das Angebot sie.
  await act(
    { type: 'check.request', characterIds: [id], field: 'presence', dc: 12, dcHidden: true },
    (m) => m.type === 'message',
  );
  await player.getByRole('tab', { name: 'Protokoll' }).click();
  await expect(player.getByText('Grim versorgt Grim mit „Bitterwurz“')).toBeVisible();
  const check = player.getByTestId('check-log').last();
  await check.getByRole('button').first().click();
  const ease = player.getByTestId('omen-ease');
  await expect(ease).toBeVisible();
  if (process.env.SHOT) await player.screenshot({ path: `${process.env.SHOT}-probe.png` });
  await ease.click();
  await expect(check.getByTestId('luck-used')).toContainText('Omen');
  await expect(ease).toHaveCount(0);

  // 6W10 schaffen 3 TP immer: Das Maximum steigt.
  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await gm.getByRole('tab', { name: 'Charaktere' }).click();
  gm.on('dialog', (d) => void d.accept());
  await gm.getByTestId('mb-improve-all').click();
  await expect(player.getByText(/Grim verbessert sich: TP maximal \+\d/)).toBeVisible();

  ws.close();
  await gmCtx.close();
  await pCtx.close();
});
