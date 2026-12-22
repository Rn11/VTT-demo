import { expect, test } from './test';
import { gmSocket, type Msg } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Handy (390 px): Die Kampfleiste
 * der SL bleibt zwei Zeilen hoch, egal wie viele kämpfen, und zeigt immer, wer am Zug ist.
 */

const PHONE = { width: 390, height: 844 };
/** Zwei Zeilen samt Rand; vorher waren es mit acht Kämpfenden über 200 px. */
const MAX_BAR_HEIGHT = 100;
const FIGHTERS = 8;

test('Kampfleiste bleibt auf dem Handy flach', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext({ viewport: PHONE, hasTouch: true, isMobile: true });
  expect(await loginGm(gmCtx)).toBe(true);
  const adv = (
    await (
      await gmCtx.request.post('/api/adventures', { data: { name: 'Handykampf', samples: true } })
    ).json()
  ).adventure as { id: string };
  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const grid =
    snapshot.scenes.find((s) => s.id === snapshot.adventure.activeSceneId)?.gridSize ?? 70;
  const upsert = (kind: string, name: string) => (m: Msg) =>
    m.type === 'upsert' && m.kind === kind && (m.item as { name: string }).name === name;
  const isCombat = (m: Msg) => m.type === 'combat';

  // Arrange: acht Kämpfende, der erste mit D&D-Bogen und Figur (Aktionen, Bewegung, Knöpfe).
  const boss = (
    await act(
      { type: 'character.create', name: 'Hauptmann', templateId: 'dnd5e', ownerPlayerId: null },
      upsert('character', 'Hauptmann'),
    )
  ).item as { id: string };
  const token = (
    await act(
      { type: 'character.place', id: boss.id, x: grid * 4.5, y: grid * 4.5 },
      upsert('token', 'Hauptmann'),
    )
  ).item as { id: string };
  const entries = Array.from({ length: FIGHTERS }, (_, i) => ({
    name: i ? `Räuber ${'ABCDEFGH'[i]}` : 'Hauptmann',
    tokenId: i ? null : token.id,
    characterId: i ? null : boss.id,
    hidden: false,
    initiative: 20 - i,
  }));
  await act({ type: 'combat.add', entries }, isCombat);
  await act({ type: 'combat.start' }, isCombat);

  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  const bar = gm.locator('.initiative-bar');
  const current = bar.locator('li.current');
  await expect(current).toContainText('Hauptmann');
  await expect(bar.getByTestId('std-actions')).toBeVisible();
  // Auch der letzte Knopf (Wegstoßen) ist ohne Wischen erreichbar.
  await expect(bar.getByTestId('man-push')).toBeInViewport({ ratio: 1 });
  await gm.screenshot({ path: 'test-results/handyleiste.png' });
  expect((await bar.boundingBox())!.height).toBeLessThanOrEqual(MAX_BAR_HEIGHT);

  // Act: bis zum Letzten weiterschalten.
  const next = bar.getByRole('button', { name: /Nächster Zug/ });
  await expect(next).toBeInViewport({ ratio: 1 });
  for (const { name } of entries.slice(1)) {
    await next.click();
    await expect(current).toContainText(name);
  }

  // Assert: Er ist in die sichtbare Zeile gerückt, die Seite selbst steht still.
  await expect(current).toBeInViewport({ ratio: 1 });
  expect(await gm.evaluate(() => window.scrollX)).toBe(0);
  expect((await bar.boundingBox())!.height).toBeLessThanOrEqual(MAX_BAR_HEIGHT);
  await gm.screenshot({ path: 'test-results/handyleiste-letzter.png' });

  // Quer gehalten bzw. am Rechner: wieder die gewohnte Leiste.
  await gm.setViewportSize({ width: 1200, height: 800 });
  await expect(bar).not.toHaveClass(/compact/);
  await expect(current).toBeInViewport({ ratio: 1 });

  ws.close();
  await gmCtx.close();
});
