import { describe, expect, it } from 'vitest';
import {
  NO_DAMAGE,
  addGrapple,
  monsterQuickRolls,
  parseHitEffect,
  releaseGrapple,
  type Combat,
  type Combatant,
  type CompendiumEntry,
} from '../src/index';
import { SRD_ENTRIES_2014, SRD_ENTRIES_2024, SRD_EN_2024 } from '../src/srd-2024';

const rolls = (id: string) => {
  const all: readonly CompendiumEntry[] = [...SRD_ENTRIES_2014, ...SRD_ENTRIES_2024];
  return monsterQuickRolls(all.find((e) => e.id === id)!.monster!);
};
const effects = (id: string) => rolls(id).flatMap((q) => q.hitEffect ?? []);

describe('Folgen eines Treffers ohne Rettungswurf', () => {
  it('liest umgestoßen, gepackt samt SG und Befristetes aus dem Regelstand 2024', () => {
    expect(effects('srd24-m-wolf')).toEqual([{ conditions: ['prone'], maxSize: 1 }]);
    expect(effects('srd24-m-crocodile')).toEqual([
      { conditions: ['grappled', 'restrained'], maxSize: 1, escapeDc: 12 },
    ]);
    expect(effects('srd24-m-lich')).toEqual([{ conditions: ['paralyzed'], until: 'source' }]);
    expect(effects('srd24-m-giant-vulture')).toEqual([
      { conditions: ['poisoned'], until: 'target' },
    ]);
  });

  it('liest Griffe auch aus dem Regelstand 2014, Rettungswürfe bleiben Zusatzwirkung', () => {
    expect(effects('srd-m-giant-constrictor-snake')).toEqual([
      { conditions: ['grappled', 'restrained'], escapeDc: 16 },
    ]);
    expect(effects('srd-m-wolf')).toEqual([]);
    expect(rolls('srd-m-wolf').some((q) => q.onHit?.condition === 'prone')).toBe(true);
  });

  it('lässt aus, was der Tisch nicht prüfen kann: Anlauf, 0 TP, Wahl des Angreifers', () => {
    for (const id of ['boar', 'warhorse', 'phase-spider', 'rug-of-smothering', 'bugbear-stalker'])
      expect(effects(`srd24-m-${id}`), id).toEqual([]);
  });

  it('liest Deutsch und Englisch gleich', () => {
    for (const e of SRD_ENTRIES_2024) {
      const en = SRD_EN_2024.get(e.id)?.monster?.actions;
      e.monster?.actions.forEach((a, i) => {
        if (a.hit === null || !en?.[i]) return;
        expect(parseHitEffect(en[i][1]), `${e.id}: ${a.name}`).toEqual(parseHitEffect(a.text));
      });
    }
  });

  it('nimmt nichts aus der Folge eines Rettungswurfs', () => {
    expect(
      parseHitEffect('Melee, 5 ft. DC 13 Constitution saving throw. Failure: knocked prone.'),
    ).toBeNull();
  });
});

describe('Aktionen nur mit Rettungswurf', () => {
  it('bekommen einen Schnellwurf ohne Schaden', () => {
    const fear = rolls('srd-m-adult-green-dragon').find((q) => q.label.startsWith('Furcht'))!;
    expect(fear).toMatchObject({
      expression: NO_DAMAGE,
      cost: 'action',
      save: { ability: 'wis', dc: 16, condition: 'frightened' },
    });
    expect(rolls('srd24-m-lion').find((q) => q.label === 'Brüllen')?.save?.dc).toBe(11);
  });
});

describe('Griff mit festem SG', () => {
  const c = (id: string): Combatant => ({ id }) as Combatant;
  const combat = { combatants: [c('a')] } as Combat;

  it('merkt sich SG je Figur und vergisst ihn beim Lösen', () => {
    const one = addGrapple(combat, 'a', 't1', { dc: 14, also: ['restrained'] });
    const two = addGrapple(one, 'a', 't2');
    expect(two.combatants[0]).toMatchObject({
      grapples: ['t1', 't2'],
      holds: { t1: { dc: 14, also: ['restrained'] } },
    });
    const left = releaseGrapple(two, 't1');
    expect(left.combatants[0]).toEqual({ id: 'a', grapples: ['t2'] });
    expect(releaseGrapple(left, 't2').combatants[0]).toEqual({ id: 'a' });
  });
});

describe('Höchstzahl gehaltener Ziele', () => {
  const grip = 'Target grappled (escape DC 14)';
  it.each([
    [`${grip} from one of two pincers.`, 2],
    [`${grip} from both claws.`, 1],
    [`${grip}; one per tentacle, ten tentacles.`, 10],
    ['Ziel wird von einem der vier Tentakel gepackt (Flucht-SG 14).', 4],
    ['Ziel wird von allen acht Tentakeln gepackt (Flucht-SG 14).', 1],
    ['Ziel gepackt (Entkommen SG 11); je Schere eines.', 2],
    [`${grip}. Until this grapple ends, the crocodile can't bite another target.`, 1],
    [`${grip} and restrained while held.`, undefined],
  ])('%s', (text, max) => {
    expect(parseHitEffect(text)?.maxHeld).toBe(max);
  });
});
