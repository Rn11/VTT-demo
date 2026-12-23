import { devices, expect, test, type Browser, type Page } from '@playwright/test';
import { saveShot } from './save';

/*
 * Spielt einen kurzen Abend mit Beispielinhalten durch und fotografiert dabei die Oberfläche
 * für das Wiki. Bilder landen in docs/wiki/bilder/ (nur wenn sie sich sichtbar geändert haben).
 */

type Token = { id: string; name: string; x: number; y: number };
type MapHelper = { worldToPage(x: number, y: number): { x: number; y: number } };

const tokens = (page: Page) =>
  page.evaluate(() =>
    Object.values(
      (
        window as unknown as { __vtt: { getState(): { tokens: Record<string, Token> } } }
      ).__vtt.getState().tokens,
    ),
  );
const tokenNamed = async (page: Page, name: string) =>
  (await tokens(page)).find((t) => t.name === name)!;
const toPage = (page: Page, x: number, y: number) =>
  page.evaluate(
    ([px, py]) => (window as unknown as { __vttMap: MapHelper }).__vttMap.worldToPage(px!, py!),
    [x, y],
  );

/** Neuer Kontext ohne Willkommens-Hinweis; reducedMotion für ruhige, wiederholbare Bilder. */
async function newPage(browser: Browser, opts: Parameters<Browser['newContext']>[0] = {}) {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', ...opts });
  await ctx.addInitScript(() => localStorage.setItem('vtt.welcomed', 'gm,player'));
  return ctx.newPage();
}

/** Wartet, bis Bilder geladen und Übergänge vorbei sind. */
const settle = (page: Page, ms = 800) => page.waitForTimeout(ms);

/** Freie Würfeleingabe aufklappen: Auf flachen Bildschirmen wie hier ist sie anfangs zu. */
const openRollForm = (page: Page) => page.getByRole('button', { name: 'Formel ▾' }).click();

