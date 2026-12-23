import { expect, test, type Page } from './test';
import { gmSocket, type Msg } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Shadowdark (#169):
 * Spieler am Handy zaubert, verliert den Zauber und stabilisiert eine sterbende Gefährtin.
 */

const shot = async (page: Page, name: string) => {
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-${name}.png` });
};
const SPELL = {
  kind: 'ability',
  name: 'Funkenpfeil',
  level: 1,
  qty: 1,
  note: '',
  roll: '1d4',
  uses: null,
  usesMax: null,
};
const isSheet = (m: Msg) => m.type === 'upsert' && m.kind === 'character';
const isToken = (m: Msg) => m.type === 'upsert' && m.kind === 'token';

test('Zauberprobe, Sperre bis zur Rast, Sterbeuhr und Stabilisieren', async ({
  browser,
  baseURL,
}) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const created = await gmCtx.request.post('/api/adventures', {
    data: { name: 'Dunkler Schacht', samples: false },
  });
  const adv = (await created.json()).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  expect(join.ok()).toBe(true);
  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);

  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const alex = snapshot.players.find((p) => p.name === 'Alex')!.id;
  const scene = (await act({ type: 'scene.create', name: 'Schacht' }, (m) => m.type === 'upsert'))
    .item as { id: string; gridSize: number };
  await act({ type: 'fog.update', sceneId: scene.id, enabled: false }, (m) => m.type === 'upsert');
  const hero = async (name: string, x: number, owner: string | null, castBonus: number) => {
    const { id } = (
      await act(
        { type: 'character.create', name, templateId: 'shadowdark', ownerPlayerId: owner },
        isSheet,
      )
    ).item as { id: string };
    // IN 40 = +15: Stabilisieren gelingt immer; der Bonus lässt die Zauberprobe scheitern.
    const values = { cls: 'Magier', int: 40, con: 10, hp: 6, hpMax: 6, castBonus };
    await act({ type: 'character.update', id, values, items: [SPELL] }, isSheet);
    const token = (
      await act(
        {
          type: 'token.create',
          sceneId: scene.id,
          name,
          assetId: null,
          color: '#aa3333',
          x: (x + 0.5) * scene.gridSize,
          y: 4.5 * scene.gridSize,
          size: 1,
          hidden: false,
          ownerPlayerId: owner,
        },
        isToken,
      )
    ).item as { id: string };
    await act({ type: 'token.update', id: token.id, characterId: id }, isToken);
    return { id, token: token.id };
  };
  const ada = await hero('Ada', 3, alex, -40);
  const bea = await hero('Bea', 4, alex, 0);

  // Zauberprobe aus dem Bogen; nur eine natürliche 20 rettet Ada, dann eben noch einmal.
  await player.getByRole('tab', { name: 'Charaktere' }).click();
  await player.getByTestId('character').filter({ hasText: 'Ada' }).click();
  const cast = player.getByTestId('cast-Funkenpfeil');
  await expect(cast).toContainText('SG 11');
  await cast.scrollIntoViewIfNeeded();
  await shot(player, 'zauber');
  const lost = cast.getByTestId('spell-lost');
  await expect(async () => {
    if (!(await lost.isVisible())) await cast.getByTestId('spell-check').click({ timeout: 1000 });
    await expect(lost).toBeVisible({ timeout: 2000 });
  }).toPass();
  await shot(player, 'weg');
  await act({ type: 'character.rest', id: ada.id, kind: 'long' }, isSheet);
  await expect(lost).toHaveCount(0);
  await player.keyboard.press('Escape');
  await player.getByRole('tab', { name: 'Protokoll' }).click();
  await expect(player.getByTestId('check-log').first()).toContainText('Funkenpfeil');

  // Bea fällt; Ada (Sprecherin) steht daneben.
  await act({ type: 'token.hpDelta', ids: [bea.token], delta: -9 }, isToken);
  await player.getByLabel('Ich spiele als').selectOption(ada.id);
  const aid = player.getByTestId('stabilize');
  await expect(aid).toContainText('Bea stabilisieren');
  await player.getByLabel('Ich spiele als').selectOption(bea.id);
  await expect(player.getByTestId('death-clock')).toContainText('Uhr noch nicht gewürfelt');
  await player.getByRole('button', { name: 'Sterbeuhr würfeln' }).click();
  await expect(player.getByTestId('death-clock')).toContainText(/noch (1 Runde|\d Runden)/);
  await shot(player, 'sterbeuhr');
  await player.getByLabel('Ich spiele als').selectOption(ada.id);
  await aid.getByTestId('stabilize-roll').click();
  await expect(aid).toHaveCount(0);
  await shot(player, 'stabil');

  ws.close();
  await gmCtx.close();
  await pCtx.close();
});
