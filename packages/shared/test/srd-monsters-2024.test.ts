import { describe, expect, it } from 'vitest';
import {
  BUILTIN_ENTRIES,
  SHEET_TEMPLATES,
  creatureKind,
  inEdition,
  legendaryInfo,
  legendaryResistance,
  localizeEntry,
  matchesQuery,
  monsterQuickRolls,
  monsterSchema,
  monsterSheetValues,
  monsterSize,
  multiattackPlan,
  parseSave,
  rechargeMin,
  srdEntry,
  srdKeyOf,
  type CompendiumEntry,
} from '../src';

const all = BUILTIN_ENTRIES.filter((e) => e.monster);
const monsters = all.filter((e) => inEdition(e, '2024'));
const now = (key: string): CompendiumEntry => {
  const e = srdEntry('m', key, '2024');
  if (!e) throw new Error(`fehlt: ${key}`);
  return e;
};
const rolls = (e: CompendiumEntry) => monsterQuickRolls(e.monster!);
const roll = (key: string, label: string) => rolls(now(key)).find((q) => q.label.includes(label));
const actionText = (key: string, name: string) => {
  const { actions, traits } = now(key).monster!;
  const action = [...actions, ...traits].find((a) => a.name.startsWith(name));
  if (!action) throw new Error(`fehlt: ${key} ${name}`);
  return action.text;
};
const values = (e: CompendiumEntry) => monsterSheetValues(e.monster!, 'HG');
const plan = (e: CompendiumEntry) => {
  const labels = rolls(e)
    .filter((q) => !q.label.includes('⚔'))
    .map((q) => q.label);
  return multiattackPlan(values(e), labels).map((l) => labels.indexOf(l));
};

