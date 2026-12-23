import { expect, test } from './test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Verweise in Texten (#145): SL fügt
 * per Vorschlag ein und springt, Würfel aus Notizen sind verdeckt; Spieler sehen Verweise nur auf
 * Freigegebenes und würfeln aus dem Handout.
 */

test('Verweise und Würfelknöpfe in Texten', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext({ viewport: { width: 1400, height: 850 } });
  expect(await loginGm(gmCtx)).toBe(true);
  const adv = (
    await (
      await gmCtx.request.post('/api/adventures', { data: { name: 'Verweise', samples: false } })
    ).json()
  ).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext({ viewport: { width: 1200, height: 800 } });
  await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });

  const { ws, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  await act({ type: 'scene.create', name: 'Krypta der Asche' }, (m) => m.type === 'upsert');
  const handout = async (title: string, body: string, visibility: string) => {
    const made = (await act(
      { type: 'handout.create', title, body, assetId: null, folder: '' },
      (m) => m.type === 'upsert' && m.kind === 'handout',
    )) as unknown as { item: { id: string } };
    await act(
      { type: 'handout.update', id: made.item.id, visibility },
      (m) => m.type === 'upsert' && m.kind === 'handout',
    );
    return made.item.id;
  };
  const planId = await handout('Geheimer Plan', 'Der Baron war es.', 'none');
  await handout(
    'Aushang',
    'Lies den [[Geheimer Plan|Anhang]], meide die [[Krypta der Asche|Gruft]].\n\n> Der Trank heilt [[2W4+2|Heilung]]. Er wirkt wie [[Feuerball]].',
    'all',
  );

  // SL: Notiz mit Vorschlag, Sprung zur Szene, verdeckter Wurf.
  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await gm.getByRole('tab', { name: 'Notizen' }).click();
  await gm.getByRole('button', { name: '+ Neue Notiz' }).click();
  const note = gm.locator('.card.note');
  const area = note.getByRole('textbox', { name: 'Text' });
  await area.pressSequentially('[[1W6+1|Falle]] in [[kryp');
  await note.getByTestId('ref-suggest').filter({ hasText: 'Krypta der Asche' }).click();
  await expect(area).toHaveValue('[[1W6+1|Falle]] in [[Krypta der Asche]]');
  await expect(area).toBeFocused();
  await area.pressSequentially(' und [[Nirgendwo]]');
  await note.getByRole('button', { name: 'Vorschau' }).click();
  await expect(note.locator('.ref-missing')).toHaveText('Nirgendwo');
  await gm.screenshot({ path: test.info().outputPath('notiz.png') });
  await note.getByTestId('text-roll').click();
  await note.getByTestId('text-ref').click();
  await expect(gm.getByRole('tab', { name: 'Szene' })).toHaveAttribute('aria-selected', 'true');
  await gm.getByRole('tab', { name: 'Protokoll' }).click();
  await expect(gm.locator('.log')).toContainText('Falle');

  // Spieler: verborgene Ziele sind bloßer Text, ihr Name kommt nicht an.
  const player = await pCtx.newPage();
  const frames: string[] = [];
  player.on('websocket', (s) => s.on('framereceived', (f) => frames.push(String(f.payload))));
  await player.goto(`/a/${adv.id}`);
  await expect(player.locator('.log')).not.toContainText('Falle');
  await player.getByRole('tab', { name: /Handouts/ }).click();
  await player.getByTestId('handout').filter({ hasText: 'Aushang' }).click();
  const view = player.getByRole('dialog');
  await expect(view).toContainText('Lies den Anhang, meide die Gruft.');
  await expect(view.getByTestId('text-ref')).toHaveText(['Feuerball']);
  expect(frames.join('\n')).toContain('Anhang');
  expect(frames.join('\n')).not.toContain('Geheimer Plan');

  // Freigeben: Der Verweis erscheint im offenen Handout und springt.
  await act(
    { type: 'handout.update', id: planId, visibility: 'all' },
    (m) => m.type === 'upsert' && m.kind === 'handout',
  );
  ws.close();
  await expect(view.getByTestId('text-ref')).toHaveText(['Anhang', 'Feuerball']);
  await player.screenshot({ path: test.info().outputPath('handout.png') });
  await view.getByTestId('text-roll').click();
  await view.getByRole('button', { name: 'Anhang' }).click();
  await expect(view).toContainText('Der Baron war es.');
  await view.getByRole('button', { name: 'Schließen' }).click();
  await player.getByRole('tab', { name: 'Protokoll' }).click();
  await expect(player.locator('.log')).toContainText('Heilung');

  // Chat: Vorschlag nur aus dem, was alle sehen; Regelhilfe öffnet sich beim Spieler.
  await player.getByRole('button', { name: 'Verstanden' }).click();
  await gm.bringToFront();
  const chat = gm.locator('#chat-input');
  await chat.pressSequentially('[[kryp');
  await expect(gm.getByTestId('ref-suggest')).toHaveCount(0);
  await chat.fill('');
  await chat.pressSequentially('Holt den [[geheimer');
  await gm.getByTestId('ref-suggest').scrollIntoViewIfNeeded();
  await gm.screenshot({ path: test.info().outputPath('chat-sl.png') });
  await gm.getByTestId('ref-suggest').click();
  await expect(chat).toHaveValue('Holt den [[Geheimer Plan]]');
  await expect(chat).toBeFocused();
  await chat.pressSequentially(
    ' aus der [[Krypta der Asche|Gruft]], [[Vorteil und Nachteil]] [[1W4]]',
  );
  await chat.press('Enter');
  const said = player.getByTestId('log-entry').last();
  await expect(said).toContainText('Holt den Geheimer Plan aus der Gruft');
  await expect(said.getByTestId('text-ref')).toHaveText(['Geheimer Plan', 'Vorteil und Nachteil']);
  await expect(said.getByTestId('text-roll')).toBeVisible();
  expect(frames.join('\n')).not.toContain('[[Krypta der Asche');
  await player.screenshot({ path: test.info().outputPath('chat-spieler.png') });
  await said.getByRole('button', { name: 'Vorteil und Nachteil' }).click();
  await expect(player.getByRole('dialog')).toContainText('Vorteil und Nachteil');
  await player.keyboard.press('Escape');

  // Aufgabe: über die Suche ins Tagebuch.
  await gm.getByRole('tab', { name: 'Tagebuch' }).click();
  await gm.getByRole('button', { name: '+ Neue Aufgabe' }).click();
  const quest = gm.getByTestId('quest').getByRole('textbox').first();
  await quest.fill('Rettet Mia');
  await quest.press('Tab');
  await gm.getByRole('tab', { name: 'Protokoll' }).click();
  await gm.keyboard.press('Control+k');
  await gm.getByRole('combobox', { name: /Suche/ }).fill('rettet');
  await gm.keyboard.press('Enter');
  await expect(gm.locator('.revealed')).toHaveAttribute('data-testid', 'quest');
  await gm.screenshot({ path: test.info().outputPath('aufgabe.png') });

  await Promise.all([gmCtx, pCtx].map((c) => c.close()));
});