test('Wiki-Bilder', async ({ browser }) => {
  test.slow();
  // Anmeldung und Abenteuer
  const gm = await newPage(browser);
  await gm.goto('/');
  await settle(gm, 300);
  await saveShot(gm, 'einrichten');
  await gm.getByLabel('Name').fill('Leitung');
  await gm.getByLabel(/Passwort/).fill('geheim123');
  await gm.getByRole('button', { name: 'Konto anlegen' }).click();
  await gm.getByLabel('Name des Abenteuers').fill('Die Gruft');
  await gm.getByRole('button', { name: 'Anlegen', exact: true }).click();
  await expect(gm.getByTestId('invite-url')).toBeVisible();
  const invite = (await gm.getByTestId('invite-url').textContent())!;
  await settle(gm, 300);
  await saveShot(gm, 'abenteuer');

  await gm.getByRole('button', { name: 'Öffnen' }).click();
  await expect(gm.locator('canvas')).toBeVisible();

  // Spieler tritt bei
  const player = await newPage(browser);
  await player.goto(new URL(invite).pathname);
  await settle(player, 300);
  await saveShot(player, 'beitreten');
  await player.getByLabel('Dein Name').fill('Alex');
  await player.getByRole('button', { name: 'Beitreten' }).click();
  await expect(player.locator('canvas')).toBeVisible();
  await expect(gm.locator('.presence')).toContainText('Alex');

  // Charakter für Alex: D&D-Bogen
  await player.getByRole('tab', { name: 'Charaktere' }).click();
  await player.getByRole('button', { name: /Neuer Charakter/ }).click();
  await player.getByRole('dialog').getByLabel('Name').fill('Mira');
  await player.getByLabel('Bogen-Vorlage').selectOption('dnd5e');
  await player.getByRole('button', { name: 'Anlegen', exact: true }).click();
  await player.getByTestId('character').click();
  const sheet: [string, string][] = [
    ['Klasse & Stufe', 'Schurkin 3'],
    ['Volk', 'Halbling'],
    ['Hintergrund', 'Kriminelle'],
    ['Gesinnung', 'chaotisch gut'],
    ['Stärke', '8'],
    ['Geschicklichkeit', '17'],
    ['Konstitution', '12'],
    ['Intelligenz', '13'],
    ['Weisheit', '10'],
    ['Charisma', '14'],
    ['Rüstungsklasse', '14'],
    ['Initiative', '3'],
    ['Bewegungsrate', '7,5 m'],
    ['TP maximal', '21'],
    ['TP aktuell', '18'],
  ];
  for (const [label, value] of sheet) {
    await player.getByRole('dialog').getByLabel(label, { exact: true }).fill(value);
  }
  await player.getByRole('dialog').getByLabel('Name').click();
  await settle(player);
  await saveShot(player, 'bogen');
  await player.keyboard.press('Escape');

  // Ein paar Würfe fürs Protokoll
  await player.getByRole('tab', { name: 'Protokoll' }).click();
  await openRollForm(player);
  for (const expr of ['1W20+5', '2W6+3']) {
    await player.getByLabel('Würfeln', { exact: true }).fill(expr);
    await player.getByRole('button', { name: 'Würfeln', exact: true }).click();
  }
  await player.getByLabel('Nachricht schreiben').fill('Ich lausche an der Tür.');
  await player.getByRole('button', { name: 'Senden' }).click();

  // Überblick SL und Spieler
  await gm.getByRole('tab', { name: 'Protokoll' }).click();
  await expect(gm.getByTestId('log-entry')).toHaveCount(3);
  await settle(gm, 1500);
  await saveShot(gm, 'tisch-sl');
  await settle(player, 500);
  await saveShot(player, 'tisch-spieler');

  // Figur bearbeiten: Licht und Zustand an der Heldin
  const hero = await tokenNamed(gm, 'Heldin');
  const heroAt = await toPage(gm, hero.x, hero.y);
  await gm.mouse.click(heroAt.x, heroAt.y);
  await settle(gm, 300);
  await saveShot(gm, 'figur-auswahl');
  await gm
    .getByTestId('selected-token-chip')
    .getByRole('button', { name: /Bearbeiten/ })
    .click();
  await gm.getByRole('button', { name: /vergiftet/ }).click();
  await gm.getByRole('combobox', { name: 'Licht', exact: true }).selectOption('4');
  await settle(gm);
  await saveShot(gm, 'figur-bearbeiten');

  // Nebel: alles zu, Raum der Heldin aufdecken
  await gm.getByRole('button', { name: 'Nebel-Werkzeuge' }).click();
  await gm.getByRole('checkbox', { name: 'Nebel' }).click();
  await expect(gm.getByRole('checkbox', { name: 'Nebel' })).toBeChecked();
  await gm.getByRole('button', { name: 'Aufdecken: Rechteck' }).click();
  const f0 = await toPage(gm, hero.x - 140, hero.y - 130);
  const f1 = await toPage(gm, hero.x + 160, hero.y + 160);
  await gm.mouse.move(f0.x, f0.y);
  await gm.mouse.down();
  await gm.mouse.move(f1.x, f1.y, { steps: 5 });
  await gm.mouse.up();
  await gm.keyboard.press('Escape');
  await settle(gm);
  await saveShot(gm, 'nebel-sl');
  await settle(player);
  await saveShot(player, 'nebel-spieler');
  await gm.getByRole('checkbox', { name: 'Nebel' }).click();
  await expect(gm.getByRole('checkbox', { name: 'Nebel' })).not.toBeChecked();

  // Dunkelheit: Nacht, Heldin trägt eine Fackel
  await gm.getByRole('tab', { name: 'Szene' }).click();
  await gm.getByRole('combobox', { name: 'Dunkelheit' }).selectOption('100');
  await settle(gm);
  await saveShot(gm, 'licht-sl');
  await settle(player);
  await saveShot(player, 'licht-spieler');
  await gm.getByRole('combobox', { name: 'Dunkelheit' }).selectOption('0');

  // Kampf mit Initiative-Leiste
  await gm.getByRole('tab', { name: 'Kampf' }).click();
  // Heldin ist seit „Figur bearbeiten“ noch ausgewählt; ohne Auswahl kommen alle Figuren der Szene dazu
  await gm.evaluate(() =>
    (window as unknown as { __vtt: { getState(): { selectToken(id: null): void } } }).__vtt
      .getState()
      .selectToken(null),
  );
  await gm.getByRole('button', { name: 'Figuren der Szene hinzufügen' }).click();
  // Feste Werte statt Würfeln, damit Reihenfolge und Bild stabil bleiben
  const inits: [string, string][] = [
    ['Heldin', '18'],
    ['Lauerndes Ungeheuer', '14'],
    ['Zwerg', '11'],
    ['Skelett', '7'],
    ['Händlerin', '3'],
  ];
  for (const [name, value] of inits) {
    const input = gm.getByLabel(`Initiative: ${name}`, { exact: true });
    await input.fill(value);
    await input.press('Enter');
  }
  await gm.getByRole('button', { name: /Kampf beginnen/ }).click();
  await expect(gm.locator('.initiative-bar')).toContainText('Runde 1');
  await settle(gm);
  await saveShot(gm, 'kampf-sl');
  await settle(player);
  await saveShot(player, 'kampf-spieler');
  await endCombat(gm);
  await expect(player.locator('.initiative-bar')).toHaveCount(0);

  // Handout aufdecken
  await gm.getByRole('tab', { name: 'Handouts' }).click();
  await gm.getByLabel('Sichtbar für').selectOption('all');
  await player.getByRole('tab', { name: /Handouts/ }).click();
  await player.getByTestId('handout').click();
  await expect(player.getByRole('dialog')).toContainText('Wasserbecken');
  await settle(player);
  await saveShot(player, 'handout');
  await player.keyboard.press('Escape');

  // Zufallstabelle
  await gm.getByRole('tab', { name: 'Tabellen' }).click();
  await gm.getByRole('button', { name: '+ Neue Tabelle' }).click();
  await gm.getByLabel('Name der Tabelle').fill('Begegnungen im Gewölbe');
  await gm.getByLabel('Name der Tabelle').press('Tab');
  await gm
    .getByLabel(/^Einträge:/)
    .fill(
      '3 Riesenratten\nEin verirrter Händler\nTropfendes Wasser, sonst nichts\nZwei Skelette\nEin kalter Luftzug',
    );
  await gm.getByLabel(/^Einträge:/).blur();
  await settle(gm, 500);
  await saveShot(gm, 'tabellen');

  // Musik: kurze stille Datei hochladen
  await gm.getByRole('tab', { name: 'Musik' }).click();
  const chooser = gm.waitForEvent('filechooser');
  await gm.getByRole('button', { name: 'Hochladen' }).click();
  await (
    await chooser
  ).setFiles({ name: 'Taverne.wav', mimeType: 'audio/wav', buffer: silentWav() });
  await expect(gm.getByTestId('track')).toContainText('Taverne');
  await settle(gm);
  await saveShot(gm, 'musik');

  // Spieler am Handy
  const phone = await newPage(browser, { ...devices['iPhone 13'] });
  await phone.goto(new URL(invite).pathname);
  await phone.getByLabel('Dein Name').fill('Sam');
  await phone.getByRole('button', { name: 'Beitreten' }).click();
  await expect(phone.locator('canvas')).toBeVisible();
  await settle(phone, 1500);
  await saveShot(phone, 'handy');

  // 3D-Würfel (Bewegung an): Bild während der Würfel noch auf dem Tisch liegt
  const roller = await newPage(browser, { reducedMotion: 'no-preference' });
  await roller.goto(new URL(invite).pathname);
  await roller.getByLabel('Dein Name').fill('Kim');
  await roller.getByRole('button', { name: 'Beitreten' }).click();
  await expect(roller.locator('canvas').first()).toBeVisible();
  await settle(roller, 1000);
  await openRollForm(roller);
  await roller.getByLabel('Würfeln', { exact: true }).fill('1W20+2W6');
  await roller.getByRole('button', { name: 'Würfeln', exact: true }).click();
  await settle(roller, 2500);
  await saveShot(roller, 'wuerfel-3d', { threshold: 0.1 });
});

/** Kurze stille WAV-Datei als Beispielmusik. */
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

/** Kampf beenden (Rückfrage bestätigen) und den Belohnungsdialog überspringen, falls er kommt. */
async function endCombat(gm: Page) {
  gm.once('dialog', (d) => void d.accept());
  await gm.getByRole('button', { name: 'Kampf beenden' }).click();
  // Der Dialog öffnet im selben Klick (synchron gerendert): kein Warten nötig.
  const reward = gm.getByRole('dialog', { name: 'Belohnung verteilen' });
  if (await reward.isVisible()) await reward.getByRole('button', { name: 'Überspringen' }).click();
}
