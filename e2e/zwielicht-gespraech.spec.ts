import { expect, test, type Page } from './test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. NSC im Gespräch (#210): Schnellwechsel,
 * Sprechblase, großes Porträt, Abschalten je Gerät und NSC aus der Tabelle samt Figur.
 */

type Bubbles = { speech: { bubbles: Record<string, { text: string }> } };
const bubbles = (page: Page) =>
  page.evaluate(() => {
    const dbg = (window as unknown as { __vttDebug: { raw(): unknown } }).__vttDebug;
    return Object.values((dbg.raw() as Bubbles).speech.bubbles).map((b) => b.text);
  });

test('NSC im Gespräch', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext({ viewport: { width: 1400, height: 850 } });
  expect(await loginGm(gmCtx)).toBe(true);
  const adv = (
    await (
      await gmCtx.request.post('/api/adventures', { data: { name: 'Gespräch', samples: false } })
    ).json()
  ).adventure as { id: string; inviteToken: string };
  const { ws, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const isUpsert = (kind: string) => (m: { type: string; kind?: unknown }) =>
    m.type === 'upsert' && m.kind === kind;
  const scene = await act({ type: 'scene.create', name: 'Markt' }, isUpsert('scene'));
  const sceneId = (scene.item as { id: string }).id;
  const figure = (name: string, x: number, hidden: boolean) =>
    act(
      {
        type: 'token.create',
        sceneId,
        name,
        assetId: null,
        color: '#7a5230',
        x,
        y: 500,
        size: 1,
        hidden,
        ownerPlayerId: null,
      },
      isUpsert('token'),
    );
  await figure('Schmied Holger', 500, false);
  await figure('Spitzel', 900, true);

  const kimCtx = await browser.newContext({ viewport: { width: 1200, height: 800 } });
  await kimCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Kim' } });
  const kim = await kimCtx.newPage();
  const gm = await gmCtx.newPage();
  for (const page of [kim, gm]) {
    await page.goto(`/a/${adv.id}?debug=1`);
    await page.waitForFunction(() => !!(window as unknown as { __vttMap?: unknown }).__vttMap);
    await page.getByRole('tab', { name: 'Protokoll' }).click();
    const tour = page.getByRole('button', { name: 'Verstanden' });
    if (await tour.isVisible()) await tour.click();
  }

  const chips = gm.getByRole('group', { name: 'NSC dieser Szene' });
  const smith = chips.getByRole('button', { name: 'Schmied Holger' });
  await smith.click();
  await expect(smith).toHaveAttribute('aria-pressed', 'true');
  const say = async (text: string) => {
    await gm.locator('#chat-input').fill(text);
    await gm.locator('#chat-input').press('Enter');
  };
  await say('Die Klinge ist erst morgen fertig.');
  await expect.poll(() => bubbles(kim)).toEqual(['Die Klinge ist erst morgen fertig.']);
  await kim.screenshot({ path: test.info().outputPath('sprechblase-spieler.png') });

  // Verborgene Figur: Zeile im Protokoll, aber keine Blase, die ihren Platz verriete.
  await chips.getByRole('button', { name: /Spitzel/ }).click();
  await say('Ich beobachte euch.');
  await expect(kim.locator('.log')).toContainText('Ich beobachte euch.');
  expect((await bubbles(kim)).join()).not.toContain('beobachte');

  // Groß mit Namen; jeder schließt es bei sich.
  await smith.click();
  await gm.getByRole('button', { name: 'Groß zeigen' }).click();
  await say('Bringt mir das Erz aus der alten Mine, dann reden wir über den Preis.');
  const talk = kim.getByTestId('talk');
  await expect(talk).toContainText('Schmied Holger');
  await expect(talk).toContainText('Erz aus der alten Mine');
  await kim.screenshot({ path: test.info().outputPath('gespraech-spieler.png') });
  await gm.screenshot({ path: test.info().outputPath('gespraech-sl.png') });
  await talk.getByRole('button', { name: 'Schließen' }).click();
  await expect(talk).toHaveCount(0);
  await expect(gm.getByTestId('talk')).toBeVisible();

  // Je Gerät abschaltbar.
  await kim.evaluate(() => localStorage.setItem('vtt.speech', 'off'));
  await kim.reload();
  await kim.waitForFunction(() => !!(window as unknown as { __vttMap?: unknown }).__vttMap);
  await say('Nun geht schon!');
  await expect(kim.locator('.log')).toContainText('Nun geht schon!');
  await expect(talk).toHaveCount(0);

  // Ausgewürfelter NSC mit Bogen und (noch verborgener) Figur steht gleich im Schnellwechsel.
  await gm.getByRole('tab', { name: 'Tabellen' }).click();
  await gm.getByRole('button', { name: 'NSC', exact: true }).click();
  await gm.getByLabel('Name des NSC').fill('Mara Holt');
  await gm.getByTestId('table-result').screenshot({
    path: test.info().outputPath('npc-tabelle.png'),
  });
  await gm.getByRole('button', { name: 'Bogen und Figur' }).click();
  await expect(gm.getByTestId('table-result')).toHaveCount(0);
  await gm.getByRole('tab', { name: 'Protokoll' }).click();
  await expect(chips.getByRole('button', { name: /Mara Holt/ })).toBeVisible();

  ws.close();
  for (const c of [kimCtx, gmCtx]) await c.close();
});
