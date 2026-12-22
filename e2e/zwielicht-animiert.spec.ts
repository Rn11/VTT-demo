import path from 'node:path';
import sharp from 'sharp';
import { expect, test, type Page } from './test';
import { gmSocket, type Msg } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Animierte Karte (WebM, wechselt
 * von Rot nach Blau) per Hochladen-Knopf und animierte Figur (WebP, Grün/Gelb): beide bewegen
 * sich bei Spielleitung und Spieler, unter Nebel sieht der Spieler nur das Standbild.
 */

const WEBM = path.resolve(import.meta.dirname, 'fixtures/rot-blau.webm');

type Win = {
  __vttMap?: { worldToPage(x: number, y: number): { x: number; y: number } };
  __vtt: { getState(): { assets: Record<string, { id: string }> } };
};
const ready = (page: Page) =>
  page.waitForFunction(() => Boolean((window as unknown as Win).__vttMap));

/** Farbe eines Kartenpunkts als „rot“, „blau“ … (stärkster Kanal, Gelb = Rot + Grün). */
async function colorAt(page: Page, x: number, y: number): Promise<string> {
  const p = await page.evaluate(
    ([wx, wy]) => (window as unknown as Win).__vttMap!.worldToPage(wx!, wy!),
    [x, y],
  );
  const png = await page.screenshot({ clip: { x: p.x, y: p.y, width: 2, height: 2 } });
  const { channels } = await sharp(png).stats();
  const [r, g, b] = channels.map((c) => c.mean > 110) as [boolean, boolean, boolean];
  return r && g ? 'gelb' : r ? 'rot' : g ? 'grün' : b ? 'blau' : 'dunkel';
}
/** Gezeichnetes WebGL-Bild bleibt lesbar: So kann die Seite ihre eigenen Pixel prüfen. */
function keepDrawing(): void {
  const original = HTMLCanvasElement.prototype.getContext as (
    this: HTMLCanvasElement,
    type: string,
    options?: object,
  ) => RenderingContext | null;
  HTMLCanvasElement.prototype.getContext = function (
    this: HTMLCanvasElement,
    type: string,
    options?: object,
  ) {
    const webgl = type.startsWith('webgl');
    return original.call(this, type, webgl ? { ...options, preserveDrawingBuffer: true } : options);
  } as typeof HTMLCanvasElement.prototype.getContext;
}

/**
 * Wartet, bis der Punkt nacheinander beide Farben gezeigt hat. Liest die Kartenfläche in der Seite:
 * Bildschirmfotos dauern auf der CI so lang, dass jedes in dieselbe Phase der Schleife fallen kann.
 */
