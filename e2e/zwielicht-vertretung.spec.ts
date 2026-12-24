import { expect, test, type Page } from './test';
import { gmSocket, type Msg } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Vertretung (#209): Ben fehlt, Alex
 * übernimmt am Handy seinen Bogen, Ben kommt zurück und beendet es mit einem Klick.
 */

const PHONE = { width: 390, height: 844 };

const shot = async (page: Page, name: string) => {
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-${name}.png` });
};

test('Mitspieler vertritt einen fehlenden Spieler', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const created = await gmCtx.request.post('/api/adventures', {
    data: { name: 'Vertretung', samples: false },
  });
  const adv = (await created.json()).adventure as { id: string; inviteToken: string };
  const join = async (name: string) => {
    const ctx = await browser.newContext({ viewport: PHONE });
    const res = await ctx.request.post(`/api/join/${adv.inviteToken}`, { data: { name } });
    expect(res.ok()).toBe(true);
    return ctx;
  };
  const alexCtx = await join('Alex');
  const benCtx = await join('Ben');
  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const ben = snapshot.players.find((p) => p.name === 'Ben')!.id;
  await act(
    { type: 'character.create', name: 'Brom', templateId: 'dnd5e', ownerPlayerId: ben },
    (m: Msg) => m.type === 'upsert' && m.kind === 'character',
  );

  const alex = await alexCtx.newPage();
  await alex.goto(`/a/${adv.id}`);
  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await gm.getByRole('tab', { name: 'Spieler' }).click();
  const field = gm.getByLabel('Heute: Ben');

  // Nicht dabei: Die Probe an alle übergeht Brom.
  await field.selectOption({ label: 'Heute nicht dabei' });
  await shot(gm, 'sl');
  await field.selectOption({ label: 'Alex vertritt' });

  await alex.getByRole('tab', { name: 'Charaktere' }).click();
  const card = alex.getByTestId('character').filter({ hasText: 'Brom' });
  await expect(card).toContainText('Ben · Vertretung');
  await card.click();
  await expect(alex.getByTestId('stand-in-note')).toContainText('Du vertrittst heute Ben.');
  await expect(alex.getByLabel('Name', { exact: true })).toBeEnabled();
  await shot(alex, 'bogen');

  const back = await benCtx.newPage();
  await back.goto(`/a/${adv.id}`);
  const bar = back.getByTestId('stand-in-bar');
  await expect(bar).toContainText('Alex spielt heute für dich mit.');
  await shot(back, 'leiste');
  await bar.getByRole('button', { name: 'Ich bin wieder da' }).click();
  await expect(bar).toHaveCount(0);
  await expect(field).toHaveValue('');
  await expect(alex.getByTestId('stand-in-note')).toHaveCount(0);
  await expect(alex.getByLabel('Name', { exact: true })).toBeDisabled();

  ws.close();
  await Promise.all([gmCtx, alexCtx, benCtx].map((c) => c.close()));
});
