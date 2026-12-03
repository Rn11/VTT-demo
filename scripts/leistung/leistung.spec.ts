import { mkdirSync, writeFileSync } from 'node:fs';
import { devices, expect, test, type Browser, type CDPSession, type Page } from '@playwright/test';

/*
 * Misst CPU-Last, Bildrate und Speicher des Spieltischs auf gedrosselter CPU.
 * Je Gerät und Szenario: 1 s einschwingen, dann MEASURE_MS messen.
 */

const MEASURE_MS = Number(process.env.LEISTUNG_MS ?? 5000);

interface Device {
  name: string;
  /** CPU-Bremse (4 ≈ Mittelklasse-Handy, 6 ≈ altes Handy/Tablet). */
  cpu: number;
  context: Parameters<Browser['newContext']>[0];
}

const DEVICES: Device[] = [
  { name: 'Desktop', cpu: 1, context: { viewport: { width: 1400, height: 900 } } },
  {
    name: 'Handy (CPU ×4)',
    cpu: 4,
    context: { ...devices['Pixel 7'], locale: 'de-DE' },
  },
  {
    name: 'Schwach (CPU ×6)',
    cpu: 6,
    context: { viewport: { width: 1024, height: 700 }, deviceScaleFactor: 2 },
  },
];

type Msg = Record<string, unknown>;
type Token = { id: string; name: string; x: number; y: number };
type Snap = {
  adventure: { id: string };
  viewSceneId: string;
  tokens: Record<string, Token>;
};

interface Scenario {
  name: string;
  /** Nachrichten an den Server vor der Messung. */
  setup: (s: Snap) => Msg[];
  /** Während der Messung: Aktion auf der Seite (z. B. Ziehen). */
  during?: (page: Page) => Promise<void>;
}

const SCENARIOS: Scenario[] = [
  { name: 'Leerlauf', setup: () => [] },
  { name: 'Regen', setup: (s) => [{ type: 'scene.update', id: s.viewSceneId, weather: 'rain' }] },
  { name: 'Schnee', setup: (s) => [{ type: 'scene.update', id: s.viewSceneId, weather: 'snow' }] },
  { name: 'Nebel', setup: (s) => [{ type: 'scene.update', id: s.viewSceneId, weather: 'mist' }] },
  {
    name: 'Dunkel + Fackeln',
    setup: (s) => [
      { type: 'scene.update', id: s.viewSceneId, weather: 'none', darkness: 0.9 },
      ...Object.values(s.tokens).map((t) => ({ type: 'token.update', id: t.id, light: 6 })),
    ],
  },
  {
    name: 'Auren (alle Figuren)',
    setup: (s) => [
      { type: 'scene.update', id: s.viewSceneId, darkness: 0 },
      ...Object.values(s.tokens).map((t, i) => ({
        type: 'token.update',
        id: t.id,
        light: 0,
        conditions: [['burning', 'blessed'], ['poisoned'], ['concentrating', 'frightened']][i % 3],
      })),
    ],
  },
  {
    name: 'Alles zusammen',
    setup: (s) => [
      { type: 'scene.update', id: s.viewSceneId, darkness: 0.9, weather: 'rain' },
      ...Object.values(s.tokens).map((t) => ({ type: 'token.update', id: t.id, light: 6 })),
    ],
  },
  {
    name: 'Karte ziehen (alles an)',
    setup: () => [],
    during: async (page) => {
      const { width, height } = page.viewportSize()!;
      const y = height / 2;
      const end = Date.now() + MEASURE_MS;
      while (Date.now() < end) {
        await page.mouse.move(width * 0.3, y);
        await page.mouse.down();
        for (let i = 0; i <= 10; i++) await page.mouse.move(width * (0.3 + i * 0.03), y);
        await page.mouse.up();
        for (let i = 0; i <= 10; i++) await page.mouse.move(width * (0.6 - i * 0.03), y + 1);
      }
    },
  },
  {
    name: '3D-Würfel 4W6',
    setup: (s) => [
      { type: 'scene.update', id: s.viewSceneId, darkness: 0, weather: 'none' },
      ...Object.values(s.tokens).map((t) => ({
        type: 'token.update',
        id: t.id,
        light: 0,
        conditions: [],
      })),
    ],
    during: async (page) => {
      await send(page, [{ type: 'dice.roll', expression: '4W6' }]);
      await page.waitForTimeout(MEASURE_MS);
    },
  },
];

