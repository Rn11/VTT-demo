import { expect, test, type Page } from './test';
import { gmSocket, type Msg } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Kampf in Call of Cthulhu (#167):
 * Spieler am Handy greift aus dem Bogen an, die SL lässt ausweichen; dann schlägt der Spieler zurück.
 */

type Store = {
  __vtt: {
    getState(): { me: { playerId: string }; tokens: Record<string, unknown> };
    setState(s: object): void;
  };
};
const shot = async (page: Page, name: string) => {
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-${name}.png` });
};
const KNIFE = {
  kind: 'item',
  name: 'Messer',
  qty: 1,
  note: 'Nahkampf',
  roll: '1d4',
  uses: null,
  usesMax: null,
};
const GUN = {
  ...KNIFE,
  name: 'Revolver',
  note: 'Faustfeuerwaffe · 15 m',
  roll: '1d10',
  uses: 6,
  usesMax: 6,
};
const isSheet = (m: Msg) => m.type === 'upsert' && m.kind === 'character';
const isToken = (m: Msg) => m.type === 'upsert' && m.kind === 'token';

test('Angriff, Ausweichen und Zurückschlagen', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const created = await gmCtx.request.post('/api/adventures', {
    data: { name: 'Messerkampf', samples: false },
  });
  const adv = (await created.json()).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  expect(join.ok()).toBe(true);
  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);

  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const alex = snapshot.players.find((p) => p.name === 'Alex')!.id;
  const scene = (await act({ type: 'scene.create', name: 'Gasse' }, (m) => m.type === 'upsert'))
    .item as { id: string; gridSize: number };
  await act({ type: 'fog.update', sceneId: scene.id, enabled: false }, (m) => m.type === 'upsert');
  const fighter = async (name: string, x: number, owner: string | null, brawl: number) => {
    const { id } = (
      await act(
        { type: 'character.create', name, templateId: 'coc7', ownerPlayerId: owner },
        isSheet,
      )
    ).item as { id: string };
    const values = { brawl, dodge: 0, hp: 11, hpMax: 11, con: 50, siz: 60, dex: 60, armor: 1 };
    await act({ type: 'character.update', id, values, items: [KNIFE, GUN] }, isSheet);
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
  const ivy = await fighter('Ivy', 3, alex, 99);
  const thug = await fighter('Schläger', 4, null, 0);

  // Ziel wählen, dann aus dem Bogen angreifen.
  await player.waitForFunction(
    (id) => id in (window as unknown as Store).__vtt.getState().tokens,
    thug.token,
  );
  await player.evaluate(
    (id) =>
      (window as unknown as Store).__vtt.setState({ selectedTokenId: id, selectedTokenIds: [id] }),
    thug.token,
  );
  await player.getByRole('tab', { name: 'Charaktere' }).click();
  await player.getByTestId('character').click();
  const weapon = player.getByTestId('weapon-Messer');
  await expect(weapon.getByTestId('weapon-stats')).toContainText('99 %');
  await weapon.scrollIntoViewIfNeeded();
  await shot(player, 'bogen');
  await weapon.getByRole('button', { name: /Angriff/ }).click();
  // Am Handy steht der angesagte Angriff kurz als Hinweis da, auch über dem offenen Bogen.
  const note = player.getByTestId('roll-note').getByRole('button');
  await expect(note).toContainText('Wartet auf die Verteidigung');
  await expect(note).toContainText('Schläger');
  await player.keyboard.press('Escape');
  await player.getByRole('tab', { name: 'Protokoll' }).click();
  await expect(player.getByTestId('duel-open')).toContainText('Wartet auf die Verteidigung');
  await expect(player.getByTestId('duel-dodge')).toHaveCount(0);

  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await gm.getByTestId('duel-dodge').scrollIntoViewIfNeeded();
  await shot(gm, 'wahl');
  await gm.getByTestId('duel-dodge').click();
  await expect(gm.getByTestId('duel-defense')).toContainText('Ausweichen');
  await expect(gm.getByTestId('duel-dodge')).toHaveCount(0);
  await expect(player.getByTestId('duel-defense')).not.toContainText('gegen');
  await shot(gm, 'ergebnis');

  // Der Schläger verfehlt mit Wert 0 fast immer; Ivy schlägt zurück.
  await act(
    { type: 'percent.attack', as: thug.id, label: 'Messer', targetId: ivy.token },
    (m) => m.type === 'message',
  );
  await expect(player.getByTestId('alerts')).toContainText('verteidigen!');
  await expect(player.getByTestId('duel-fight')).toContainText('Zurückschlagen: Messer');
  await player.getByTestId('duel-fight').scrollIntoViewIfNeeded();
  await shot(player, 'zurueck');
  await player.getByTestId('duel-fight').click();
  await expect(player.getByTestId('duel-defense').last()).toContainText('Zurückschlagen (Messer)');
  await expect(player.getByTestId('attack-outcome').last()).toBeVisible();
  await player.getByTestId('attack-log').last().scrollIntoViewIfNeeded();
  await shot(player, 'gegenschlag');

  // Kampf (#188): zwei Schüsse aus dem Magazin, das Ziel wirft sich in Deckung.
  const entry = (f: { id: string; token: string }, name: string, initiative: number) => ({
    name,
    tokenId: f.token,
    characterId: f.id,
    hidden: false,
    initiative,
  });
  await act(
    { type: 'combat.add', entries: [entry(ivy, 'Ivy', 60), entry(thug, 'Schläger', 50)] },
    (m) => m.type === 'combat',
  );
  await act({ type: 'combat.start' }, (m) => m.type === 'combat');
  await player.getByRole('tab', { name: 'Charaktere' }).click();
  await player.getByTestId('character').click();
  const gun = player.getByTestId('weapon-Revolver');
  await gun.getByTestId('fire-pick').selectOption('double');
  await gun.scrollIntoViewIfNeeded();
  await shot(player, 'feuerart');
  await gun.getByRole('button', { name: /Angriff/ }).click();
  await expect(gun.getByRole('button', { name: /Nachladen/ })).toContainText('4/6');
  await player.keyboard.press('Escape');
  await gm.getByTestId('duel-dive').scrollIntoViewIfNeeded();
  await shot(gm, 'deckung');
  await gm.getByTestId('duel-dive').click();
  await expect(note.getByTestId('roll-note-shot')).toHaveCount(2);
  await shot(player, 'schuesse');
  await expect(gm.getByTestId('duel-fire').last()).toContainText('Schuss 2 von 2');
  await expect(gm.getByTestId('duel-defense').last()).toContainText('In Deckung werfen');

  // Umwerfen und Zielen über die Kampfleiste der SL.
  await gm.evaluate(
    (id) =>
      (window as unknown as Store).__vtt.setState({ selectedTokenId: id, selectedTokenIds: [id] }),
    thug.token,
  );
  await gm.getByRole('tab', { name: 'Kampf' }).click();
  await gm.getByRole('button', { name: 'Zielen', exact: true }).first().click();
  await expect(gm.getByTestId('badge-aim').first()).toBeVisible();
  await shot(gm, 'kampfleiste');
  await gm.getByTestId('pm-prone').first().click();
  await gm.getByRole('tab', { name: 'Protokoll' }).click();
  await expect(gm.getByTestId('duel-open').last()).toContainText('Umwerfen');
  await gm.getByTestId('duel-none').click();
  await expect(gm.getByTestId('attack-outcome').last()).toContainText('Gelungen');
  await expect(gm.getByTestId('duel-maneuver').last()).toContainText('Liegt am Boden');
  await gm.getByTestId('attack-log').last().scrollIntoViewIfNeeded();
  await shot(gm, 'umwerfen');

  // Belohnung: Cthulhu kennt keine EP, dafür Stabilität.
  await gm.getByRole('tab', { name: 'Kampf' }).click();
  await gm.getByRole('button', { name: 'Belohnung verteilen' }).click();
  await gm.getByTestId('reward-sanity').fill('1W6');
  await shot(gm, 'belohnung');
  await gm.getByRole('button', { name: 'Verteilen', exact: true }).click();
  await gm.getByRole('tab', { name: 'Protokoll' }).click();
  await expect(gm.getByTestId('log-entry').last()).toContainText('Stabilität: +');

  ws.close();
  await gmCtx.close();
  await pCtx.close();
});
