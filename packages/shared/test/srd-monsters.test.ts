import { describe, expect, it } from 'vitest';
import {
  BUILTIN_ENTRIES,
  CREATURE_KINDS,
  CR_STEPS,
  SRD_ENTRIES,
  SHEET_TEMPLATES,
  builtinEntry,
  crValue,
  creatureKind,
  legendaryInfo,
  localizeEntry,
  matchesMonsterFilter,
  monsterQuickRolls,
  monsterSheetValues,
  monsterSize,
  multiattackPlan,
  nameRank,
  type CompendiumEntry,
} from '../src';

const monsters = SRD_ENTRIES.filter((e) => e.monster);
const entry = (id: string): CompendiumEntry => builtinEntry(id)!;
const rolls = (id: string) => monsterQuickRolls(entry(id).monster!);
const onHit = (id: string, label: string) =>
  rolls(id).find((q) => q.onHit && q.label.includes(label))?.onHit;
const statValues = (e: CompendiumEntry) => monsterSheetValues(e.monster!, 'HG');
const plan = (e: CompendiumEntry) => {
  const labels = monsterQuickRolls(e.monster!)
    .filter((q) => q.label.includes('⚔'))
    .map((q) => q.label);
  return multiattackPlan(statValues(e), labels);
};

describe('SRD-Monster', () => {
  it('enthält alle Stufen bis HG 10 und häufige darüber', () => {
    expect(monsters.length).toBe(303);
    const crs = new Set(monsters.map((e) => e.monster!.cr));
    for (const cr of CR_STEPS.filter((c) => crValue(c) <= 10)) expect(crs, cr).toContain(cr);
    expect(new Set(monsters.map((e) => e.name)).size).toBe(monsters.length);
    expect(new Set(monsters.map((e) => e.nameEn)).size).toBe(monsters.length);
  });

  it('nutzt nur Felder des D&D-Bogens', () => {
    const keys = new Set(
      SHEET_TEMPLATES.find((t) => t.id === 'dnd5e')!.sections.flatMap((s) =>
        s.fields.map((f) => f.key),
      ),
    );
    for (const e of monsters)
      for (const key of Object.keys(e.monster!.bonuses ?? {}))
        expect(keys, `${e.id} ${key}`).toContain(key);
  });

  it('wirkt deutsch und englisch gleich', () => {
    for (const e of monsters) {
      const en = localizeEntry(e, 'en');
      const effects = (x: CompendiumEntry) =>
        monsterQuickRolls(x.monster!).map(({ label: _l, ...rest }) => rest);
      expect.soft(effects(en), e.id).toEqual(effects(e));
      expect.soft(plan(en).length, e.id).toBe(plan(e).length);
      expect.soft(monsterSize(en.monster!.type), e.id).toBe(monsterSize(e.monster!.type));
      expect.soft(creatureKind(e.monster!.type), e.id).not.toBeNull();
      expect.soft(creatureKind(en.monster!.type), e.id).toBe(creatureKind(e.monster!.type));
    }
  });

  it('liest Zusatzwirkungen, Odem und Mehrfachangriff', () => {
    expect(onHit('srd-m-ghast', 'Klauen')).toMatchObject({
      ability: 'con',
      dc: 10,
      condition: 'paralyzed',
      repeat: true,
    });
    expect(onHit('srd-m-giant-spider', 'Biss')).toMatchObject({ damage: '2d8', half: true });
    expect(plan(entry('srd-m-young-white-dragon'))).toHaveLength(3);
    expect(
      rolls('srd-m-young-white-dragon').find((q) => q.label.includes('Aufladung 5–6'))?.save,
    ).toMatchObject({ ability: 'con', dc: 15, half: true });
    expect(legendaryInfo(statValues(entry('srd-m-lich')))?.actions).toBe(3);
  });

  it('würfelt Zusatzschaden („plus 7 (2W6) Feuer“) mit', () => {
    for (const e of monsters)
      for (const a of e.monster!.actions) {
        const plus = /plus \d+ \((\d+)W(\d+)/.exec(a.text);
        if (plus) expect.soft(a.damage, `${e.id} ${a.name}`).toContain(`+${plus[1]}d${plus[2]}`);
      }
    expect(rolls('srd-m-ancient-red-dragon')[1]!.expression).toBe('2d10+10+4d6');
    expect(rolls('srd-m-flying-snake')[1]!.expression).toBe('1+3d4');
  });
});

describe('Filter nach Art und HG', () => {
  const ids = (f: Parameters<typeof matchesMonsterFilter>[1]) =>
    monsters.filter((e) => matchesMonsterFilter(e, f));

  it('jede Art kommt vor', () => {
    for (const kind of CREATURE_KINDS) expect(ids({ kind }).length, kind).toBeGreaterThan(0);
  });

  it('grenzt den HG ein und trennt 1 von 1/4 und 10', () => {
    const one = ids({ crMin: '1', crMax: '1' });
    expect(new Set(one.map((e) => e.monster!.cr))).toEqual(new Set(['1']));
    const zero = ids({ crMax: '0' });
    expect(zero.length).toBeGreaterThan(0);
    expect(zero.every((e) => e.monster!.cr === '0')).toBe(true);
    const dragons = ids({ kind: 'dragon', crMin: '13' }).map((e) => e.id);
    expect(dragons).toContain('srd-m-ancient-red-dragon');
    expect(dragons).not.toContain('srd-m-balor');
  });

  it('stellt Treffer im Namen nach vorn', () => {
    expect(nameRank('Lich', 'lich')).toBe(0);
    expect(nameRank('Uralter Roter Drache', 'dra')).toBe(1);
    expect(nameRank('Irrlicht', 'lich')).toBe(2);
    expect(nameRank('Irrlicht', '')).toBe(0);
  });

  it('beachtet Untertypen in Klammern nicht', () => {
    expect(creatureKind('Medium humanoid (dragonborn)')).toBe('humanoid');
  });

  it('TP passen zu Trefferwürfeln und Konstitution', () => {
    for (const { id, monster } of monsters) {
      const [, n, sides, bonus] = /^(\d+)[dW](\d+)([+-]\d+)?$/.exec(monster!.hitDice)!;
      const mean = Math.floor((Number(n) * (Number(sides) + 1)) / 2) + Number(bonus ?? 0);
      expect.soft(monster!.hp, id).toBe(Math.max(1, mean));
    }
  });

  it('blendet Kreaturen ohne HG nur bei aktivem Filter aus', () => {
    const creature = BUILTIN_ENTRIES.find((e) => e.creature)!;
    expect(matchesMonsterFilter(creature, {})).toBe(true);
    expect(matchesMonsterFilter(creature, { crMin: '0' })).toBe(false);
  });
});
