import { expect, test, type Page } from './test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Fertige Tabellen: NSC auf einen
 * Klick, Ziehen ohne Zurücklegen, Beute aus einer Tabelle.
 */

type MapHelper = { worldToPage(x: number, y: number): { x: number; y: number } };
const toPage = (page: Page, x: number, y: number) =>
  page.evaluate(
    ([px, py]) => (window as unknown as { __vttMap: MapHelper }).__vttMap.worldToPage(px!, py!),
    [x, y],
  );

test('Fertige Tabellen: NSC, Gerüchte ohne Zurücklegen, Beute', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const adv = (
    await (
      await gmCtx.request.post('/api/adventures', { data: { name: 'Tabellen', samples: false } })
    ).json()
  ).adventure as { id: string };
  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  if (!snapshot.adventure.activeSceneId) {
    const s = await act({ type: 'scene.create', name: 'Gruft' }, (m) => m.type === 'upsert');
    const id = (s.item as { id: string }).id;
    await act({ type: 'scene.activate', id }, (m) => m.type === 'upsert');
  }
  ws.close();

  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await gm.waitForFunction(() => !!(window as unknown as { __vttMap?: unknown }).__vttMap);
  await gm.getByRole('tab', { name: 'Tabellen' }).click();

  // Ein Klick: Tabelle samt Bausteinen anlegen und würfeln.
  await gm.getByRole('button', { name: 'NSC', exact: true }).dblclick();
  const result = gm.getByTestId('table-result');
  await expect(result).toContainText('Auffällig:');
  await expect(result.locator('strong')).not.toContainText('[');
  await expect(result.getByRole('checkbox')).toBeChecked();
  const cards = gm.getByTestId('roll-table');
  // NSC und sieben Bausteine, trotz Doppelklick je einmal.
  await expect(cards).toHaveCount(8);
  await gm.getByRole('button', { name: 'NSC', exact: true }).click();
  await expect(result).toBeVisible();
  await expect(cards).toHaveCount(8);

  // Gerüchte: Übernommenes ist abgehakt und lässt sich zurücklegen.
  await gm.getByRole('button', { name: 'Fertige Tabellen' }).click();
  const dialog = gm.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Beute: Truhe: Hinzufügen' }).click();
  await expect(dialog.getByRole('button', { name: 'Beute: Truhe: Hinzufügen' })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Gerüchte: Würfeln' }).click();
  await expect(dialog).toHaveCount(0);
  const rumours = cards.filter({ has: gm.getByTestId('table-result') });
  await expect(rumours.getByLabel('Name der Tabelle')).toHaveValue('Gerüchte');
  await expect(rumours.getByText('Abgehakt: 0 von 20')).toBeVisible();
  // Das Ergebnis der langen Liste ist ohne Rollen zu sehen.
  await expect(gm.getByTestId('table-result')).toBeInViewport({ ratio: 0.95 });
  await rumours.getByRole('button', { name: 'Übernehmen' }).click();
  const list = cards.filter({ hasText: 'Abgehakt: 1 von 20' });
  await list.getByText('Abgehakt: 1 von 20').click();
  await expect(list.locator('.table-checks input:checked')).toHaveCount(1);
  await list.getByRole('button', { name: 'Alle zurücklegen' }).click();
  await expect(gm.getByText('Abgehakt: 0 von 20')).toBeVisible();

  // Beutefenster: Die Truhe bringt immer Münzen.
  await gm.getByRole('button', { name: 'Beute ablegen', exact: true }).click();
  const at = await toPage(gm, 300, 300);
  await gm.mouse.click(at.x, at.y);
  const panel = gm.getByTestId('loot-panel');
  await panel.getByLabel('Aus Tabelle würfeln').selectOption({ label: 'Beute: Truhe' });
  await panel.getByRole('button', { name: 'Würfeln' }).click();
  await expect(panel.getByLabel('Münzen')).not.toHaveValue('0');
  await expect(gm.getByTestId('table-result')).toHaveCount(0);
  if (process.env.SHOT) await gm.screenshot({ path: process.env.SHOT });

  await gmCtx.close();
});
