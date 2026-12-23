import { expect, test, type Page } from './test';
import { gmSocket, type Msg } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Cthulhu-Regeln (#146): Bonuswürfel aus
 * dem Bogen, Forcieren und Glück am Protokoll, Steigerungsphase der SL. Spieler am Handy (390 px).
 */

const shot = async (page: Page, name: string) => {
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-${name}.png` });
};

test('Bonuswürfel, Forcieren, Glück und Steigerungsphase', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const created = await gmCtx.request.post('/api/adventures', {
    data: { name: 'Cthulhu', samples: false },
  });
  const adv = (await created.json()).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  expect(join.ok()).toBe(true);

  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const ownerPlayerId = snapshot.players.find((p) => p.name === 'Alex')!.id;
  const isSheet = (m: Msg) => m.type === 'upsert' && m.kind === 'character';
  const made = await act(
    { type: 'character.create', name: 'Ivy', templateId: 'coc7', ownerPlayerId },
    isSheet,
  );
  const ivy = (made.item as { id: string }).id;
  // Verborgenes 99 gelingt fast immer, Horchen 0 misslingt immer.
  const values = {
    spot: 99,
    listen: 0,
    dodge: 60,
    luck: 99,
    tick_library: true,
    library: 20,
    otherSkills: 'Reiten 99 %\nTanzen 20 %',
  };
  await act({ type: 'character.update', id: ivy, values }, isSheet);

  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  await player.getByRole('tab', { name: 'Charaktere' }).click();
  await player.getByTestId('character').click();
  const sheet = player.locator('.sheet');
  await sheet.getByTestId('tens-select').selectOption('1');
  await sheet.getByRole('button', { name: 'Würfeln: Verborgenes erkennen' }).click();
  // Der Bonuswürfel gilt nur einmal.
  await expect(sheet.getByTestId('tens-select')).toHaveValue('0');
  await expect(sheet.getByLabel('Steigerungshaken: Bibliotheksnutzung')).toBeChecked();
  // „Weitere Fertigkeiten“: Haken setzt der Server nach dem Wurf bzw. die Hand.
  const riding = sheet.getByLabel('Steigerungshaken: Reiten');
  for (let i = 0; i < 6 && !(await riding.isChecked()); i++) {
    await sheet.getByRole('button', { name: 'Würfeln: Reiten' }).click();
    await player.waitForTimeout(500);
  }
  await expect(riding).toBeChecked();
  await sheet.getByLabel('Steigerungshaken: Tanzen').click();
  await expect(sheet.getByLabel('Weitere Fertigkeiten', { exact: true })).toHaveValue(
    'Reiten 99 % ✓\nTanzen 20 % ✓',
  );
  await riding.scrollIntoViewIfNeeded();
  await shot(player, 'zeilen');
  await sheet.getByTestId('tens-select').scrollIntoViewIfNeeded();
  await shot(player, 'bogen');
  await player.keyboard.press('Escape');
  await player.getByRole('tab', { name: 'Protokoll' }).click();
  await expect(player.getByText('1 Bonuswürfel, niedrigster Zehner zählt')).toBeVisible();

  // Horchen 0 misslingt immer, ab 96 aber als Patzer ohne Angebot: dann neu anfordern.
  const push = player.getByTestId('percent-push');
  for (let i = 0; i < 6 && (await push.count()) === 0; i++) {
    await act(
      { type: 'check.request', field: 'listen', characterIds: [ivy], tens: -1 },
      (m: Msg) => m.type === 'message',
    );
    const card = player.getByTestId('check-log').last();
    await expect(card).toContainText('1 Strafe');
    await card.getByTestId('check-roll').click();
    await expect(card.getByTestId('check-total')).toBeVisible();
  }
  await push.scrollIntoViewIfNeeded();
  await shot(player, 'angebot');
  await push.click();
  await expect(player.getByTestId('percent-tag')).toContainText('forciert');
  await expect(push).toHaveCount(0);

  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await gm.getByRole('tab', { name: 'Charaktere' }).click();
  // Mit Rast und Steigerung daneben bleibt „Neuer Charakter“ im Bild.
  await expect(gm.getByRole('button', { name: '+ Neuer Charakter' })).toBeInViewport({
    ratio: 0.95,
  });
  gm.once('dialog', (d) => void d.accept());
  await gm.getByTestId('improve-phase').click();
  await gm.getByRole('tab', { name: 'Protokoll' }).click();
  await expect(gm.getByText(/Steigerung Ivy: .*Bibliotheksnutzung .*Tanzen .*Glück/)).toBeVisible();
  await shot(gm, 'steigerung');

  ws.close();
  await gmCtx.close();
  await pCtx.close();
});
