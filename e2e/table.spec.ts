import { expect, test, type Page } from './test';

/*
 * Durchspielt einen Spielabend mit Spielleitung und einem Spieler in zwei getrennten Browsern.
 */

type StoreState = {
  tokens: Record<
    string,
    {
      id: string;
      name: string;
      x: number;
      y: number;
      hidden: boolean;
      conditions: string[];
      characterId?: string | null;
    }
  >;
  characters: Record<string, { id: string; name: string; templateId: string }>;
  handouts: Record<string, { title: string }>;
  notes: Record<string, unknown>;
  drawings: Record<string, { kind: string }>;
  ping: { x: number; y: number } | null;
  audio: { assetId: string | null; playing: boolean } | null;
  adventure: { activeSceneId: string | null };
  scenes: Record<string, { name: string; gridSize: number }>;
  messages: { text: string; save?: { dc: number } | null }[];
};

type MapHelper = { worldToPage(x: number, y: number): { x: number; y: number } };
const toPage = (page: Page, x: number, y: number) =>
  page.evaluate(
    ([px, py]) => (window as unknown as { __vttMap: MapHelper }).__vttMap.worldToPage(px!, py!),
    [x, y],
  );

const state = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __vtt: { getState(): unknown } }).__vtt.getState(),
  ) as Promise<StoreState>;

/** Kurze stille WAV-Datei als Testmusik. */
function silentWav(seconds = 2, rate = 8000): Buffer {
  const samples = seconds * rate;
  const buf = Buffer.alloc(44 + samples);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + samples, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate, 28);
  buf.writeUInt16LE(1, 32);
  buf.writeUInt16LE(8, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(samples, 40);
  buf.fill(128, 44);
  return buf;
}

/*
 * Ein Spielabend in Abschnitten: gemeinsamer Tisch (SL + Spieler) in beforeAll, die Tests laufen
 * nacheinander auf demselben Zustand. Je Abschnitt eigenes Zeitlimit, damit langsame CI-Rechner
 * nicht am Gesamtlimit scheitern und ein Fehler den Abschnitt nennt.
 */
