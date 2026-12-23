import { describe, expect, it } from 'vitest';
import {
  LIGHT_PRESETS,
  canTouch,
  difficultShare,
  enteredRegions,
  liveTargets,
  newRegionInput,
  normalizeDoor,
  playerDoors,
  playerProps,
  playerRegions,
  pullLever,
  remapLevers,
  switchRegion,
  usablePropAt,
  type Door,
  type LeverTarget,
  type Region,
  type SceneProp,
} from '../src';

const square = [0, 0, 100, 0, 100, 100, 0, 100];
const region = (patch: Partial<Region>): Region => ({
  ...newRegionInput(square, 'R'),
  id: 'r',
  ...patch,
});
const door = (patch: Partial<Door>): Door => ({
  ...{ id: 'd', x1: 0, y1: 0, x2: 50, y2: 0, open: false },
  ...patch,
});
const stage = (patch: Partial<Parameters<typeof pullLever>[0]>) => ({
  doors: [],
  lights: [],
  regions: [],
  ...patch,
});
const prop = (patch: Partial<SceneProp>): SceneProp => ({
  ...{ id: 'p', name: 'Hebel', x: 50, y: 50, w: 20, h: 20, angle: 0, assetId: 'a', altId: null },
  ...{ swapped: false, visible: true, locked: false },
  ...patch,
});

describe('pullLever', () => {
  it('öffnet eine verschlossene Tür und verriegelt sie beim zweiten Zug wieder', () => {
    const lever: LeverTarget[] = [{ kind: 'door', id: 'd' }];
    const once = pullLever(stage({ doors: [door({ locked: true })] }), lever);
    expect(once.doors[0]).toMatchObject({ open: true });
    expect(once.doors[0]!.locked).toBeUndefined();
    const twice = pullLever(once, [{ kind: 'door', id: 'd' }]);
    expect(twice.doors[0]).toMatchObject({ open: false, locked: true });
  });

  it('merkt sich das Schloss an der Tür, bis die SL es neu stellt', () => {
    const lever: LeverTarget[] = [{ kind: 'door', id: 'd' }];
    const [opened] = pullLever(stage({ doors: [door({ locked: true })] }), lever).doors;
    expect(playerDoors([opened!])[0]).not.toHaveProperty('relock');
    const locked = normalizeDoor({ ...opened!, open: false, locked: true });
    const unlocked = normalizeDoor({ ...locked, locked: false });
    const again = pullLever(pullLever(stage({ doors: [unlocked] }), lever), lever);
    expect(again.doors[0]!.locked).toBeUndefined();
  });

  it('verriegelt keine Tür, die nie verschlossen war, und lässt Aufgebrochenes stehen', () => {
    const lever: LeverTarget[] = [{ kind: 'door', id: 'd' }];
    const shut = pullLever(stage({ doors: [door({ open: true })] }), lever);
    expect(shut.doors[0]).toEqual(door({}));
    const broken = door({ open: true, broken: true });
    expect(pullLever(stage({ doors: [broken] }), lever).doors[0]).toBe(broken);
  });

  it('schaltet Licht und Region und lässt Unverbundenes in Ruhe', () => {
    const light = { ...LIGHT_PRESETS.torch, id: 'l', x: 0, y: 0, on: true };
    const next = pullLever(
      stage({ lights: [light, { ...light, id: 'l2' }], regions: [region({ effect: 'teleport' })] }),
      [
        { kind: 'light', id: 'l' },
        { kind: 'region', id: 'r' },
        { kind: 'door', id: 'weg' },
      ],
    );
    expect(next.lights.map((l) => l.on)).toEqual([false, true]);
    expect(next.regions[0]!.off).toBe(true);
  });
});

describe('switchRegion', () => {
  it('Falle: scharf oder entschärft, Fallgrube: auf oder zu, sonst: wirkt oder ruht', () => {
    const trap = { ability: 'dex', dc: 10, half: true, damage: '', damageType: null, once: false };
    const armed = region({ effect: 'trap', trap: { ...trap, armed: true } as Region['trap'] });
    expect(switchRegion(armed).trap!.armed).toBe(false);
    const pit = region({ effect: 'opening', visible: false, pit: { ability: 'dex', dc: 10 } });
    expect(switchRegion(pit)).toMatchObject({ visible: true });
    expect(switchRegion(switchRegion(region({})))).toEqual(region({}));
  });

  it('ausgeschaltete Regionen wirken nicht und bleiben Spielern verborgen', () => {
    const off = region({ off: true });
    const path = [
      { x: -50, y: 50 },
      { x: 50, y: 50 },
    ];
    expect(difficultShare([off], path, 50)).toBe(0);
    expect(enteredRegions([{ ...off, effect: 'teleport' }], path, 50)).toEqual([]);
    expect(playerRegions([off])).toEqual([]);
    expect(playerRegions([{ ...off, off: undefined }])).toHaveLength(1);
  });
});

describe('Hebel an Objekten', () => {
  it('wirft doppelte und fremde Ziele hinaus und schreibt IDs um', () => {
    const d: LeverTarget = { kind: 'door', id: 'd' };
    const wrong: LeverTarget = { kind: 'light', id: 'd' };
    expect(liveTargets(stage({ doors: [door({})] }), [d, d, wrong])).toEqual([d]);
    const [moved] = remapLevers([prop({ lever: [d, wrong] })], (kind) =>
      kind === 'door' ? 'neu' : null,
    );
    expect(moved!.lever).toEqual([{ kind: 'door', id: 'neu' }]);
  });

  it('verrät Spielern nur, dass etwas bedienbar ist', () => {
    const lever: LeverTarget[] = [{ kind: 'region', id: 'geheim' }];
    const [shown] = playerProps([prop({ usable: true, lever, altId: 'b' })]);
    expect(shown).toMatchObject({ usable: true, name: '', altId: null });
    expect(shown).not.toHaveProperty('lever');
    // Nicht freigegeben oder ohne Wirkung: kein Hinweis.
    const [closed, idle] = playerProps([prop({ lever }), prop({ usable: true })]);
    expect(closed).not.toHaveProperty('usable');
    expect(closed).not.toHaveProperty('lever');
    expect(idle).not.toHaveProperty('usable');
  });

  it('trifft für Spieler nur Freigegebenes, für die SL alles mit Wirkung', () => {
    const list = [prop({ id: 'a', altId: 'b' }), prop({ id: 'c' })];
    const at = { x: 50, y: 50 };
    expect(usablePropAt(list, at, true)?.id).toBe('a');
    expect(usablePropAt(list, at, false)).toBeNull();
  });
});

describe('canTouch', () => {
  const t = { x: 0, y: 0, size: 1, elevation: 0 };
  it('braucht Nähe und freie Bahn; Dinge direkt auf der Wand zählen', () => {
    expect(canTouch(t, { x: 100, y: 0 }, 50, [])).toBe(true);
    expect(canTouch(t, { x: 101, y: 0 }, 50, [])).toBe(false);
    expect(canTouch(t, { x: 80, y: 0 }, 50, [[60, -50, 60, 50]])).toBe(false);
    expect(canTouch(t, { x: 60, y: 0 }, 50, [[60, -50, 60, 50]])).toBe(true);
  });
});
