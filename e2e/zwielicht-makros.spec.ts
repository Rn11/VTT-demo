import { expect, test, type Page } from './test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Makroleiste: Schnellwurf und Probe
 * auf die Leiste ziehen, Befehl im Dialog, Umschalt+Ziffer löst aus, Leiste bleibt je Person.
 */

const slot = (page: Page, n: number) => page.getByTestId('macro-slot').nth(n - 1);

/** Von der Mitte eines Elements auf einen Platz ziehen (Leiste klappt beim Ziehen auf). */
async function dragToSlot(page: Page, from: ReturnType<Page['locator']>, n: number) {
  await from.scrollIntoViewIfNeeded();
  const a = (await from.boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x - 30, a.y - 30, { steps: 4 });
  await expect(slot(page, n)).toBeVisible();
  const b = (await slot(page, n).boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 });
  await expect(slot(page, n)).toHaveClass(/over/);
  await page.mouse.up();
}

test('Makroleiste: ziehen, Tasten, Dialog, je Person gespeichert', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const adv = (
    await (
      await gmCtx.request.post('/api/adventures', { data: { name: 'Makros', samples: false } })
    ).json()
  ).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext();
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  expect(join.ok()).toBe(true);
  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const alexId = snapshot.players.find((p) => p.name === 'Alex')!.id;
  const isChar = (m: { type: string; kind?: string }) =>
    m.type === 'upsert' && m.kind === 'character';
  const made = await act(
    { type: 'character.create', name: 'Ada', templateId: 'dnd5e', ownerPlayerId: alexId },
    isChar,
  );
  await act(
    {
      type: 'character.update',
      id: (made.item as { id: string }).id,
      values: { perception: 4 },
      quickRolls: [{ label: 'Dolch', expression: 'd20+5' }],
    },
    isChar,
  );
  await act(
    { type: 'table.create', name: 'Wetter', rows: ['Regen'] },
    (m) => m.type === 'upsert' && m.kind === 'rollTable',
  );

  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  const log = player.getByTestId('log-entry');

  // Schnellwurf ziehen: legt nur ab, würfelt nicht.
  await dragToSlot(player, player.getByTestId('quick-roll'), 1);
  await expect(slot(player, 1)).toContainText('Dolch');
  await expect(log).toHaveCount(0);
  await player.keyboard.press('Shift+Digit1');
  await expect(log).toHaveCount(1);
  await expect(log.last()).toContainText('Dolch');
  await expect(log.last()).toContainText('Ada');

  // Befehl im Dialog auf Platz 7 (auf deutschen Tastaturen liegt dort „/“).
  await slot(player, 7).click();
  await player.getByLabel('Befehl', { exact: true }).fill('/r 2W6 Feuer');
  await player.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(slot(player, 7)).toContainText('Feuer');
  await player.keyboard.press('Shift+Digit7');
  await expect(log).toHaveCount(2);
  await expect(log.last()).toContainText('Feuer');

  // Text mit gewähltem Flüster-Empfänger bleibt auch als Makro geflüstert.
  await player.locator('.whisper-select').selectOption('gm');
  await player.locator('#chat-input').fill('Geheim');
  await dragToSlot(player, player.getByRole('button', { name: 'Senden', exact: true }), 5);
  // Erst wenn das Makro liegt: Klick auf den leeren Platz öffnet sonst den Dialog.
  await expect(slot(player, 5)).toContainText('Geheim');
  await expect(log).toHaveCount(2);
  await player.locator('.whisper-select').selectOption('');
  await player.locator('#chat-input').fill('');
  await slot(player, 5).click();
  await expect(log).toHaveCount(3);
  await expect(log.last()).toHaveClass(/msg-whisper/);

  // Probe aus der Auswahl, dann Plätze tauschen.
  await slot(player, 2).click();
  await player.getByLabel('Was', { exact: true }).selectOption({ label: 'Wahrnehmung' });
  await player.getByRole('button', { name: 'Speichern', exact: true }).click();
  // Erst wenn die Probe liegt: Ein noch leerer Platz lässt sich nicht ziehen.
  await expect(slot(player, 2)).toContainText('Wahrnehmung');
  await dragToSlot(player, slot(player, 2), 3);
  await expect(slot(player, 3)).toContainText('Wahrnehmung');
  await expect(slot(player, 2)).toHaveClass(/empty/);
  await slot(player, 3).click();
  await expect(log).toHaveCount(4);
  await expect(log.last()).toContainText('Wahrnehmung');

  // Vorteil aus der Leiste: dieselbe Wahl wie im Würfelfeld, gilt nur für einen Wurf.
  const bar = player.getByTestId('macro-bar');
  await bar.getByRole('button', { name: 'Vorteil', exact: true }).click();
  await expect(
    player.locator('.dice-box').getByRole('button', { name: 'Vorteil', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await player.keyboard.press('Shift+Digit1');
  await expect(log).toHaveCount(5);
  await expect(log.last()).toContainText('2W20kh1+5');
  await expect(bar.getByRole('button', { name: 'Vorteil', exact: true })).toHaveAttribute(
    'aria-pressed',
    'false',
  );

  // Bleibt nach dem Neuladen; im Eingabefeld lösen die Tasten nichts aus.
  await player.reload();
  await expect(slot(player, 1)).toContainText('Dolch');
  await player.locator('#chat-input').focus();
  await player.keyboard.press('Shift+Digit1');
  await expect(player.locator('#chat-input')).not.toHaveValue('');
  await expect(log).toHaveCount(5);

  // SL: eigene, leere Leiste; Tabelle ziehen und würfeln.
  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await gm.getByRole('tab', { name: 'Tabellen' }).click();
  await expect(gm.getByTestId('macro-slot')).toHaveCount(0);
  await dragToSlot(gm, gm.getByRole('button', { name: 'Verdeckt würfeln' }), 10);
  // Erst wenn der Server den Platz gespeichert hat, wirkt die Taste.
  await expect(slot(gm, 10)).toContainText('Wetter');
  await gm.getByRole('tab', { name: 'Protokoll' }).click();
  await gm.keyboard.press('Shift+Digit0');
  await expect(gm.getByTestId('table-result')).toContainText('Regen');

  ws.close();
  await gmCtx.close();
  await pCtx.close();
});
