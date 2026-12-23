import { expect, test, type Page } from './test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Eigenes Fenster (#158): Protokoll,
 * Bogen und Handout laufen live in einem zweiten Browserfenster, Kartensachen gehen an den Tisch.
 */

const popout = async (page: Page, open: () => Promise<void>) => {
  const [win] = await Promise.all([page.waitForEvent('popup'), open()]);
  return win;
};

test('Protokoll, Bogen und Handout in eigenen Fenstern', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext({ viewport: { width: 1400, height: 850 } });
  expect(await loginGm(gmCtx)).toBe(true);
  const adv = (
    await (
      await gmCtx.request.post('/api/adventures', { data: { name: 'Fenster', samples: false } })
    ).json()
  ).adventure as { id: string; inviteToken: string };
  const { ws, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  await act({ type: 'scene.create', name: 'Krypta' }, (m) => m.type === 'upsert');
  await act(
    { type: 'character.create', name: 'Brunhild', templateId: 'dnd5e', ownerPlayerId: null },
    (m) => m.type === 'upsert' && m.kind === 'character',
  );
  const made = (await act(
    {
      type: 'handout.create',
      title: 'Aushang',
      body: 'Auf zur [[Krypta]].',
      assetId: null,
      folder: '',
    },
    (m) => m.type === 'upsert' && m.kind === 'handout',
  )) as unknown as { item: { id: string } };

  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);

  // Protokoll: Wurf aus dem Fenster erscheint an beiden Stellen.
  const log = await popout(gm, () => gm.getByTestId('popout').click());
  await expect(log.getByRole('heading', { name: 'Protokoll' })).toBeVisible();
  await expect(log.getByTestId('popout')).toHaveCount(0);
  await log.getByRole('textbox', { name: 'Würfeln' }).fill('1W2+740');
  await log.getByRole('button', { name: 'Würfeln', exact: true }).click();
  await expect(log.locator('.log')).toContainText(/74[12]/);
  await expect(gm.locator('.log')).toContainText(/74[12]/);
  await log.screenshot({ path: test.info().outputPath('protokoll.png') });

  // Bogen: Dialog schließt, Änderungen kommen am Tisch an.
  await gm.getByRole('tab', { name: 'Charaktere' }).click();
  await gm.getByTestId('character').click();
  const sheet = await popout(gm, () => gm.getByRole('dialog').getByTestId('popout').click());
  await expect(gm.getByRole('dialog')).toHaveCount(0);
  const name = sheet.getByLabel('Name', { exact: true });
  await name.fill('Brunhild die Kühne');
  await name.blur();
  await expect(gm.getByTestId('character')).toContainText('Brunhild die Kühne');
  await expect(sheet).toHaveTitle('Brunhild die Kühne – Fenster');
  await sheet.screenshot({ path: test.info().outputPath('bogen.png') });

  // Handout: Verweis springt am Spieltisch.
  await gm.getByRole('tab', { name: 'Handouts' }).click();
  await gm.getByText('Aushang').click();
  const handout = await popout(gm, () => gm.getByRole('dialog').getByTestId('popout').click());
  await handout.getByTestId('text-ref').click();
  await expect(handout.getByRole('status')).toHaveText('Weiter am Spieltisch');
  await expect(gm.getByRole('tab', { name: 'Szene' })).toHaveAttribute('aria-selected', 'true');
  await handout.screenshot({ path: test.info().outputPath('handout.png') });

  // Ohne Spieltisch bleibt das Fenster nutzbar und sagt, was fehlt.
  await gm.close();
  await handout.reload();
  await handout.getByTestId('text-ref').click();
  await expect(handout.getByRole('alert')).toContainText('Spieltisch');
  await act({ type: 'handout.delete', id: made.item.id }, (m) => m.type === 'remove');
  await expect(handout.getByText('Nicht mehr verfügbar.')).toBeVisible();
  ws.close();
});

test('Fremde bekommen im Fenster nichts zu sehen', async ({ browser }) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const { adventure } = (await (
    await gmCtx.request.post('/api/adventures', { data: { name: 'Zu', samples: false } })
  ).json()) as { adventure: { id: string } };
  const page = await (await browser.newContext()).newPage();
  await page.goto(`/a/${adventure.id}/window/log`);
  await expect(page.locator('.center-msg')).toContainText('keinen Zugang');
});
