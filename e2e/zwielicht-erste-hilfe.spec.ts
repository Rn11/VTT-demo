import { expect, test, type Page } from './test';
import { gmSocket, type Msg } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Erste Hilfe (#189): Der Spieler am
 * Handy rettet eine sterbende Mitspielerin; danach Realitätsprüfung und Behandlung am Bogen.
 */

const shot = async (page: Page, name: string) => {
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-${name}.png` });
};
const isSheet = (m: Msg) => m.type === 'upsert' && m.kind === 'character';

test('Erste Hilfe am Sterbenden, Realitätsprüfung und Behandlung', async ({ browser, baseURL }) => {
  const deviceScaleFactor = process.env.SHOT ? 2 : 1;
  const gmCtx = await browser.newContext({ deviceScaleFactor });
  expect(await loginGm(gmCtx)).toBe(true);
  const created = await gmCtx.request.post('/api/adventures', {
    data: { name: 'Lazarett', samples: false },
  });
  const adv = (await created.json()).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor,
  });
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  expect(join.ok()).toBe(true);

  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const alex = snapshot.players.find((p) => p.name === 'Alex')!.id;
  const sheet = async (name: string, values: Record<string, number | boolean | string>) => {
    const { id } = (
      await act(
        { type: 'character.create', name, templateId: 'coc7', ownerPlayerId: alex },
        isSheet,
      )
    ).item as { id: string };
    await act({ type: 'character.update', id, values }, isSheet);
    return id;
  };
  // Wert 99 misslingt nur bei 100, Stabilität 100 nie; Ivy hat den Wahnsinn schon.
  await sheet('Doc', { hp: 10, hpMax: 10, firstAid: 99, otherSkills: 'Medizin 99 %' });
  const ivy = await sheet('Ivy', { hp: 0, hpMax: 11, majorWound: true, dying: true, san: 100 });
  await act({ type: 'madness.set', characterId: ivy, state: 'indefinite' }, isSheet);

  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  await player.getByRole('tab', { name: 'Gruppe' }).click();
  const card = player.getByTestId('party-member').filter({ hasText: 'Ivy' });
  const aid = card.getByTestId('party-aid');
  await aid.scrollIntoViewIfNeeded();
  await shot(player, 'gruppe');
  await aid.getByRole('button', { name: /Erste Hilfe/ }).click();
  await expect(aid.getByRole('button', { name: /Medizin/ })).toBeVisible();
  await player.getByRole('tab', { name: 'Protokoll' }).click();
  await expect(player.getByText('Doc hält Ivy am Leben')).toBeVisible();
  await shot(player, 'protokoll');

  await player.getByRole('tab', { name: 'Charaktere' }).click();
  await player.getByTestId('character').filter({ hasText: 'Ivy' }).click();
  const reality = player.getByTestId('madness-reality');
  await reality.scrollIntoViewIfNeeded();
  await shot(player, 'bogen');
  await reality.click();
  await expect(player.getByTestId('madness-lucid')).toBeVisible();

  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await gm.getByRole('tab', { name: 'Charaktere' }).click();
  await gm.getByTestId('character').filter({ hasText: 'Ivy' }).click();
  await gm.getByTestId('madness-care').scrollIntoViewIfNeeded();
  await shot(gm, 'behandlung');
  await gm.getByTestId('madness-care').click();
  await gm.keyboard.press('Escape');
  await gm.getByRole('tab', { name: 'Protokoll' }).click();
  await expect(gm.getByText('Ein Monat Behandlung: Private Pflege')).toBeVisible();

  ws.close();
  await gmCtx.close();
  await pCtx.close();
});
