import { expect, test } from './test';
import { gmSocket } from './gm-socket';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Bühne: Die SL zeigt ein
 * verdecktes Handout groß, der Spieler klickt es weg, die SL schließt es für alle.
 * Dazu „Ansicht aller auf meinen Ausschnitt“.
 */

type View = {
  stage: { title: string } | null;
  handouts: Record<string, unknown>;
  ping: { focus: boolean; zoom: number | null } | null;
};
const view = (page: import('./test').Page) =>
  page.evaluate(() =>
    (window as unknown as { __vtt: { getState(): unknown } }).__vtt.getState(),
  ) as Promise<View>;

test('Bühne: SL zeigt Handout groß, Spieler schließt per Klick, SL für alle', async ({
  browser,
  baseURL,
}) => {
  const gmCtx = await browser.newContext();
  const api = gmCtx.request;
  const me = await (await api.get('/api/me')).json();
  const creds = { name: 'Leitung', password: 'geheim123' };
  expect((await api.post(me.needsSetup ? '/api/setup' : '/api/login', { data: creds })).ok()).toBe(
    true,
  );
  const adv = (
    await (await api.post('/api/adventures', { data: { name: 'Bühne', samples: false } })).json()
  ).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext();
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  expect(join.ok()).toBe(true);

  const { ws, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const s = await act(
    { type: 'scene.create', name: 'Halle' },
    (m) => m.type === 'upsert' && m.kind === 'scene',
  );
  const sceneId = (s.item as { id: string }).id;
  await act({ type: 'scene.activate', id: sceneId }, (m) => m.type === 'upsert');
  await act(
    { type: 'handout.create', title: 'Brief', body: 'Triff mich um Mitternacht.', assetId: null },
    (m) => m.type === 'upsert' && m.kind === 'handout',
  );
  ws.close();

  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await gm.waitForFunction(() => !!(window as unknown as { __vttMap?: unknown }).__vttMap);
  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  await player.waitForFunction(() => !!(window as unknown as { __vttMap?: unknown }).__vttMap);

  // SL: Handouts-Reiter, „Zeigen“, an alle.
  await gm.getByRole('tab', { name: 'Handouts' }).click();
  await gm.getByTestId('handout').getByRole('button', { name: 'Zeigen' }).click();
  await gm.getByTestId('stage-submit').click();

  const stage = player.getByTestId('stage');
  await expect(stage).toContainText('Triff mich um Mitternacht.');
  // Handout bleibt verdeckt (nur gezeigt, nicht freigegeben).
  expect(Object.keys((await view(player)).handouts)).toEqual([]);
  await stage.click();
  await expect(stage).toBeHidden();

  // SL sieht die Bühne selbst, klickt sie weg → Hinweis mit „Für alle schließen“.
  await gm.getByTestId('stage').click();
  const pill = gm.getByTestId('stage-pill');
  await expect(pill).toContainText('Brief');
  await pill.getByRole('button', { name: 'Für alle schließen' }).click();
  await expect(pill).toBeHidden();
  await expect.poll(async () => (await view(player)).stage).toBeNull();

  // Ansicht teilen: Spieler bekommt Fokus mit Zoom der SL.
  await gm.getByRole('button', { name: 'Ansicht aller auf meinen Ausschnitt' }).click();
  await expect
    .poll(async () => (await view(player)).ping)
    .toMatchObject({ focus: true, zoom: expect.any(Number) });
});