test.describe('Spielleitung und Spieler spielen gemeinsam', () => {
  test.describe.configure({ mode: 'serial', timeout: 120_000 });

  let gm: Page;
  let player: Page;
  let hero: StoreState['tokens'][string];
  const pageErrors: string[] = [];

  test.beforeAll(async ({ browser }) => {
    const gmCtx = await browser.newContext();
    gm = await gmCtx.newPage();
    gm.on('pageerror', (e) => pageErrors.push(`SL: ${e.message}`));
    // Einrichtung und Abenteuer mit Beispielinhalten
    await gm.goto('/');
    await gm.getByLabel('Name').fill('Leitung');
    await gm.getByLabel(/Passwort/).fill('geheim123');
    await gm.getByRole('button', { name: 'Konto anlegen' }).click();
    await gm.getByLabel('Name des Abenteuers').fill('Die Gruft');
    await gm.getByRole('button', { name: 'Anlegen', exact: true }).click();
    const invite = (await gm.getByTestId('invite-url').textContent())!;
    await gm.getByRole('button', { name: 'Öffnen' }).click();
    await expect(gm.getByTestId('map').locator('canvas')).toBeVisible();

    // Spieler tritt per Link bei
    const pCtx = await browser.newContext();
    player = await pCtx.newPage();
    player.on('pageerror', (e) => pageErrors.push(`Spieler: ${e.message}`));
    await player.goto(new URL(invite).pathname);
    await player.getByLabel('Dein Name').fill('Alex');
    await player.getByRole('button', { name: 'Beitreten' }).click();
    await expect(player.getByTestId('map').locator('canvas')).toBeVisible();
    await expect(gm.locator('.presence')).toContainText('Alex');
  });

  test.afterEach(() => {
    expect(pageErrors).toEqual([]);
  });

  test.afterAll(async () => {
    await gm?.context().close();
    await player?.context().close();
  });

  test('Erste Schritte; Geheimes der SL erreicht den Spieler nicht', async () => {
    // Erste Schritte: einmal je Gerät, nach „Verstanden“ auch nach Neuladen weg.
    await expect(player.getByRole('heading', { name: 'Willkommen am Tisch, Alex!' })).toBeVisible();
    await player.getByRole('button', { name: 'Verstanden' }).click();
    await expect(player.locator('.welcome')).toHaveCount(0);

    // Versteckte Figur und SL-Notizen erreichen den Spieler nicht
    await expect.poll(async () => Object.keys((await state(player)).tokens).length).toBe(4);
    const pState = await state(player);
    expect(Object.values(pState.tokens).some((t) => t.name === 'Lauerndes Ungeheuer')).toBe(false);
    expect(Object.keys(pState.notes)).toHaveLength(0);
    expect(Object.keys((await state(gm)).tokens)).toHaveLength(5);
  });

  test('SL zieht die Heldin, Spieler sieht die neue Position', async () => {
    // Spielleitung zieht die Heldin per Maus; der Spieler sieht die neue Position
    hero = Object.values((await state(gm)).tokens).find((t) => t.name === 'Heldin')!;
    await gm.waitForTimeout(500); // Bilder laden lassen
    const from = await toPage(gm, hero.x, hero.y);
    const to = await toPage(gm, hero.x + 140, hero.y + 70);
    await gm.mouse.move(from.x, from.y);
    await gm.mouse.down();
    await gm.mouse.move(to.x, to.y, { steps: 8 });
    await gm.mouse.up();
    await expect
      .poll(async () => {
        const t = (await state(player)).tokens[hero.id]!;
        return [t.x, t.y];
      })
      .toEqual([hero.x + 140, hero.y + 70]);
  });

  test('Nebel des Krieges: aufziehen und mit dem Pinsel zudecken', async () => {
    // Nebel des Krieges: alles verdeckt, dann Bereich um die Heldin aufziehen
    // Häkchen folgt dem Server (kontrolliert): klicken und auf Bestätigung warten.
    await gm.getByRole('button', { name: 'Nebel-Werkzeuge' }).click();
    await gm.getByRole('checkbox', { name: 'Nebel' }).click();
    await expect(gm.getByRole('checkbox', { name: 'Nebel' })).toBeChecked();
    await expect.poll(async () => Object.keys((await state(player)).tokens).length).toBe(0);
    await gm.getByRole('button', { name: 'Aufdecken: Rechteck' }).click();
    const c0 = await toPage(gm, hero.x + 90, hero.y + 20);
    const c1 = await toPage(gm, hero.x + 190, hero.y + 120);
    await gm.mouse.move(c0.x, c0.y);
    await gm.mouse.down();
    await gm.mouse.move(c1.x, c1.y, { steps: 5 });
    await gm.mouse.up();
    await expect.poll(async () => Object.keys((await state(player)).tokens)).toEqual([hero.id]);
    // Pinsel: Heldin wieder zudecken
    await gm.getByRole('button', { name: 'Zudecken: Pinsel' }).click();
    const b0 = await toPage(gm, hero.x + 100, hero.y + 70);
    const b1 = await toPage(gm, hero.x + 180, hero.y + 70);
    await gm.mouse.move(b0.x, b0.y);
    await gm.mouse.down();
    await gm.mouse.move(b1.x, b1.y, { steps: 6 });
    await gm.mouse.up();
    await expect.poll(async () => Object.keys((await state(player)).tokens).length).toBe(0);
    await gm.getByRole('button', { name: 'Alles aufdecken' }).click();
    await expect.poll(async () => Object.keys((await state(player)).tokens).length).toBe(4);
    await gm.keyboard.press('Escape');
    await gm.getByRole('checkbox', { name: 'Nebel' }).click();
    await expect(gm.getByRole('checkbox', { name: 'Nebel' })).not.toBeChecked();
  });

  test('Wände und Türen', async () => {
    // Wände: SL zieht eine Wand, Spieler bekommt sie (für das Licht), dann wieder weg
    const walls = async () => {
      const st = await state(player);
      return st.scenes[st.adventure.activeSceneId!]!.walls.length;
    };
    await gm.getByRole('button', { name: 'Wand zeichnen' }).click();
    const w0 = await toPage(gm, hero.x + 60, hero.y - 60);
    const w1 = await toPage(gm, hero.x + 60, hero.y + 60);
    await gm.mouse.click(w0.x, w0.y);
    await gm.mouse.click(w1.x, w1.y);
    await gm.keyboard.press('Enter');
    await expect.poll(walls).toBe(1);
    await gm.getByRole('button', { name: 'Letzte Wand weg' }).click();
    await expect.poll(walls).toBe(0);
    await gm.keyboard.press('Escape');

    // Tür: SL zieht eine Tür auf, öffnet sie per Griff, nimmt sie wieder weg
    const doorsOf = async (page: Page) => {
      const st = await state(page);
      return st.scenes[st.adventure.activeSceneId!]!.doors.map((d) => d.open);
    };
    const door = () => doorsOf(player);
    await gm.getByRole('button', { name: 'Tür setzen' }).click();
    await gm.mouse.move(w0.x, w0.y);
    await gm.mouse.down();
    await gm.mouse.move(w1.x, w1.y, { steps: 4 });
    await gm.mouse.up();
    await expect.poll(door).toEqual([false]);
    await gm.keyboard.press('Escape');
    // Griff erst klickbar, wenn die SL-Karte die Tür gezeichnet hat (nächster Frame):
    // sonst geht der Klick ins Leere. Daher klicken, solange die Tür bei der SL zu ist.
    await expect.poll(() => doorsOf(gm)).toEqual([false]);
    const handle = await toPage(gm, hero.x + 60, hero.y);
    await expect(async () => {
      if ((await doorsOf(gm))[0] === false) await gm.mouse.click(handle.x, handle.y);
      await expect.poll(door, { timeout: 2_000 }).toEqual([true]);
    }).toPass({ timeout: 15_000 });
    await gm.getByRole('button', { name: 'Tür setzen' }).click();
    await gm.getByRole('button', { name: 'Letzte Tür weg' }).click();
    await expect.poll(door).toEqual([]);

    // Geheimtür: für Spieler eine Wand, bis die SL sie im Werkzeugfenster aufdeckt
    await gm.getByLabel('Art', { exact: true }).selectOption('secret');
    await gm.mouse.move(w0.x, w0.y);
    await gm.mouse.down();
    await gm.mouse.move(w1.x, w1.y, { steps: 4 });
    await gm.mouse.up();
    await expect.poll(walls).toBe(1);
    expect(await door()).toEqual([]);
    const reveal = gm.getByRole('button', { name: 'Aufdecken' });
    await expect(async () => {
      if (!(await reveal.isVisible())) await gm.mouse.click(handle.x, handle.y);
      await expect(reveal).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 15_000 });
    await reveal.click();
    await expect.poll(door).toEqual([false]);
    await expect.poll(walls).toBe(0);
    // click statt check: Das Häkchen folgt erst der Antwort des Servers.
    await gm.getByLabel(/Verschlossen/).click();
    await expect
      .poll(async () => {
        const st = await state(gm);
        return st.scenes[st.adventure.activeSceneId!]!.doors[0]?.locked;
      })
      .toBe(true);

    // Schloss knacken: Spieler rüttelt, bekommt die Würfelknöpfe, Erfolg öffnet (SG 1)
    const dc = gm.getByLabel('Schloss knacken: SG');
    await dc.fill('1');
    await dc.press('Enter');
    const knob = await toPage(player, hero.x + 60, hero.y);
    const pick = player.getByTestId('door-pick').getByText('Schloss knacken');
    await expect(async () => {
      if (!(await pick.isVisible())) await player.mouse.click(knob.x, knob.y);
      await expect(pick).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 15_000 });
    await pick.click();
    await expect.poll(door).toEqual([true]);
    await expect(pick).toBeHidden();
    await gm.getByRole('button', { name: 'Entfernen', exact: true }).click();
    await expect.poll(door).toEqual([]);
    await gm.getByLabel('Art', { exact: true }).selectOption('door');
    await gm.keyboard.press('Escape');
  });

  test('Lineal, Zeichnen und Ping', async () => {
    // Lineal: auch Spieler können messen
    const rulerBtn = player.getByRole('button', { name: 'Lineal' });
    await rulerBtn.click();
    await expect(rulerBtn).toHaveAttribute('aria-pressed', 'true');
    await player.keyboard.press('Escape');
    await expect(rulerBtn).toHaveAttribute('aria-pressed', 'false');

    // Zeichnen: Spieler zieht eine Linie, SL sieht sie; Spieler radiert sie wieder weg
    await player.getByRole('button', { name: 'Zeichnen' }).click();
    await player.getByRole('button', { name: 'Linie' }).click();
    const l0 = await toPage(player, hero.x + 300, hero.y - 100);
    const l1 = await toPage(player, hero.x + 450, hero.y - 100);
    await player.mouse.move(l0.x, l0.y);
    await player.mouse.down();
    await player.mouse.move(l1.x, l1.y, { steps: 5 });
    await player.mouse.up();
    await expect
      .poll(async () => Object.values((await state(gm)).drawings).map((d) => d.kind))
      .toEqual(['line']);
    await player.getByRole('button', { name: 'Radierer' }).click();
    const mid = await toPage(player, hero.x + 375, hero.y - 100);
    await player.mouse.click(mid.x, mid.y);
    await expect.poll(async () => Object.keys((await state(gm)).drawings).length).toBe(0);
    await player.keyboard.press('Escape');
    await player.getByRole('button', { name: 'Zeichnen' }).click();

    // Ping: Doppelklick der SL erscheint beim Spieler
    const pingAt = await toPage(gm, hero.x + 40, hero.y + 40);
    await gm.mouse.dblclick(pingAt.x, pingAt.y);
    await expect
      .poll(async () => Math.abs(((await state(player)).ping?.x ?? -1e6) - (hero.x + 40)))
      .toBeLessThan(2);
  });

  test('Zustand an der Figur und Handout aufdecken', async () => {
    // Zustand an der Heldin: Figur anklicken, über „Bearbeiten“ in den Reiter Szene, Spieler sieht ihn
    const heroNow = await toPage(gm, hero.x + 140, hero.y + 70);
    await gm.mouse.click(heroNow.x, heroNow.y);
    await gm
      .getByTestId('selected-token-chip')
      .getByRole('button', { name: /Bearbeiten/ })
      .click();
    await expect(gm.getByRole('tab', { name: 'Szene' })).toHaveAttribute('aria-selected', 'true');
    await expect(gm.getByTestId('selected-token-chip')).toHaveCount(0);
    await gm.getByRole('button', { name: /vergiftet/ }).click();
    await expect
      .poll(async () => (await state(player)).tokens[hero.id]?.conditions)
      .toEqual(['poisoned']);

    // Schaden: LP setzen, Betrag eintippen, „Schaden“ zieht ab, „Heilen“ endet beim Maximum
    const [hpInput, hpMaxInput] = await gm.locator('.token-extras input.narrow').all();
    await hpMaxInput!.fill('12');
    await hpMaxInput!.press('Enter');
    await hpInput!.fill('10');
    await hpInput!.press('Enter');
    await expect.poll(async () => (await state(gm)).tokens[hero.id]?.hp).toBe(10);
    await gm.getByLabel('Betrag').fill('4');
    await gm.getByTestId('hp-damage').click();
    await expect.poll(async () => (await state(gm)).tokens[hero.id]?.hp).toBe(6);
    await gm.getByTestId('hp-heal').click();
    await expect.poll(async () => (await state(gm)).tokens[hero.id]?.hp).toBe(10);

    // Handout aufdecken
    await gm.getByRole('tab', { name: 'Handouts' }).click();
    await gm.getByLabel('Sichtbar für').selectOption('all');
    await expect(player.getByRole('tab', { name: /Handouts/ })).toContainText('1');
    await player.getByRole('tab', { name: /Handouts/ }).click();
    await expect(player.getByTestId('handout')).toContainText('Ein zerknitterter Brief');
    await player.getByTestId('handout').click();
    await expect(player.getByRole('dialog')).toContainText('Wasserbecken');
    await player.keyboard.press('Escape');
    await expect(player.getByRole('dialog')).toHaveCount(0);
  });

  test('Würfeln: offen und verdeckt', async () => {
    // Würfeln: offen sehen alle, verdeckt nur SL und Werfender
    await player.getByRole('tab', { name: 'Protokoll' }).click();
    await player.getByLabel('Würfeln', { exact: true }).fill('2W6+3');
    await player.getByRole('button', { name: 'Würfeln', exact: true }).click();
    await gm.getByRole('tab', { name: 'Protokoll' }).click();
    // Schaden und Heilung stehen auch im Protokoll: nur Würfe zählen.
    const rolls = (page: Page) =>
      page.getByTestId('log-entry').filter({ has: page.getByTestId('roll-total') });
    await expect(rolls(gm)).toHaveCount(1);
    const total = Number(await gm.getByTestId('roll-total').first().textContent());
    expect(total).toBeGreaterThanOrEqual(5);
    expect(total).toBeLessThanOrEqual(15);
    await gm.getByLabel('verdeckt').check();
    await gm.getByRole('button', { name: 'W20' }).click();
    await expect(rolls(gm)).toHaveCount(2);
    await player.waitForTimeout(400);
    await expect(rolls(player)).toHaveCount(1);
  });

  test('Charakterbogen und Probe vom Bogen', async () => {
    // Charakterbogen: Spieler legt eigenen Charakter an, SL sieht ihn
    await player.getByRole('tab', { name: 'Charaktere' }).click();
    await player.getByRole('button', { name: /Neuer Charakter/ }).click();
    await player.getByRole('dialog').getByLabel('Name').fill('Grimm');
    await player.getByLabel('Bogen-Vorlage').selectOption('coc7');
    await player.getByRole('button', { name: 'Anlegen', exact: true }).click();
    await player.getByTestId('character').click();
    await player.getByLabel('Horchen', { exact: true }).fill('45');
    await player.getByLabel('Horchen', { exact: true }).blur();
    // Prozentwurf direkt vom Bogen: Protokoll nennt Charakter, Fertigkeit und Ergebnis
    await player.getByRole('dialog').getByRole('button', { name: 'Würfeln: Horchen' }).click();
    // Inventar: Eintrag mit Wurf anlegen und würfeln
    const inventory = player.getByTestId('items-item');
    await inventory.getByRole('button', { name: /Eintrag/ }).click();
    await inventory.getByLabel('Wurf', { exact: true }).fill('W6');
    await inventory.getByLabel('Wurf', { exact: true }).blur();
    await inventory.getByRole('button', { name: 'Würfeln: Gegenstand' }).click();
    await player.keyboard.press('Escape');
    await gm.getByRole('tab', { name: 'Charaktere' }).click();
    await expect(gm.getByTestId('character')).toContainText('Grimm');
    await gm.getByRole('tab', { name: 'Protokoll' }).click();
    await expect(gm.getByTestId('log-entry').last()).toContainText('Gegenstand');
    await gm.getByRole('tab', { name: 'Charaktere' }).click();
    await gm.getByRole('tab', { name: 'Protokoll' }).click();
    const sheetRoll = gm.getByTestId('log-entry').filter({ hasText: 'Horchen' }).last();
    await expect(sheetRoll.getByTestId('log-speaker')).toHaveText('Grimm (Alex)');
    await expect(sheetRoll.getByTestId('roll-outcome')).toHaveText(
      /Extremer Erfolg|Schwieriger Erfolg|Erfolg|Misserfolg|Patzer/,
    );

    // „Ich spiele als …“: mit nur einem Charakter wählt der Spieler automatisch ihn
    await player.getByRole('tab', { name: 'Protokoll' }).click();
    await expect(player.getByLabel('Ich spiele als')).toHaveValue(/.+/);
    await player.getByLabel('Nachricht schreiben').fill('Ich lausche an der Tür.');
    await player.getByRole('button', { name: 'Senden' }).click();
    await expect(gm.getByTestId('log-entry').last().getByTestId('log-speaker')).toHaveText(
      'Grimm (Alex)',
    );
  });

  test('Musik und Ambiente', async () => {
    // Musik: SL lädt eine Datei hoch und spielt sie ab; der Spieler bekommt den Zustand
    await gm.getByRole('tab', { name: 'Musik' }).click();
    const chooser = gm.waitForEvent('filechooser');
    await gm.getByRole('button', { name: 'Hochladen' }).click();
    await (
      await chooser
    ).setFiles({ name: 'Taverne.wav', mimeType: 'audio/wav', buffer: silentWav() });
    await expect(gm.getByTestId('track')).toContainText('Taverne');
    await gm.getByRole('button', { name: 'Abspielen auf Musik: Taverne' }).click();
    await expect.poll(async () => (await state(player)).audio?.music.playing).toBe(true);
    expect((await state(player)).audio?.music.assetId).toBeTruthy();
    // Zweite Spur gleichzeitig: Ambiente
    await gm.getByRole('button', { name: 'Abspielen auf Ambiente: Taverne' }).click();
    await expect.poll(async () => (await state(player)).audio?.ambience.playing).toBe(true);
    expect((await state(player)).audio?.music.playing).toBe(true);
    await player.getByRole('button', { name: /Ton an/ }).click();
  });

  test('Szenenwechsel und Würfel mit Vorteil', async () => {
    // Szenenwechsel: Spieler sehen nur die neue, leere Szene
    await gm.getByRole('tab', { name: 'Szene' }).click();
    await gm.getByLabel('Name der Szene').fill('Taverne');
    await gm.getByRole('button', { name: '+ Neue Szene' }).click();
    await gm.getByRole('button', { name: 'Den Spielern zeigen' }).first().click();
    await expect
      .poll(async () => Object.values((await state(player)).scenes).map((s) => s.name))
      .toEqual(['Taverne']);
    expect(Object.keys((await state(player)).tokens)).toHaveLength(0);
    await expect(player.locator('.topbar')).toContainText('Taverne');

    // Würfel mit Vorteil
    await gm.getByRole('tab', { name: 'Protokoll' }).click();
    await gm.getByRole('button', { name: 'Vorteil' }).click();
    await gm.getByRole('button', { name: 'W20', exact: true }).click();
    await expect(gm.getByTestId('log-entry').last()).toContainText('2W20');
    await expect(gm.getByRole('button', { name: 'Normal' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  test('Kampf mit verdecktem Gegner', async () => {
    // Kampf: verdeckter Gegner bleibt beim Spieler unsichtbar
    await gm.getByRole('tab', { name: 'Kampf' }).click();
    await gm.getByLabel('Name', { exact: true }).fill('Wache');
    await gm.getByRole('button', { name: 'Hinzufügen', exact: true }).click();
    await gm.getByLabel('Name', { exact: true }).fill('Lauernder Ork');
    await gm.getByRole('button', { name: 'Hinzufügen', exact: true }).click();
    const ork = gm.locator('.combatant', { hasText: 'Lauernder Ork' });
    await ork.getByRole('button', { name: 'Vor Spielern verbergen' }).click();
    await expect(ork).toHaveClass(/hidden/);
    await gm.getByRole('button', { name: /Kampf beginnen/ }).click();
    await expect(gm.locator('.initiative-bar')).toContainText('Runde 1');
    await expect(player.locator('.initiative-bar')).toContainText('Wache');
    await expect(player.locator('.initiative-bar')).not.toContainText('Ork');
    // Leiste scrollt nicht (bricht um statt zu scrollen).
    const scrolls = await gm
      .locator('.initiative-bar')
      .evaluate((el) => el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight);
    expect(scrolls).toBe(false);
    await gm
      .locator('.initiative-bar')
      .getByRole('button', { name: /Nächster Zug/ })
      .click();
    await endCombat(gm);
    await expect(player.locator('.initiative-bar')).toHaveCount(0);
  });

  test('Kartenstapel und Chat-Befehle', async () => {
    // Kartenstapel: SL legt Spielkarten an, Spieler zieht
    await gm.getByRole('button', { name: /Stapel/ }).click();
    await gm.getByLabel('Name des Stapels').fill('Initiative');
    await gm.getByLabel('Spieler dürfen ziehen').check();
    await gm.getByRole('button', { name: 'Anlegen (52 Karten)' }).click();
    const deck = player.getByTestId('deck');
    await expect(deck).toContainText('52/52');
    await player.getByRole('button', { name: 'Karte ziehen: Initiative' }).click();
    await expect(deck).toContainText('51/52');
    await gm.getByRole('tab', { name: 'Protokoll' }).click();
    await expect(gm.locator('.log')).toContainText('zieht aus „Initiative“');

    // Chat-Befehle: Flüstern an die SL und Würfeln per Text
    await player.getByRole('tab', { name: 'Protokoll' }).click();
    await gm.getByRole('tab', { name: 'Protokoll' }).click();
    const chatBox = player.getByLabel('Nachricht schreiben');
    await chatBox.fill('/gm Ich stehle den Schlüssel');
    await chatBox.press('Enter');
    await expect(gm.locator('.log')).toContainText('Ich stehle den Schlüssel');
    await chatBox.fill('/r 1W4+100 Glück');
    await chatBox.press('Enter');
    await expect(gm.getByTestId('log-entry').last()).toContainText('Glück');
    await expect(chatBox).toHaveValue('');
  });

  test('Entwickler-Einblick: window.__vttDebug und /api/debug/state', async () => {
    type Dbg = {
      state(): { status: string; adventureId: string; counts: Record<string, number> };
      log(type?: string): unknown[];
    };
    const dbg = () =>
      gm.evaluate(() => {
        const d = (window as unknown as { __vttDebug: Dbg }).__vttDebug;
        return { state: d.state(), snapshots: d.log('snapshot').length };
      });
    await gm.goto(`${new URL(gm.url()).pathname}?debug=1`);
    await expect(gm.getByTestId('map').locator('canvas')).toBeVisible();
    // Neuladen mit zweiter offener Karte dauert auf langsamen CI-Rechnern länger als 5 s.
    await expect.poll(async () => (await dbg()).state.status, { timeout: 20_000 }).toBe('online');
    const { state: s, snapshots } = await dbg();
    expect(s.counts.tokens).toBeGreaterThan(0);
    expect(snapshots).toBeGreaterThan(0);
    const res = await gm.request.get(`/api/debug/state?adventure=${s.adventureId}`);
    expect(res.status()).toBe(200);
    const body = (await res.json()) as { adventure: { connections: { name: string }[] } };
    expect(body.adventure.connections.map((c) => c.name)).toContain('Alex');
  });

  test('Kompendium: Monster setzen, Heiltrank in den Bogen', async () => {
    await gm.getByRole('tab', { name: 'Kompendium' }).click();
    await gm.getByLabel(/^Suchen/).fill('gob');
    await gm.getByTestId('comp-entry').first().getByRole('button').first().click();
    await gm.getByLabel('verdeckt (Figur & Würfe)').uncheck();
    await gm.getByRole('button', { name: 'Auf Karte setzen' }).click();
    await expect
      .poll(async () => Object.values((await state(gm)).tokens).some((t) => t.name === 'Goblin'))
      .toBe(true);

    // Waffe in den Goblin-Bogen: Angriff aus Attribut + Übung erscheint im Bogen.
    await gm.getByLabel('System').selectOption('dnd5e');
    await gm.getByRole('button', { name: 'Gegenstände', exact: true }).click();
    await gm.getByLabel(/^Suchen/).fill('langschwert');
    await gm.getByTestId('comp-entry').first().getByRole('button').first().click();
    const pick = gm.getByLabel('Bogen wählen …');
    if (await pick.count()) await pick.selectOption({ label: 'Goblin' });
    await gm.getByRole('button', { name: /^In Bogen legen/ }).click();
    await gm.getByRole('tab', { name: 'Charaktere' }).click();
    await gm.getByTestId('character').filter({ hasText: 'Goblin' }).click();
    await expect(gm.getByTestId('weapon-Langschwert').getByTestId('weapon-stats')).toContainText(
      '⚔',
    );
    await gm.keyboard.press('Escape');

    // Im Kampf: Langschwert erscheint ohne Nacharbeit in Monster-Zug-Box und Kampf-Reiter.
    await gm.getByRole('tab', { name: 'Kampf' }).click();
    await gm.getByRole('button', { name: /Figuren der Szene|Ausgewählte/ }).click();
    await gm.getByRole('button', { name: /Kampf beginnen/ }).click();
    const turnBox = gm.locator('.monster-turn');
    for (let i = 0; i < 12; i++) {
      if (await turnBox.filter({ hasText: 'Goblin ist am Zug' }).count()) break;
      await gm
        .getByRole('button', { name: /^Nächster Zug/ })
        .first()
        .click();
    }
    await expect(turnBox).toContainText('Goblin ist am Zug');
    await expect(
      turnBox.getByTestId('quick-roll').filter({ hasText: 'Langschwert' }).first(),
    ).toBeVisible();
    await expect(gm.getByTestId('turn-rolls')).toContainText('Langschwert');
    await endCombat(gm);

    // Zauber mit Rettungswurf: Feuerball im D&D-Bogen bringt GE-Rettung mit, SG vom Bogen.
    await gm.getByRole('tab', { name: 'Charaktere' }).click();
    await gm.getByRole('button', { name: /Neuer Charakter/ }).click();
    await gm.getByRole('dialog').getByLabel('Name').fill('Zauberin');
    await gm.getByLabel('Bogen-Vorlage').selectOption('dnd5e');
    await gm.getByRole('button', { name: 'Anlegen', exact: true }).click();
    await gm.getByRole('tab', { name: 'Kompendium' }).click();
    await gm.getByRole('button', { name: 'Zauber', exact: true }).click();
    await gm.getByLabel(/^Suchen/).fill('feuerball');
    await gm.getByTestId('comp-entry').first().getByRole('button').first().click();
    await expect(gm.getByTestId('comp-scale')).toHaveText('+1W6 je höherem Grad');
    await gm.getByLabel('Bogen wählen …').selectOption({ label: 'Zauberin' });
    await gm.getByRole('button', { name: /^In Bogen legen/ }).click();
    // Zauber mit Zustand: Person festhalten lähmt 1 Minute, Rettung am Zugende.
    await gm.getByLabel(/^Suchen/).fill('person festhalten');
    await gm.getByTestId('comp-entry').first().getByRole('button').first().click();
    await gm.getByLabel('Bogen wählen …').selectOption({ label: 'Zauberin' });
    await gm.getByRole('button', { name: /^In Bogen legen/ }).click();
    await gm.getByRole('tab', { name: 'Charaktere' }).click();
    await gm.getByTestId('character').filter({ hasText: 'Zauberin' }).click();
    await expect(
      gm.getByTestId('spell-Person festhalten').getByTestId('spell-stats'),
    ).toContainText('gelähmt · 10 Rd.');
    // Konzentration: aus dem Kompendium geflaggt (◎); Wirken markiert die Zauberin.
    await expect(gm.getByLabel('Konzentration: Person festhalten')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(gm.getByLabel('Konzentration: Feuerball')).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await gm.getByLabel('Zauberplätze Grad 2 maximal').fill('1');
    await gm.getByLabel('Zauberplätze Grad 2 maximal').press('Tab');
    const zauberin = async () =>
      Object.values((await state(gm)).characters).find((c) => c.name === 'Zauberin');
    await expect.poll(async () => (await zauberin())?.values['slot2']).toBe(1);
    await gm
      .getByTestId('spell-Person festhalten')
      .getByRole('button', { name: /^Wirken/ })
      .click();
    await expect
      .poll(async () => (await zauberin())?.conditions.includes('concentrating'))
      .toBe(true);
    const spell = gm.getByTestId('spell-Feuerball');
    await expect(spell.getByTestId('spell-stats')).toContainText('SG 8');
    // Ein Zauberplatz Grad 3: Wirken verbraucht ihn, danach gesperrt, lange Rast füllt auf.
    await gm.getByLabel('Zauberplätze Grad 3 maximal').fill('1');
    await gm.getByLabel('Zauberplätze Grad 3 maximal').press('Tab');
    const slot3 = async () =>
      Object.values((await state(gm)).characters).find((c) => c.name === 'Zauberin')?.values[
        'slot3'
      ];
    await expect.poll(slot3).toBe(1);
    await spell.getByRole('button', { name: /^Wirken/ }).click();
    await expect
      .poll(async () =>
        (await state(gm)).messages.some((m) => m.text === 'Feuerball (Grad 3)' && !!m.save),
      )
      .toBe(true);
    await expect.poll(slot3).toBe(0);
    await expect(spell.getByRole('button', { name: /^Wirken/ })).toBeDisabled();
    await gm.getByRole('button', { name: /Lange Rast/ }).click();
    await expect.poll(slot3).toBe(1);
    await expect(spell.getByRole('button', { name: /^Wirken/ })).toBeEnabled();
    // Höherer Platz: Grad 3 verbraucht, dann Grad 5 → 8W6 + 2 × 1W6.
    await gm.getByLabel('Zauberplätze Grad 5 maximal').fill('1');
    await gm.getByLabel('Zauberplätze Grad 5 maximal').press('Tab');
    await expect
      .poll(
        async () =>
          Object.values((await state(gm)).characters).find((c) => c.name === 'Zauberin')?.values[
            'slot5'
          ],
      )
      .toBe(1);
    await spell.getByRole('button', { name: /^Wirken/ }).click();
    await expect.poll(slot3).toBe(0);
    await spell.getByRole('button', { name: /^Wirken/ }).click();
    await expect
      .poll(async () =>
        (await state(gm)).messages.some(
          (m) => m.text === 'Feuerball (Grad 5)' && m.roll?.expression === '10d6',
        ),
      )
      .toBe(true);
    await gm.getByRole('button', { name: /Lange Rast/ }).click();
    await expect.poll(slot3).toBe(1);
    await gm.keyboard.press('Escape');
    await gm.getByRole('tab', { name: 'Kompendium' }).click();
    await gm.getByRole('button', { name: 'Monster', exact: true }).click();

    // Andere Systeme: CoC-Ghul mit eigenem Bogen (Vorlage coc7).
    await gm.getByLabel('System').selectOption('coc7');
    await gm.getByLabel(/^Suchen/).fill('ghul');
    await gm.getByTestId('comp-entry').first().getByRole('button').first().click();
    await gm.getByRole('button', { name: 'Auf Karte setzen' }).click();
    await expect
      .poll(async () =>
        Object.values((await state(gm)).characters).some(
          (c) => c.name === 'Ghul' && c.templateId === 'coc7',
        ),
      )
      .toBe(true);

    // Eigene Kreatur im Editor (System aus dem Filter): Werte, Angriff, Vorschau, setzen.
    await gm.getByRole('button', { name: /Neuer Eintrag/ }).click();
    const ed = gm.getByRole('dialog');
    await expect(ed.getByLabel('System')).toHaveValue('coc7');
    await ed.getByLabel('Name', { exact: true }).first().fill('Moorwesen');
    await ed.getByRole('button', { name: /Angriff hinzufügen/ }).click();
    const atk = ed.locator('.comp-action-edit').first();
    await atk.getByLabel('Name', { exact: true }).fill('Würgen');
    await atk.getByLabel('Prozentwert').fill('45');
    await atk.getByLabel('Schaden').fill('1d6');
    await ed.getByTitle('Wiedergänger').click();
    await expect(ed.getByTestId('comp-preview')).toContainText('Würgen (45 %)');
    await ed.getByRole('button', { name: 'Speichern' }).click();
    await gm.getByLabel(/^Suchen/).fill('moorwesen');
    await gm.getByTestId('comp-entry').first().getByRole('button').first().click();
    await gm.getByRole('button', { name: 'Auf Karte setzen' }).click();
    await expect
      .poll(async () =>
        Object.values((await state(gm)).characters).some(
          (c) => c.name === 'Moorwesen' && c.templateId === 'coc7',
        ),
      )
      .toBe(true);

    // Spieler sehen keine Monster, aber Gegenstände – und legen sie in den eigenen Bogen.
    await player.getByRole('tab', { name: 'Kompendium' }).click();
    await expect(player.getByRole('button', { name: 'Monster', exact: true })).toHaveCount(0);
    await player.getByLabel(/^Suchen/).fill('heiltrank');
    await player.getByTestId('comp-entry').first().getByRole('button').first().click();
    await player.getByRole('button', { name: 'In Bogen legen: Grimm' }).click();
    await player.getByRole('tab', { name: 'Charaktere' }).click();
    await player.getByTestId('character').click();
    await expect(
      player.getByTestId('items-item').getByLabel('Eintrag', { exact: true }).last(),
    ).toHaveValue(/Heiltrank/);
    await player.keyboard.press('Escape');

    // Ziehen am Griff auf den Bogen-Chip der Ablageleiste: gleicher Trank → Anzahl 2.
    await player.getByRole('tab', { name: 'Kompendium' }).click();
    await player.getByLabel(/^Suchen/).fill('heiltrank');
    const grip = player.getByTestId('comp-grip').first();
    await grip.hover();
    await player.mouse.down();
    await player.mouse.move(300, 300, { steps: 3 });
    const chip = player.getByTestId('comp-dropbar').getByText('Grimm', { exact: true });
    const box = (await chip.boundingBox())!;
    await player.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 5 });
    await player.mouse.up();
    await expect(
      player.getByRole('status').filter({ hasText: 'Heiltrank liegt jetzt bei Grimm' }),
    ).toBeVisible();
    await expect
      .poll(
        async () =>
          Object.values((await state(player)).characters)
            .find((c) => c.name === 'Grimm')
            ?.items.find((i) => i.name.startsWith('Heiltrank'))?.qty,
      )
      .toBe(2);

    // Trank trinken (Würfelknopf im Bogen): Anzahl 2 → 1.
    await player.getByRole('tab', { name: 'Charaktere' }).click();
    await player.getByTestId('character').click();
    await player
      .getByTestId('items-item')
      .getByRole('button', { name: /^Würfeln: Heiltrank/ })
      .click();
    await expect
      .poll(
        async () =>
          Object.values((await state(player)).characters)
            .find((c) => c.name === 'Grimm')
            ?.items.find((i) => i.name.startsWith('Heiltrank'))?.qty,
      )
      .toBe(1);
    await player.keyboard.press('Escape');
  });

  test('Todesrettungswurf bei 0 TP', async () => {
    // D&D-Charakter des Spielers fällt auf 0 TP: Knopf erscheint, Wurf landet im Protokoll.
    await player.getByRole('tab', { name: 'Charaktere' }).click();
    await player.getByRole('button', { name: /Neuer Charakter/ }).click();
    await player.getByRole('dialog').getByLabel('Name').fill('Mira');
    await player.getByLabel('Bogen-Vorlage').selectOption('dnd5e');
    await player.getByRole('button', { name: 'Anlegen', exact: true }).click();
    await player.getByTestId('character').filter({ hasText: 'Mira' }).click();
    await player.getByLabel('TP aktuell', { exact: true }).fill('0');
    await player.getByLabel('TP aktuell', { exact: true }).blur();
    await player.keyboard.press('Escape');
    await player.getByRole('tab', { name: 'Protokoll' }).click();
    await player.getByLabel('Ich spiele als').selectOption({ label: 'Mira' });
    const box = player.getByTestId('death-save');
    await expect(box.getByTestId('death-save-count')).toHaveText('0 ✓ / 0 ✗');
    await box.getByRole('button', { name: /Todesrettungswurf/ }).click();
    await gm.getByRole('tab', { name: 'Protokoll' }).click();
    await expect(gm.getByTestId('log-entry').last()).toContainText('Todesrettungswurf');
    await expect(gm.getByTestId('log-entry').last().getByTestId('log-speaker')).toContainText(
      'Mira',
    );
    await player.getByLabel('Ich spiele als').selectOption({ label: 'Grimm' });
  });

  test('Schadensarten: Skelett ist immun gegen Gift, verwundbar gegen Wucht', async () => {
    await gm.getByRole('tab', { name: 'Kompendium' }).click();
    await gm.getByLabel('System').selectOption('dnd5e');
    await gm.getByRole('button', { name: 'Monster', exact: true }).click();
    await gm.getByLabel(/^Suchen/).fill('skelett');
    await gm.getByTestId('comp-entry').first().getByRole('button').first().click();
    await expect(gm.getByTestId('monster-defenses')).toContainText('Verwundbarkeiten Wucht');
    await expect(gm.getByTestId('monster-defenses')).toContainText('Immunitäten Gift');
    await gm.getByLabel('verdeckt (Figur & Würfe)').uncheck();
    await gm.getByRole('button', { name: 'Auf Karte setzen' }).click();
    let skel: { id: string; x: number; y: number } | undefined;
    await expect
      .poll(async () => {
        // Beispielkarte hat schon ein Skelett ohne Bogen: das neue ist mit dem Bogen verknüpft.
        skel = Object.values((await state(gm)).tokens).find(
          (t) => t.name.startsWith('Skelett') && t.characterId,
        );
        return skel?.id;
      })
      .toBeTruthy();
    const hp = async () => (await state(gm)).tokens[skel!.id]?.hp;
    await expect.poll(hp).toBe(13);

    // Figur wählen, Schaden mit Art anwenden: Gift prallt ab, Wucht zählt doppelt.
    const at = await toPage(gm, skel!.x, skel!.y);
    await gm.mouse.click(at.x, at.y);
    const quick = gm.getByTestId('hp-quick').first();
    await quick.getByLabel('Betrag').fill('3');
    await quick.getByTestId('dmg-type').selectOption('poison');
    await quick.getByTestId('hp-damage').click();
    await quick.getByTestId('dmg-type').selectOption('bludgeoning');
    await quick.getByTestId('hp-damage').click();
    await expect.poll(hp).toBe(7);
    await gm.keyboard.press('Escape');
  });

  test('Fernkampf und Deckung: Goblin schießt mit dem Kurzbogen', async () => {
    // D&D-Goblin aus dem Kompendium greift das Skelett an: Kurzbogen = Fernkampf.
    await gm.getByRole('tab', { name: 'Kompendium' }).click();
    await gm.getByLabel('System').selectOption('dnd5e');
    await gm.getByRole('button', { name: 'Monster', exact: true }).click();
    await gm.getByLabel(/^Suchen/).fill('goblin');
    await gm.getByTestId('comp-entry').first().getByRole('button').first().click();
    await gm.getByLabel('verdeckt (Figur & Würfe)').uncheck();
    await gm.getByRole('button', { name: 'Auf Karte setzen' }).click();
    const dndGoblin = async () => {
      const st = await state(gm);
      const tokens = Object.values(st.tokens);
      return Object.values(st.characters).find(
        (c) =>
          c.name.startsWith('Goblin') &&
          c.templateId === 'dnd5e' &&
          tokens.some((t) => t.characterId === c.id),
      );
    };
    await expect.poll(async () => (await dndGoblin())?.id).toBeTruthy();
    const goblin = (await dndGoblin())!;
    const tokens = Object.values((await state(gm)).tokens);
    const skel = tokens.find((t) => t.name.startsWith('Skelett') && t.characterId)!;
    const at = await toPage(gm, skel.x, skel.y);
    await gm.mouse.click(at.x, at.y);
    await gm.getByRole('tab', { name: 'Protokoll' }).click();
    await gm.getByLabel('Ich spiele als').selectOption(goblin.id);
    const box = gm.getByTestId('quick-rolls');
    // Deckung von Hand: halb (+2 RK).
    await box.getByTestId('cover-pick').selectOption('half');
    await box.getByTestId('quick-roll').filter({ hasText: 'Kurzbogen' }).first().click();
    const log = gm.getByTestId('attack-log').last();
    await expect(log.getByTestId('attack-kind')).toContainText('Fernkampf');
    await expect(log.getByTestId('attack-cover')).toContainText('halbe Deckung');
    await box.getByTestId('cover-pick').selectOption('auto');
    await gm.getByLabel('Ich spiele als').selectOption('');
    await gm.keyboard.press('Escape');
  });

  test('Bewegung im Kampf: Restbewegung, Spurt, Aktionen und Standardaktionen', async () => {
    const st = await state(gm);
    const cell = st.scenes[st.adventure.activeSceneId!]?.gridSize ?? 70;
    const goblin = Object.values(st.tokens).find(
      (t) =>
        t.name.startsWith('Goblin') &&
        t.characterId &&
        st.characters[t.characterId]?.templateId === 'dnd5e',
    )!;
    // Nur den Goblin in den Kampf (Auswahl direkt im Store).
    await gm.evaluate((id) => {
      type Vtt = { getState(): { selectToken(id: string | null): void } };
      (window as unknown as { __vtt: Vtt }).__vtt.getState().selectToken(id);
    }, goblin.id);
    await gm.getByRole('tab', { name: 'Kampf' }).click();
    await gm.getByRole('button', { name: /Ausgewählte hinzufügen \(1\)/ }).click();
    await gm.keyboard.press('Escape');
    await gm.getByRole('button', { name: /Kampf beginnen/ }).click();
    const bar = gm.locator('.initiative-bar');
    await expect(bar.locator('li.current')).toContainText('Goblin');
    const budget = bar.getByTestId('move-budget');
    await expect(budget).toContainText('9/9 m');
    // Zwei Felder ziehen: 3 m verbraucht.
    const from = await toPage(gm, goblin.x, goblin.y);
    const to = await toPage(gm, goblin.x + 2 * cell, goblin.y);
    await gm.mouse.move(from.x, from.y);
    await gm.mouse.down();
    await gm.mouse.move(to.x, to.y, { steps: 6 });
    await gm.mouse.up();
    await expect(budget).toContainText('6/9 m');
    // Wegpunkt (Leertaste): ein Feld runter, dann eins nach links = 2 Felder (Luftlinie wäre 1).
    const p0 = await toPage(gm, goblin.x + 2 * cell, goblin.y);
    const p1 = await toPage(gm, goblin.x + 2 * cell, goblin.y + cell);
    const p2 = await toPage(gm, goblin.x + cell, goblin.y + cell);
    await gm.mouse.move(p0.x, p0.y);
    await gm.mouse.down();
    await gm.mouse.move(p1.x, p1.y, { steps: 4 });
    await gm.keyboard.press('Space');
    await gm.mouse.move(p2.x, p2.y, { steps: 4 });
    await gm.mouse.up();
    await expect(budget).toContainText('3/9 m');
    // Letzte Bewegung zurücknehmen: Strecke zurück, Figur wieder am alten Platz.
    await gm
      .getByTestId('selected-token-chip')
      .getByRole('button', { name: /Bewegung zurück/ })
      .click();
    await expect(budget).toContainText('6/9 m');
    await expect
      .poll(async () => {
        const t = (await state(gm)).tokens[goblin.id]!;
        return [t.x, t.y];
      })
      .toEqual([goblin.x + 2 * cell, goblin.y]);
    // Spurt verdoppelt die Bewegung.
    const action = bar.getByTestId('pip-action');
    await expect(action).toHaveAttribute('data-spent', 'false');
    await budget.getByRole('button', { name: 'Spurt' }).click();
    await expect(budget).toContainText('15/18 m');
    // Spurt verbraucht die Aktion (dezente Punkte); SL gibt sie per Klick zurück, Spurt endet.
    await expect(action).toHaveAttribute('data-spent', 'true');
    await action.click();
    await expect(action).toHaveAttribute('data-spent', 'false');
    await expect(budget).toContainText('6/9 m');
    const reaction = bar.getByTestId('pip-reaction');
    await reaction.click();
    await expect(reaction).toHaveAttribute('data-spent', 'true');
    // Standardaktionen: Ausweichen verbraucht die Aktion und zeigt die Wirkung an.
    const std = bar.getByTestId('std-actions');
    await std.getByRole('button', { name: 'Ausweichen' }).click();
    await expect(action).toHaveAttribute('data-spent', 'true');
    await expect(bar.getByTestId('std-badges')).toContainText('🛡');
    const logged = async (text: string) =>
      (await state(gm)).messages.some((m) => m.text.includes(text));
    await expect.poll(() => logged('weicht aus')).toBe(true);
    // Bereithalten mit Auslöser (SL gibt die Aktion vorher zurück).
    await action.click();
    await std.getByRole('button', { name: 'Bereithalten' }).click();
    await std.getByLabel(/Auslöser/).fill('Wenn die Tür aufgeht');
    // Konkreten Angriff aus den Schnellwürfen bereithalten.
    const what = std.getByTestId('ready-what');
    const label = (await what.locator('option').nth(1).textContent())!.trim();
    await what.selectOption({ index: 1 });
    await std.locator('form').getByRole('button', { name: 'Bereithalten' }).click();
    await expect.poll(() => logged('Wenn die Tür aufgeht')).toBe(true);
    await expect(bar.getByTestId('std-badges')).toContainText('⏳');
    // Auslösen braucht die Reaktion: SL gibt sie zurück, Knopf löst den Angriff aus.
    const release = bar.getByTestId('ready-release');
    await expect(release).toHaveCount(0);
    await reaction.click();
    await expect(release).toContainText(label);
    const rolls = (await state(gm)).messages.length;
    await release.click();
    await expect(reaction).toHaveAttribute('data-spent', 'true');
    await expect(bar.getByTestId('std-badges')).not.toContainText('⏳');
    await expect
      .poll(async () => (await state(gm)).messages.slice(rolls).some((m) => m.text === label))
      .toBe(true);
    await endCombat(gm);
    await expect(bar).toHaveCount(0);
  });

  test('Tagebuch und Teilnehmerverwaltung', async () => {
    // Gemeinsames Tagebuch: Spieler schreibt, SL liest
    await player.getByRole('tab', { name: 'Tagebuch' }).click();
    await player.getByRole('button', { name: '+ Neuer Eintrag' }).click();
    const entry = player.getByTestId('journal-entry');
    await entry.getByRole('textbox', { name: /Text/ }).fill('Der Wirt lügt.');
    await entry.getByLabel('Titel').click();
    await gm.getByRole('tab', { name: 'Tagebuch' }).click();
    await expect(gm.getByTestId('journal-entry')).toContainText('Der Wirt lügt.');

    // Teilnehmerverwaltung: umbenennen und entfernen
    await gm.getByRole('tab', { name: 'Spieler' }).click();
    const card = gm.getByTestId('player-card');
    await card.getByLabel('Name').fill('Alexandra');
    await card.getByLabel('Name').press('Enter');
    await expect(player.locator('.presence')).toContainText('Alexandra');
    gm.once('dialog', (d) => void d.accept());
    await card.getByRole('button', { name: 'Entfernen' }).click();
    await expect(player.getByText('aus diesem Abenteuer entfernt')).toBeVisible();
    await expect(gm.getByTestId('player-card')).toHaveCount(0);
  });
});

test('ohne Einladung kein Zugang', async ({ page }) => {
  await page.goto('/a/gibtesnicht');
  await expect(page.getByText('keinen Zugang')).toBeVisible();
  await page.goto('/join/falsch');
  await expect(page.getByText('ungültig')).toBeVisible();
});

test('Bibliothek: Bild aus anderem Abenteuer übernehmen', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Name').fill('Leitung');
  await page.getByLabel(/Passwort/).fill('geheim123');
  await page.getByRole('button', { name: 'Anmelden' }).click();
  await page.getByLabel('Name des Abenteuers').fill('Zweites Abenteuer');
  await page.getByLabel(/Beispielkarte/).uncheck();
  await page.getByRole('button', { name: 'Anlegen', exact: true }).click();
  await expect(page.getByText('Zweites Abenteuer')).toBeVisible();
  const list = (await (await page.request.get('/api/adventures')).json()) as {
    adventures: { id: string; name: string }[];
  };
  const second = list.adventures.find((a) => a.name === 'Zweites Abenteuer')!;
  await page.goto(`/a/${second.id}`);
  await expect(page.getByTestId('map').locator('canvas')).toBeVisible();
  await page.getByRole('tab', { name: 'Szene' }).click();
  const own = page.locator('.image-grid:not(.library-grid) > li');
  const before = await own.count();
  await page.getByTestId('library-open').click();
  const lib = page.getByTestId('library');
  await expect(lib).toContainText('Die Gruft');
  await lib
    .getByRole('button', { name: /^Übernehmen/ })
    .first()
    .click();
  await expect(own).toHaveCount(before + 1);
});

/** Kampf beenden (Rückfrage bestätigen) und den Belohnungsdialog überspringen, falls er kommt. */
async function endCombat(gm: Page) {
  gm.once('dialog', (d) => void d.accept());
  await gm.getByRole('button', { name: 'Kampf beenden' }).click();
  // Der Dialog öffnet im selben Klick (synchron gerendert): kein Warten nötig.
  const reward = gm.getByRole('dialog', { name: 'Belohnung verteilen' });
  if (await reward.isVisible()) await reward.getByRole('button', { name: 'Überspringen' }).click();
}
