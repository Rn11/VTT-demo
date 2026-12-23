import { expect, test } from './test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Sprachen (#165): Spielerin spricht
 * Elfisch per Auswahl, die SL per Befehl; wer es nicht kann, sieht nur „spricht Elfisch“.
 */

test('Sprachen im Chat', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext({ viewport: { width: 1400, height: 850 } });
  expect(await loginGm(gmCtx)).toBe(true);
  const adv = (
    await (
      await gmCtx.request.post('/api/adventures', { data: { name: 'Sprachen', samples: false } })
    ).json()
  ).adventure as { id: string; inviteToken: string };
  const { ws, act } = await gmSocket(gmCtx, baseURL!, adv.id);

  const join = async (name: string, hero: string, languages: string) => {
    const ctx = await browser.newContext({ viewport: { width: 1200, height: 800 } });
    await ctx.request.post(`/api/join/${adv.inviteToken}`, { data: { name } });
    const page = await ctx.newPage();
    const frames: string[] = [];
    page.on('websocket', (s) => s.on('framereceived', (f) => frames.push(String(f.payload))));
    await page.goto(`/a/${adv.id}`);
    await page.getByRole('tab', { name: 'Protokoll' }).click();
    await act({ type: 'chat.send', text: `Hallo ${name}` }, (m) => m.type === 'message');
    await expect(page.locator('.log')).toContainText(`Hallo ${name}`);
    const me = /"playerId":"([^"]+)"/.exec(frames.find((f) => f.includes('"snapshot"'))!)![1]!;
    const isSheet = (m: { type: string; kind?: string }) =>
      m.type === 'upsert' && m.kind === 'character';
    const made = (await act(
      { type: 'character.create', name: hero, templateId: 'dnd5e', ownerPlayerId: me },
      isSheet,
    )) as unknown as { item: { id: string } };
    await act({ type: 'character.update', id: made.item.id, values: { languages } }, isSheet);
    return { ctx, page, frames };
  };
  const alex = await join('Alex', 'Elandra', 'Gemeinsprache, Elfisch');
  const kim = await join('Kim', 'Jorn', 'Gemeinsprache, Zwergisch');

  await alex.page.getByLabel('Sprache', { exact: true }).selectOption({ label: 'Elfisch' });
  const chat = alex.page.locator('#chat-input');
  await expect(chat).toHaveAttribute('placeholder', 'Auf Elfisch sprechen …');
  await chat.fill('Die Brücke ist bewacht');
  await chat.press('Enter');
  await expect(alex.page.locator('.log')).toContainText('Die Brücke ist bewacht');
  await expect(kim.page.locator('.msg-foreign')).toHaveText('spricht Elfisch');

  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await gm.getByRole('tab', { name: 'Protokoll' }).click();
  await expect(gm.getByTestId('language-note')).toHaveText(/Elfisch, verstanden von: Alex$/);
  await gm.locator('#chat-input').fill('/sprache Zwergisch Seid gegrüßt');
  await gm.locator('#chat-input').press('Enter');
  await expect(kim.page.locator('.log')).toContainText('Seid gegrüßt');
  await expect(alex.page.locator('.msg-foreign')).toHaveText('spricht Zwergisch');
  for (const page of [gm, kim.page]) await page.getByRole('button', { name: 'Verstanden' }).click();
  await gm.screenshot({ path: test.info().outputPath('sprachen-sl.png') });
  await kim.page.screenshot({ path: test.info().outputPath('sprachen-spieler.png') });

  // Der fremde Text hat den Browser nie erreicht.
  expect(kim.frames.join('')).not.toContain('Brücke');
  expect(alex.frames.join('')).not.toContain('gegrüßt');

  ws.close();
  for (const c of [alex.ctx, kim.ctx, gmCtx]) await c.close();
});
