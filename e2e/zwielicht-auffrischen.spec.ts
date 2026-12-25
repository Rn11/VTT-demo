import { expect, test } from './test';
import { gmSocket, type Msg } from './gm-socket';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Monster auffrischen (#232): Ein
 * eigener Eintrag wird nach dem Setzen geändert; die Vorschau nennt es, Handarbeit bleibt.
 */

test('Gesetztes Monster zieht den geänderten Eintrag nach', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  expect(await loginGm(gmCtx)).toBe(true);
  const res = await gmCtx.request.post('/api/adventures', {
    data: { name: 'Mondwald', samples: true },
  });
  const adv = (await res.json()).adventure as { id: string };
  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const isKind = (kind: string) => (m: Msg) => m.type === 'upsert' && m.kind === kind;
  const bite = { name: 'Biss', text: 'Nahkampf, 1,5 m. 7 (2W4+2) Stich.', hit: 4, damage: '2d4+2' };
  const monster = {
    ...{ type: 'Mittelgroßes Tier', alignment: '', ac: 13, hp: 11, hitDice: '2W8+2', speed: 12 },
    ...{ speedNote: '', abilities: [12, 15, 12, 3, 12, 6], cr: '1/4', bonuses: {}, senses: '' },
    ...{ languages: '', traits: [], actions: [bite], portrait: 'beast' },
  };
  const entry = {
    ...{ kind: 'monster', name: 'Mondwolf', nameEn: '', meta: '', text: '', roll: '', level: null },
    ...{ uses: null, monster, system: 'dnd5e', creature: null, assetId: null },
  };
  const made = (await act({ type: 'compendium.create', entry }, isKind('compendium'))).item as {
    id: string;
  };
  const sceneId = snapshot.adventure.activeSceneId;
  const at = { sceneId, x: 500, y: 300, hidden: false, assetId: null };
  const tok = (await act({ type: 'compendium.spawn', entryId: made.id, ...at }, isKind('token')))
    .item as { characterId: string };
  await act(
    { type: 'character.update', id: tok.characterId, values: { ac: 17, hp: 4 } },
    isKind('character'),
  );
  const text =
    'Nahkampf, 1,5 m. 7 (2W4+2) Stich. Ziel gepackt (Entkommen SG 12); höchstens zwei Ziele.';
  const next = { ...monster, ac: 14, hp: 20, actions: [{ ...bite, text }] };
  await act(
    { type: 'compendium.update', id: made.id, entry: { ...entry, monster: next } },
    isKind('compendium'),
  );

  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await gm.getByRole('tab', { name: 'Kompendium' }).click();
  await gm.getByRole('button', { name: 'Gesetzte auffrischen' }).click();
  const dialog = gm.getByTestId('monster-refresh');
  const row = dialog.getByTestId('refresh-sheet').filter({ hasText: 'Mondwolf' });
  await row.locator('summary').click();
  await expect(row).toContainText('Biss: Folge bei Treffer');
  await expect(row).toContainText('11 → 20');
  await expect(row.getByTestId('refresh-kept')).toContainText('Rüstungsklasse');
  if (process.env['SHOT']) await gm.screenshot({ path: `${process.env['SHOT']}.png` });
  await dialog.getByRole('button', { name: /^Auffrischen/ }).click();
  await expect(dialog.getByRole('status')).toContainText('Aufgefrischt');
  await expect(row).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Schließen' }).click();

  await gm.getByRole('tab', { name: 'Charaktere' }).click();
  await gm.getByTestId('character').filter({ hasText: 'Mondwolf' }).click();
  await expect(gm.getByTestId('hit-effect')).toContainText('höchstens 2 zugleich');
  await gm.getByRole('button', { name: 'Aus dem Kompendium auffrischen' }).click();
  await expect(gm.getByText('Alles auf dem Stand des Kompendiums.')).toBeVisible();
  ws.close();
  await gmCtx.close();
});
