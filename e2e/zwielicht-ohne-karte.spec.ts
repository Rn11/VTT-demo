import { devices } from '@playwright/test';
import { deflateSync, crc32 } from 'node:zlib';
import { expect, test, type Page } from './test';
import { gmSocket } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Szene ohne Karte: Die SL legt sie an,
 * verbirgt eine Gruppe, der Spieler am Handy schiebt seine Figur, die SL zieht einen Gegner.
 */

type Id = { id: string };

/** Bild für die Durchsicht, nur auf Wunsch (SHOT=Ordner). */
const shot = (page: Page, name: string) =>
  process.env.SHOT ? page.screenshot({ path: `${process.env.SHOT}/${name}.png` }) : null;

/** Kleines Bild mit Verlauf (Abendhimmel über dunklem Boden). */
function duskImage(): Buffer {
  const [w, h] = [64, 40];
  const rows = Array.from({ length: h }, (_, y) => {
    const k = y / h;
    const px = k < 0.65 ? [70 + 170 * k, 40 + 110 * k, 90 - 40 * k] : [38, 28, 22];
    return Buffer.from([0, ...Array.from({ length: w }, () => px).flat()]);
  });
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const [len, crc] = [Buffer.alloc(4), Buffer.alloc(4)];
    len.writeUInt32BE(data.length);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0);
  head.writeUInt32BE(h, 4);
  head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(Buffer.concat(rows))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

test('Szene ohne Karte: Gruppen, Abstände, Verborgenes', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext({ deviceScaleFactor: process.env.SHOT ? 2 : 1 });
  expect(await loginGm(gmCtx)).toBe(true);
  const { adventure: adv } = (await (
    await gmCtx.request.post('/api/adventures', { data: { name: 'Gasthof', samples: false } })
  ).json()) as { adventure: { id: string; inviteToken: string } };
  const pCtx = await browser.newContext({ ...devices['iPhone 13'], baseURL, locale: 'de-DE' });
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  expect(join.ok()).toBe(true);
  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);

  // Anlegen und eine Gruppe dazu: alles mit der Maus.
  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await gm.getByRole('tab', { name: 'Szene' }).click();
  await gm.getByLabel('Name der Szene').fill('Schankraum');
  await gm.getByRole('checkbox', { name: 'ohne Karte' }).check();
  await gm.getByRole('button', { name: '+ Neue Szene' }).click();
  const board = gm.getByTestId('zone-board');
  await expect(board.locator('[data-zone]')).toHaveCount(3);
  const settings = gm.getByTestId('zone-settings');
  await settings.getByLabel('Name der Gruppe').last().fill('Keller');
  await settings.getByLabel('Name der Gruppe').last().press('Enter');
  await expect(board.getByRole('region', { name: 'Keller' })).toBeVisible();

  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const scene = snapshot.scenes[0]! as unknown as Id & { zones: (Id & { at: number })[] };
  const upsert = (kind: string) => (m: { type: string; kind?: string }) =>
    m.type === 'upsert' && m.kind === kind;
  const put = async (name: string, zone: number, owner: string | null, more = {}) => {
    const { item } = await act(
      {
        type: 'token.create',
        sceneId: scene.id,
        ...{ name, assetId: null, color: owner ? '#3366aa' : '#8a5a2b' },
        ...{ x: scene.zones[zone]!.at * 50, y: 100, size: 1, hidden: false, ownerPlayerId: owner },
      },
      upsert('token'),
    );
    const { id } = item as Id;
    await act({ type: 'token.update', id, ...more }, upsert('token'));
    return id;
  };
  const alex = snapshot.players[0]!.id;
  const ada = await put('Ada', 0, alex, { hp: 24, hpMax: 30 });
  await put('Wirt', 0, null, { stance: 'friend' });
  const thug = await put('Schläger', 2, null, {
    ...{ stance: 'foe', hp: 11, hpMax: 11, conditions: ['prone'] },
  });
  await put('Schläger 2', 2, null, { stance: 'foe', hp: 5, hpMax: 11 });

  const up = await gmCtx.request.post(`/api/adventures/${adv.id}/assets`, {
    multipart: { file: { name: 'abend.png', mimeType: 'image/png', buffer: duskImage() } },
  });
  const { asset } = (await up.json()) as { asset: Id };
  await act({ type: 'scene.update', id: scene.id, mapAssetId: asset.id }, upsert('scene'));

  // Spieler am Handy: Abstände von der eigenen Figur aus.
  const mine = player.getByTestId('zone-board');
  const cellar = mine.getByRole('region', { name: 'Keller' });
  await expect(cellar.getByTestId('zone-distance')).toHaveText('fern · 18 m');
  await expect(cellar.locator('[data-token]')).toHaveCount(2);
  await shot(player, 'handy');

  // Verborgen: Weder die Gruppe noch ihre Figuren kommen beim Spieler an.
  await board.getByRole('button', { name: 'Gruppe vor Spielern verbergen: Keller' }).click();
  await expect(cellar).toHaveCount(0);
  const known = await player.evaluate(() =>
    JSON.stringify(
      (window as unknown as { __vtt: { getState(): object } }).__vtt.getState(),
      (key, value: unknown) => (typeof value === 'function' ? undefined : value),
    ),
  );
  expect(known).not.toContain('Keller');
  expect(known).not.toContain(thug);
  await shot(gm, 'sl-verborgen');
  await board.getByRole('button', { name: 'Gruppe den Spielern zeigen: Keller' }).click();
  await expect(cellar).toBeVisible();

  // Nur die eigene Figur: ein Tipp, und sie steht dort.
  await mine.getByRole('button', { name: 'Hierher: Mitte' }).tap();
  const middle = mine.getByRole('region', { name: 'Mitte' });
  await expect(middle.getByRole('button', { name: 'Ada' })).toBeVisible();
  await expect(middle.getByTestId('zone-distance')).toHaveText('hier');
  // Ein Ziel antippen ändert nicht, wen „Hierher“ schickt.
  await cellar.locator(`[data-token="${thug}"]`).tap();
  await expect(player.getByTestId('selected-token-chip')).toContainText('Schläger');
  await shot(player, 'handy-ziel');
  await expect(mine.getByRole('button', { name: 'Hierher: Keller' })).toBeVisible();

  // SL zieht mit der Maus; Rechtsklick öffnet dasselbe Menü wie auf der Karte.
  await board
    .locator(`[data-token="${thug}"]`)
    .dragTo(board.getByRole('region', { name: 'Mitte' }));
  await expect(middle.locator('[data-token]')).toHaveCount(2);
  await board.locator(`[data-token="${thug}"]`).click({ button: 'right' });
  await gm.getByRole('menuitem', { name: 'Verstecken' }).click();
  await expect(middle.locator('[data-token]')).toHaveCount(1);

  // Im Kampf: wer am Zug ist, leuchtet; Meter zählen nicht.
  const isCombat = (m: { type: string }) => m.type === 'combat';
  const entry = (name: string, tokenId: string, initiative: number) => ({
    ...{ name, tokenId, characterId: null, initiative, hidden: false },
  });
  await act(
    { type: 'combat.add', entries: [entry('Ada', ada, 18), entry('Schläger', thug, 9)] },
    isCombat,
  );
  await act({ type: 'combat.start' }, isCombat);
  await expect(mine.locator('.zone-card.on-turn')).toHaveAttribute('data-token', ada);
  await expect(player.getByTestId('move-budget')).toHaveCount(0);
  await shot(gm, 'sl');
  await shot(player, 'handy-kampf');

  ws.close();
  await Promise.all([gmCtx.close(), pCtx.close()]);
});
