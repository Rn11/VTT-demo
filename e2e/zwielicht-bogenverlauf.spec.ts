import { expect, test } from './test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';

/* Läuft nach table.spec (Dateiname), das das Konto einrichtet. Verlauf des Bogens (#249). */

test('Verlauf des Bogens: nachlesen und einen falschen Aufstieg zurücknehmen', async ({
  browser,
  baseURL,
}) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const res = await gmCtx.request.post('/api/adventures', {
    data: { name: 'Verlauf', samples: false },
  });
  const adv = (await res.json()).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
  });
  await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  const { ws, act, snapshot } = await gmSocket(pCtx, baseURL!, adv.id);
  const isSheet = (m: { type: string; kind?: unknown }) =>
    m.type === 'upsert' && m.kind === 'character';
  const created = await act(
    {
      type: 'character.create',
      name: 'Ada',
      templateId: 'dnd5e',
      ownerPlayerId: snapshot.players.find((p) => p.name === 'Alex')!.id,
    },
    isSheet,
  );
  const id = (created.item as { id: string }).id;
  await act(
    {
      type: 'character.update',
      id,
      values: { class: 'Kämpfer 1', con: 14, hp: 12, hpMax: 12 },
    },
    isSheet,
  );
  ws.close();

  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  await player.getByRole('tab', { name: 'Charaktere' }).click();
  await player.getByTestId('character').filter({ hasText: 'Ada' }).click();
  const sheet = player.getByRole('dialog', { name: 'Ada', exact: true });
  const cls = sheet.getByLabel('Klasse & Stufe', { exact: true });
  await expect(cls).toHaveValue('Kämpfer 1');
  await sheet.getByRole('button', { name: 'Stufenaufstieg' }).click();
  await sheet.getByRole('radio', { name: /Durchschnitt/ }).check();
  await sheet.getByRole('button', { name: 'Aufsteigen' }).click();
  await expect(cls).toHaveValue('Kämpfer 2');

  await sheet.getByRole('button', { name: 'Verlauf', exact: true }).click();
  const dialog = player.getByRole('dialog', { name: 'Verlauf: Ada' });
  await expect(dialog).toContainText('Klasse & Stufe: Kämpfer 1 → Kämpfer 2');
  await player.screenshot({ path: test.info().outputPath('verlauf-handy.png') });
  await dialog.getByRole('button', { name: /^Zurücknehmen: Stufenaufstieg/ }).click();
  await expect(dialog).toContainText('Klasse & Stufe: Kämpfer 2 → Kämpfer 1');
  await dialog.getByRole('button', { name: 'Schließen' }).click();
  await expect(cls).toHaveValue('Kämpfer 1');
  await gmCtx.close();
  await pCtx.close();
});