describe('Monster im Regelstand 2024 (SRD 5.2.1)', () => {
  it('sind alle 330 da, der Bestand von 2014 bleibt', () => {
    expect(monsters).toHaveLength(330);
    expect(all.filter((e) => inEdition(e, '2014'))).toHaveLength(303);
    for (const pick of ['id', 'name', 'nameEn'] as const)
      expect(new Set(monsters.map((e) => e[pick])).size, pick).toBe(monsters.length);
  });

  it('halten die Grenzen eigener Einträge und des Bogens ein', () => {
    const keys = new Set(
      SHEET_TEMPLATES.find((t) => t.id === 'dnd5e')!.sections.flatMap((s) =>
        s.fields.map((f) => f.key),
      ),
    );
    for (const e of monsters)
      for (const x of [e, localizeEntry(e, 'en')]) {
        const checked = monsterSchema.safeParse(x.monster);
        expect.soft(checked.error?.issues ?? [], x.id).toEqual([]);
        for (const key of Object.keys(x.monster!.bonuses)) expect.soft(keys, x.id).toContain(key);
      }
  });

  it('wirken deutsch und englisch gleich', () => {
    for (const e of monsters) {
      const en = localizeEntry(e, 'en');
      const effects = (x: CompendiumEntry) => rolls(x).map(({ label: _l, ...rest }) => rest);
      expect.soft(effects(en), e.id).toEqual(effects(e));
      expect.soft(plan(en), e.id).toEqual(plan(e));
      expect.soft(monsterSize(en.monster!.type), e.id).toBe(monsterSize(e.monster!.type));
      expect.soft(creatureKind(e.monster!.type), e.id).not.toBeNull();
      expect.soft(creatureKind(en.monster!.type), e.id).toBe(creatureKind(e.monster!.type));
      const { features: a, ...de } = values(e);
      const { features: b } = values(en);
      const legend = (features: unknown) => ({
        actions: legendaryInfo({ features })?.actions,
        options: legendaryInfo({ features })?.options.length,
        resist: legendaryResistance({ features }),
      });
      expect.soft(legend(b), e.id).toEqual(legend(a));
      for (const sense of ['darkvision', 'blindsight', 'truesight', 'flySpeed'])
        expect.soft(values(en)[sense], `${e.id} ${sense}`).toBe(de[sense]);
    }
  });

  it('haben TP passend zu den Trefferwürfeln und zu jedem Angriff einen Schaden', () => {
    for (const { id, monster } of monsters) {
      const [, n, sides, bonus] = /^(\d+)d(\d+)([+-]\d+)?$/.exec(monster!.hitDice)!;
      const mean = Math.floor((Number(n) * (Number(sides) + 1)) / 2) + Number(bonus ?? 0);
      expect.soft(monster!.hp, id).toBe(Math.max(1, mean));
      for (const a of monster!.actions)
        // Der Tentakel des Seilers packt nur.
        if (a.hit !== null && id !== 'srd24-m-roper') expect.soft(a.damage, id).not.toBe('');
    }
  });

  it('nennen in jeder Rettung mit Schaden den SG und verlieren keine Aufladung', () => {
    for (const e of monsters)
      for (const a of e.monster!.actions) {
        if (a.hit !== null || !a.damage) continue;
        const q = rolls(e).find((x) => x.label === `${a.name} ⚔`);
        expect.soft(q, `${e.id} ${a.name}`).toBeDefined();
        expect.soft(q?.save?.dc, `${e.id} ${a.name}`).toBeGreaterThan(0);
        expect.soft(rechargeMin(q?.label ?? ''), e.id).toBe(rechargeMin(a.name));
      }
  });

  it('lösen nur aus, was schon der erste Misserfolg jedem Ziel bringt', () => {
    const saveOf = (key: string, name: string) => parseSave(actionText(key, name));
    // Zweiter Misserfolg: gelähmt (von Hand) bzw. bewusstlos, dann als Vorstufe gekennzeichnet.
    expect(saveOf('adult-silver-dragon', 'Lähmender Odem')?.condition).toBeUndefined();
    expect(saveOf('adult-brass-dragon', 'Schlafodem')).toMatchObject({
      condition: 'unconscious',
      deepen: true,
      fragile: true,
      shake: true,
    });
    // Bewusstlos nur bei höchstens 20 TP.
    expect(saveOf('incubus', 'Albtraum')?.condition).toBeUndefined();
    expect(saveOf('basilisk', 'Versteinernder Blick')?.condition).toBe('restrained');
  });

  it('stehen auch unter dem alten Namen in der Suche', () => {
    const found = (q: string) => monsters.filter((e) => matchesQuery(e, q)).map((e) => e.id);
    expect(found('Quipper')).toContain('srd24-m-quipper');
    expect(found('Sukkubus/Inkubus')).toEqual(
      expect.arrayContaining(['srd24-m-succubus', 'srd24-m-incubus']),
    );
    expect(found('Käferschwarm')).toEqual(['srd24-m-swarm-of-insects']);
    // Jeder abweichende Name von 2014 führt zum Nachfolger.
    for (const old of all.filter((e) => inEdition(e, '2014'))) {
      const next = srdEntry('m', srdKeyOf(old.id), '2024');
      if (next?.edition !== '2024') continue;
      for (const name of [old.name, old.nameEn]) expect.soft(found(name), name).toContain(next.id);
    }
  });

  it('nehmen beim Mehrfachangriff den Angriff mit vollem Namen', () => {
    const labels = ['Nekrotischer Bogen', 'Nekrotisches Schwert'];
    const features = 'Mehrfachangriff: 2× Nekrotisches Schwert.';
    expect(multiattackPlan({ features }, labels)).toEqual([labels[1], labels[1]]);
  });

  it('haben die Werte des SRD 5.2.1', () => {
    expect(now('goblin').monster).toMatchObject({ ac: 15, hp: 10, cr: '1/4' });
    expect(roll('adult-red-dragon', 'Feuerodem')?.save).toMatchObject({ dc: 21, ability: 'dex' });
  });
});
