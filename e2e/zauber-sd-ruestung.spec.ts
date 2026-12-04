import { expect, test } from './test';
import { gmSocket } from './gm-socket';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Shadowdark: Kettenhemd anlegen
 * rechnet RK 13 + GE + Schild + Talent; Schwimmprobe würfelt automatisch mit Nachteil.
 * Plätze zählen Rüstung mit; Arkane Haut ohne Rüstung gibt 14 + GE.
 */

const gear = (name: string) => ({
  kind: 'item' as const,
  name,
  qty: 1,
  note: '',
  roll: '',
  uses: null,
  usesMax: null,
});

test('Shadowdark-Rüstung: RK und Schwimm-Nachteil', async ({ browser, baseURL }) => {
  const gmCtx = await browser.newContext();
  const api = gmCtx.request;
  const me = await (await api.get('/api/me')).json();
  const creds = { name: 'Leitung', password: 'geheim123' };
  expect((await api.post(me.needsSetup ? '/api/setup' : '/api/login', { data: creds })).ok()).toBe(
    true,
  );
  const adv = (
    await (
      await api.post('/api/adventures', { data: { name: 'Dunkelheft', samples: false } })
    ).json()
  ).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext();
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  expect(join.ok()).toBe(true);

  const { ws, snapshot, act } = await gmSocket(gmCtx, baseURL!, adv.id);
  const playerId = snapshot.players.find((p) => p.name === 'Alex')!.id;
  const brann = (
    await act(
      {
        type: 'character.create',
        name: 'Brann',
        templateId: 'shadowdark',
        ownerPlayerId: playerId,
      },
      (m) => m.type === 'upsert' && (m.item as { name: string }).name === 'Brann',
    )
  ).item as { id: string };
  await act(
    {
      type: 'character.update',
      id: brann.id,
      values: { class: 'Kämpfer', dex: 14, str: 12, acBonus: 1 },
      items: [
        gear('Kettenhemd'),
        { ...gear('Schild'), equipped: true },
        { ...gear('Arkane Haut'), kind: 'ability' },
      ],
    },
    (m) => m.type === 'upsert' && (m.item as { id: string }).id === brann.id,
  );
  ws.close();

  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  await player.getByRole('tab', { name: 'Charaktere' }).click();
  await player.getByTestId('character').filter({ hasText: 'Brann' }).click();
  const sheet = player.getByRole('dialog', { name: 'Brann' });
  await sheet.getByRole('button', { name: /^Anlegen.*: Kettenhemd$/ }).click();
  const armor = sheet.getByTestId('sheet-armor');
  // 13 + 2 (GE) + 2 (Schild) + 1 (Talent)
  await expect(armor).toContainText('Rüstungsklasse 18');
  await expect(armor).toContainText('Nachteil auf Heimlichkeit');
  await expect(armor.getByTestId('armor-swim')).toBeVisible();
  // Kettenhemd 2 + Schild 1 Plätze, ST 12
  await expect(sheet.getByTestId('gear-slots')).toContainText('Plätze 3/12 (davon Rüstung 3)');
  await armor.screenshot({ path: test.info().outputPath('sd-ruestung.png') });

  await sheet.getByRole('button', { name: 'Würfeln: Schwimmen' }).click();
  await player.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await player.getByRole('tab', { name: 'Protokoll' }).click();
  await expect(player.getByTestId('log-entry').last()).toContainText('2W20');
  await player.getByRole('tab', { name: 'Charaktere' }).click();

  // Arkane Haut: Rüstung ablegen, Zauber wirken → 14 + 2 (GE) + 2 (Schild) + 1 (Talent)
  await player.getByTestId('character').filter({ hasText: 'Brann' }).click();
  const sheet2 = player.getByRole('dialog', { name: 'Brann' });
  await sheet2.getByRole('button', { name: 'Ablegen: Kettenhemd' }).click();
  await sheet2.getByTestId('mage-armor-cast').click();
  const armor2 = sheet2.getByTestId('sheet-armor');
  await expect(armor2).toContainText('Rüstungsklasse 19');
  await expect(armor2).toContainText('Arkane Haut 14 + GE');
  await expect(sheet2.getByLabel('Arkane Haut wirkt')).toBeChecked();
  await armor2.screenshot({ path: test.info().outputPath('sd-arkane-haut.png') });
});