/** Schickt Nachrichten über eine zweite Verbindung (gleiche Anmeldung) an den Server. */
async function send(page: Page, msgs: Msg[]): Promise<void> {
  if (!msgs.length) return;
  await page.evaluate(async (list) => {
    const s = (window as unknown as { __vtt: { getState(): Snap } }).__vtt.getState();
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${proto}://${location.host}/ws?adventure=${s.adventure.id}`);
    await new Promise((r) => ws.addEventListener('open', r, { once: true }));
    for (const m of list) ws.send(JSON.stringify(m));
    await new Promise((r) => setTimeout(r, 300));
    ws.close();
  }, msgs);
}

interface Result {
  device: string;
  scenario: string;
  /** Anteil der Zeit, in der der Hauptthread beschäftigt war (%). */
  cpu: number;
  /** Tatsächlich gezeichnete Kartenbilder pro Sekunde. */
  renders: number;
  /** Mittlere Zeichendauer eines Kartenbilds (ms). */
  renderMs: number;
  /** 95. Perzentil Abstand zwischen zwei Browser-Frames (ms) = Ruckeln. */
  frameP95: number;
  /** Benutzter JS-Speicher (MB). */
  heapMb: number;
  /** Pixeldichte der Karte am Ende (sinkt mit der Grafikstufe). */
  res: number;
}

async function metrics(cdp: CDPSession): Promise<Record<string, number>> {
  const { metrics: list } = await cdp.send('Performance.getMetrics');
  return Object.fromEntries(list.map((m) => [m.name, m.value]));
}

async function measure(page: Page, cdp: CDPSession, during?: Scenario['during']) {
  await page.evaluate(() => {
    const w = window as unknown as {
      __vttMap: { app: { render: () => void } };
      __perf: { renders: number; renderMs: number; gaps: number[]; on: boolean };
    };
    const app = w.__vttMap.app;
    const perf = { renders: 0, renderMs: 0, gaps: [] as number[], on: true };
    w.__perf = perf;
    const proto = Object.getPrototypeOf(app) as { render: () => void };
    app.render = function () {
      const t = performance.now();
      proto.render.call(this);
      perf.renders++;
      perf.renderMs += performance.now() - t;
    };
    let last = performance.now();
    const raf = (t: number) => {
      perf.gaps.push(t - last);
      last = t;
      if (perf.on) requestAnimationFrame(raf);
    };
    requestAnimationFrame(raf);
  });
  const profile = process.env.LEISTUNG_PROFIL;
  if (profile) {
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.start');
  }
  const m0 = await metrics(cdp);
  const t0 = Date.now();
  if (during) await during(page);
  else await page.waitForTimeout(MEASURE_MS);
  const m1 = await metrics(cdp);
  if (profile) {
    const { profile: prof } = await cdp.send('Profiler.stop');
    topFunctions(prof);
  }
  const wall = (Date.now() - t0) / 1000;
  const p = await page.evaluate(() => {
    const w = window as unknown as {
      __vttMap: { app: { render?: unknown } };
      __perf: { renders: number; renderMs: number; gaps: number[]; on: boolean };
    };
    w.__perf.on = false;
    const res = (w.__vttMap.app as unknown as { renderer: { resolution: number } }).renderer
      .resolution;
    delete w.__vttMap.app.render;
    const g = [...w.__perf.gaps].sort((a, b) => a - b);
    return {
      renders: w.__perf.renders,
      renderMs: w.__perf.renderMs,
      p95: g[Math.floor(g.length * 0.95)] ?? 0,
      res,
    };
  });
  return {
    cpu: Math.round(((m1.TaskDuration! - m0.TaskDuration!) / wall) * 100),
    renders: Math.round((p.renders / wall) * 10) / 10,
    renderMs: p.renders ? Math.round((p.renderMs / p.renders) * 10) / 10 : 0,
    frameP95: Math.round(p.p95),
    heapMb: Math.round((m1.JSHeapUsedSize! / 1048576) * 10) / 10,
    res: p.res,
  };
}

/** Gibt die Funktionen mit der meisten Eigenzeit aus (nur mit LEISTUNG_PROFIL). */
function topFunctions(prof: {
  nodes: { id: number; callFrame: { functionName: string; url: string; lineNumber: number } }[];
  samples?: number[];
  timeDeltas?: number[];
}): void {
  const self = new Map<number, number>();
  prof.samples?.forEach((id, i) => self.set(id, (self.get(id) ?? 0) + (prof.timeDeltas?.[i] ?? 0)));
  const byName = new Map<string, number>();
  for (const n of prof.nodes) {
    const f = n.callFrame;
    const key = `${f.functionName || '(anon)'} ${f.url.split('/').pop()}:${f.lineNumber}`;
    byName.set(key, (byName.get(key) ?? 0) + (self.get(n.id) ?? 0));
  }
  const top = [...byName].sort((a, b) => b[1] - a[1]).slice(0, 15);
  for (const [k, us] of top) console.log(`  ${(us / 1000).toFixed(0).padStart(6)} ms  ${k}`);
}