async function expectMoving(page: Page, x: number, y: number, colors: string[]) {
  const seen = () =>
    page.evaluate(
      async ([wx, wy]) => {
        const map = document.querySelector<HTMLCanvasElement>('[data-testid="map"] canvas')!;
        const probe = document.createElement('canvas');
        probe.width = probe.height = 1;
        const ctx = probe.getContext('2d', { willReadFrequently: true })!;
        const found = new Set<string>();
        for (let i = 0; i < 30; i++) {
          const p = (window as unknown as Win).__vttMap!.worldToPage(wx!, wy!);
          const box = map.getBoundingClientRect();
          const k = map.width / box.width;
          ctx.drawImage(map, (p.x - box.x) * k, (p.y - box.y) * k, 1, 1, 0, 0, 1, 1);
          const [r, g, b] = [...ctx.getImageData(0, 0, 1, 1).data].map((c) => c > 110);
          found.add(r && g ? 'gelb' : r ? 'rot' : g ? 'grün' : b ? 'blau' : 'dunkel');
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
        return [...found];
      },
      [x, y],
    );
  await expect.poll(seen, { timeout: 30_000 }).toEqual(expect.arrayContaining(colors));
}

/** Zwei Vollflächen als animiertes WebP. */
function animatedWebp(): Promise<Buffer> {
  const size = 64;
  const n = size * size;
  const px = Buffer.alloc(n * 2 * 3);
  for (let i = 0; i < n * 2; i++) {
    px[i * 3] = i < n ? 0 : 255;
    px[i * 3 + 1] = 255;
  }
  return sharp(px, { raw: { width: size, height: size * 2, channels: 3, pageHeight: size } })
    .webp({ lossless: true, delay: [700, 700], loop: 0 })
    .toBuffer();
}

test('Animierte Karte und Figur laufen, unter Nebel bleibt dem Spieler das Standbild', async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const adv = (
    await (
      await gmCtx.request.post('/api/adventures', { data: { name: 'Bewegt', samples: false } })
    ).json()
  ).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext();
  await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });

  // „Automatisch“ stuft auf langsamen CI-Rechnern auf „Niedrig“ herab, dann gilt das Standbild.
  for (const ctx of [gmCtx, pCtx]) {
    await ctx.addInitScript(() => localStorage.setItem('vtt.quality', 'high'));
    await ctx.addInitScript(keepDrawing);
  }

  const { ws, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const isUpsert = (kind: string) => (m: Msg) => m.type === 'upsert' && m.kind === kind;
  const scene = await act({ type: 'scene.create', name: 'See' }, isUpsert('scene'));
  const sceneId = (scene.item as { id: string }).id;
  await act({ type: 'scene.activate', id: sceneId }, (m) => m.type === 'upsert');

  // Video über die Oberfläche hochladen: der Browser liefert das Standbild mit.
  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await ready(gm);
  await gm.getByRole('tab', { name: 'Szene' }).click();
  await gm.locator('input[type=file][accept*="video/webm"]').last().setInputFiles(WEBM);
  await expect(gm.locator('.animated-badge')).toHaveText('animiert');
  const mapId = await gm.evaluate(
    () => Object.keys((window as unknown as Win).__vtt.getState().assets)[0]!,
  );
  expect(mapId).toMatch(/~webm$/);
  await act({ type: 'scene.update', id: sceneId, mapAssetId: mapId }, isUpsert('scene'));

  const up = await gmCtx.request.post(`/api/adventures/${adv.id}/assets`, {
    multipart: {
      file: { name: 'feuer.webp', mimeType: 'image/webp', buffer: await animatedWebp() },
    },
  });
  const tokenAsset = ((await up.json()) as { asset: { id: string } }).asset.id;
  await act(
    {
      type: 'token.create',
      sceneId,
      name: 'Feuer',
      assetId: tokenAsset,
      color: '#ff8800',
      x: 240,
      y: 120,
      size: 1,
      hidden: false,
      ownerPlayerId: null,
    },
    isUpsert('token'),
  );

  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  await ready(player);
  for (const page of [gm, player]) {
    await expectMoving(page, 40, 200, ['rot', 'blau']);
    await expectMoving(page, 240, 120, ['grün', 'gelb']);
  }

  // Nebel an, linke Hälfte aufgedeckt: Spieler sieht das Standbild (Rot), rechts Schwarz.
  await act({ type: 'fog.update', sceneId, enabled: true }, isUpsert('scene'));
  await act(
    {
      type: 'fog.update',
      sceneId,
      add: { op: 'reveal', points: [0, 0, 160, 0, 160, 240, 0, 240] },
    },
    isUpsert('scene'),
  );
  await expect.poll(() => colorAt(player, 300, 200), { timeout: 15_000 }).toBe('dunkel');
  await expect.poll(() => colorAt(player, 40, 200), { timeout: 15_000 }).toBe('rot');
  for (let i = 0; i < 12; i++) {
    expect(await colorAt(player, 40, 200)).toBe('rot');
    await player.waitForTimeout(200);
  }
  expect((await pCtx.request.get(`/api/assets/${mapId}?anim=1`)).status()).toBe(404);

  ws.close();
});
