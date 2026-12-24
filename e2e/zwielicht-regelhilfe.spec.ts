import { expect, test, type Page } from './test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Regelhilfe: SL-Schirm über „Mehr“,
 * Suche (Strg+K), Zustand am Bogen antippen, auch am Handy (390 px) ohne seitliches Rollen.
 */
const noSideScroll = (page: Page) =>
  page.evaluate(() => {
    const body = document.querySelector('.modal-body')!;
    return body.scrollWidth <= body.clientWidth && document.body.scrollWidth <= innerWidth;
  });

test('Regelhilfe: SL-Schirm, Suche, Zustand am Bogen und am Handy', async ({
  browser,
  baseURL,
}) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const res = await gmCtx.request.post('/api/adventures', {
    data: { name: 'Regeln', samples: false },
  });
  const adv = (await res.json()).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });

  const { ws, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const made = await act(
    { type: 'character.create', name: 'Brunhild', templateId: 'dnd5e', ownerPlayerId: null },
    (m) => m.type === 'upsert' && m.kind === 'character',
  );
  const sheet = made.item as { id: string };
  await act(
    { type: 'character.update', id: sheet.id, conditions: ['blinded'] },
    (m) => m.type === 'upsert' && m.kind === 'character',
  );

  // SL: Schirm mit eigenen Übersichten, eingrenzen, anderes System bleibt gemerkt.
  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  const openScreen = async () => {
    await gm.getByRole('button', { name: 'Mehr' }).click();
    await gm.getByRole('button', { name: 'SL-Schirm' }).click();
  };
  await openScreen();
  const screen = gm.getByRole('dialog', { name: 'SL-Schirm' });
  const cards = screen.getByTestId('rule-card');
  await expect(cards.filter({ hasText: 'Reisetempo' })).toBeVisible();
  await screen.getByRole('searchbox', { name: 'Regeln durchsuchen' }).fill('deckung schießscharte');
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText('+5 RK');
  await screen.getByRole('combobox', { name: 'Spielsystem' }).selectOption('coc7');
  await screen.getByRole('searchbox').fill('');
  await screen.getByRole('button', { name: 'Proben' }).click();
  await expect(cards.filter({ hasText: 'Forcierter Wurf' })).toBeVisible();
  await gm.keyboard.press('Escape');
  await expect(screen).toHaveCount(0);
  await expect(gm.getByRole('button', { name: 'Mehr' })).toBeFocused();
  await openScreen();
  await expect(screen.getByRole('combobox', { name: 'Spielsystem' })).toHaveValue('coc7');
  await screen.getByRole('combobox', { name: 'Spielsystem' }).selectOption('dnd5e');

  // Regelstand 2024: erst die Folgen, dann der Wechsel; die Texte passen sich an.
  const exhaustion = cards.filter({ has: gm.getByRole('heading', { name: 'Erschöpfung' }) });
  await expect(exhaustion).toContainText('TP-Maximum halbiert');
  const edition = screen.getByRole('combobox', { name: 'Regelstand' });
  await edition.selectOption('2024');
  const confirm = screen.getByTestId('edition-confirm');
  await expect(confirm).toContainText('Nachteil');
  await confirm.getByRole('button', { name: 'Abbrechen' }).click();
  await expect(edition).toHaveValue('2014');
  await edition.selectOption('2024');
  if (process.env['SHOT']) await gm.screenshot({ path: '/tmp/s-edition.png' });
  await confirm.getByRole('button', { name: 'Auf 2024 umstellen' }).click();
  await expect(confirm).toHaveCount(0);
  await expect(edition).toHaveValue('2024');
  await expect(exhaustion).toContainText('−2 auf alle W20-Prüfungen');
  await expect(screen.getByText('SRD 5.2.1 ist lizenziert')).toBeVisible();
  await gm.keyboard.press('Escape');

  // Aktiver Zustand am Bogen erklärt sich über dem Bogen.
  await gm.keyboard.press('Control+k');
  await gm.getByRole('combobox', { name: 'Suche' }).fill('brunhild');
  await gm.keyboard.press('Enter');
  await gm
    .getByRole('group', { name: 'Was bewirkt das?' })
    .getByRole('button', { name: 'blind' })
    .click();
  const blind = gm.getByRole('dialog', { name: 'Regelhilfe' }).getByTestId('rule-card');
  await expect(blind).toHaveCount(1);
  await expect(blind).toContainText('Eigene Angriffe mit Nachteil');

  // Spieler am Handy: Treffer der Suche, danach alle Regeln ohne die Übersichten der SL.
  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  await player.getByRole('button', { name: 'Suche' }).click();
  await player.getByRole('combobox', { name: 'Suche' }).fill('gelähmt');
  await player
    .getByTestId('search-hit')
    .filter({ hasText: 'Regelhilfe' })
    .filter({ hasText: 'Gelähmt' })
    .first()
    .click();
  const help = player.getByRole('dialog', { name: 'Regelhilfe' });
  await expect(help.getByTestId('rule-card')).toHaveCount(1);
  await help.getByRole('button', { name: 'Alle Regeln zeigen' }).click();
  await expect(help.getByTestId('rule-card').filter({ hasText: 'Deckung' }).first()).toBeVisible();
  await expect(help.getByText('Reisetempo')).toHaveCount(0);
  expect(await noSideScroll(player)).toBe(true);
  if (process.env['SHOT']) {
    await player.screenshot({ path: '/tmp/s-phone.png' });
    await gm.screenshot({ path: '/tmp/s-sheet.png' });
    await gm.keyboard.press('Escape');
    await gm.keyboard.press('Escape');
    await openScreen();
    await gm.screenshot({ path: '/tmp/s-gm.png' });
  }

  ws.close();
  await gmCtx.close();
  await pCtx.close();
});