const snap = (page: Page) =>
  page.evaluate(() => {
    const s = (window as unknown as { __vtt: { getState(): Snap } }).__vtt.getState();
    return { adventure: s.adventure, viewSceneId: s.viewSceneId, tokens: s.tokens };
  });

test('Leistung messen', async ({ browser }) => {
  // Einrichtung (Desktop, ungebremst)
  const setupCtx = await browser.newContext();
  const gm = await setupCtx.newPage();
  await gm.goto('/');
  await gm.getByLabel('Name').fill('Leitung');
  await gm.getByLabel(/Passwort/).fill('geheim123');
  await gm.getByRole('button', { name: 'Konto anlegen' }).click();
  await gm.getByLabel('Name des Abenteuers').fill('Die Gruft');
  await gm.getByRole('button', { name: 'Anlegen', exact: true }).click();
  await gm.getByRole('button', { name: 'Öffnen' }).click();
  await expect(gm.getByTestId('map').locator('canvas')).toBeVisible();
  const tableUrl = gm.url();
  const cookies = await setupCtx.cookies();
  await setupCtx.close();

  const results: Result[] = [];
  const only = process.env.LEISTUNG_GERAET;
  for (const device of DEVICES.filter((d) => !only || d.name.startsWith(only))) {
    const ctx = await browser.newContext(device.context);
    await ctx.addCookies(cookies);
    // LEISTUNG_QUALITAET=high|medium|low erzwingt eine Grafikstufe (sonst automatisch).
    await ctx.addInitScript((q) => {
      localStorage.setItem('vtt.welcomed', 'gm,player');
      if (q) localStorage.setItem('vtt.quality', q);
    }, process.env.LEISTUNG_QUALITAET ?? '');
    const page = await ctx.newPage();
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Performance.enable');
    await page.goto(tableUrl);
    await expect(page.getByTestId('map').locator('canvas')).toBeVisible();
    await page.waitForFunction(() => 'app' in ((window as { __vttMap?: object }).__vttMap ?? {}));
    await page.waitForTimeout(1500);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: device.cpu });
    for (const sc of SCENARIOS) {
      await send(page, sc.setup(await snap(page)));
      await page.waitForTimeout(1000);
      const r = await measure(page, cdp, sc.during);
      results.push({ device: device.name, scenario: sc.name, ...r });
      console.log(device.name, '|', sc.name, JSON.stringify(r));
      // Sichtprüfung: so sieht die Karte auf der erreichten Grafikstufe aus.
      if (sc.name === 'Alles zusammen')
        await page.screenshot({ path: `test-results/leistung/${device.name.split(' ')[0]}.png` });
    }
    // Zurücksetzen für das nächste Gerät
    const s = await snap(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    await send(page, [
      { type: 'scene.update', id: s.viewSceneId, darkness: 0, weather: 'none' },
      ...Object.values(s.tokens).map((t) => ({
        type: 'token.update',
        id: t.id,
        light: 0,
        conditions: [],
      })),
    ]);
    await ctx.close();
  }

  const rows = results.map(
    (r) =>
      `| ${r.device} | ${r.scenario} | ${r.cpu} % | ${r.renders} | ${r.renderMs} | ${r.frameP95} | ${r.heapMb} | ${r.res} |`,
  );
  const report = [
    `# Leistung (${new Date().toISOString().slice(0, 16)}, ${MEASURE_MS / 1000} s je Szenario, Grafik ${process.env.LEISTUNG_QUALITAET ?? 'auto'})`,
    '',
    '| Gerät | Szenario | CPU Hauptthread | Kartenbilder/s | ms je Bild | Frame-Abstand p95 (ms) | JS-Speicher (MB) | Pixeldichte |',
    '|---|---|---|---|---|---|---|---|',
    ...rows,
    '',
  ].join('\n');
  mkdirSync('test-results/leistung', { recursive: true });
  writeFileSync(process.env.LEISTUNG_BERICHT ?? 'test-results/leistung/bericht.md', report);
  console.log(report);
});
