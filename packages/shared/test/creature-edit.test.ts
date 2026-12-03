import { describe, expect, it } from 'vitest';
import {
  CREATURE_ATTACK_FIELD,
  CREATURE_LAYOUT,
  blankCreature,
  blankMonster,
  compendiumDataSchema,
  creatureCoreFields,
  creatureExtraFields,
  creatureQuickRolls,
  getTemplate,
  monsterQuickRolls,
  switchCreatureSystem,
  type CompendiumData,
  type CreatureSystem,
} from '../src';

const SYSTEMS = Object.keys(CREATURE_LAYOUT) as CreatureSystem[];

const dndMonster: CompendiumData = {
  kind: 'monster',
  name: 'Sumpfling',
  nameEn: '',
  meta: '',
  text: 'Lauert im Schilf.',
  roll: '',
  level: null,
  uses: null,
  system: 'dnd5e',
  creature: null,
  assetId: null,
  monster: {
    ...blankMonster('ooze'),
    actions: [{ name: 'Schlag', text: 'Nass.', hit: 3, damage: '1d6+1' }],
  },
};

describe('Kreaturen-Editor', () => {
  it('Layout-Felder gibt es in jeder Bogenvorlage', () => {
    for (const s of SYSTEMS) {
      const keys = new Set(getTemplate(s).sections.flatMap((x) => x.fields.map((f) => f.key)));
      const l = CREATURE_LAYOUT[s];
      for (const k of [...l.core, l.type, l.notes, CREATURE_ATTACK_FIELD])
        expect(keys, `${s}:${k}`).toContain(k);
      expect(creatureCoreFields(s).map((f) => f.key)).toEqual(l.core);
      // Weitere Felder ohne Doppelte und ohne das Angriffsfeld.
      const extra = creatureExtraFields(s).map((f) => f.key);
      expect(extra).not.toContain(CREATURE_ATTACK_FIELD);
      expect(extra.some((k) => l.core.includes(k))).toBe(false);
    }
  });

  it('leere Kreaturen sind gültig', () => {
    for (const s of SYSTEMS) {
      const d = switchCreatureSystem(dndMonster, s);
      expect(d.monster).toBeNull();
      expect(d.creature?.values).toEqual(blankCreature(s).values);
      expect(compendiumDataSchema.safeParse(d).success, s).toBe(true);
    }
  });

  it('Systemwechsel behält Porträt und Angriffe, Wert nur bei gleicher Wurfart', () => {
    const sd = switchCreatureSystem(dndMonster, 'shadowdark');
    expect(sd.creature).toMatchObject({
      portrait: 'ooze',
      attacks: [{ name: 'Schlag', text: 'Nass.', skill: 3, damage: '1d6+1' }],
    });
    const coc = switchCreatureSystem(sd, 'coc7');
    expect(coc.creature?.attacks[0]?.skill).toBeNull();
    const mb = switchCreatureSystem(sd, 'morkborg');
    expect(creatureQuickRolls('morkborg', mb.creature!)).toEqual([
      { label: 'Schlag ⚔', expression: '1d6+1' },
    ]);
    const back = switchCreatureSystem(sd, 'dnd5e');
    expect(back.creature).toBeNull();
    expect(back.monster?.actions[0]).toMatchObject({ name: 'Schlag', hit: 3 });
    // Gegenstände wechseln nur das System.
    expect(
      switchCreatureSystem({ ...dndMonster, kind: 'item', monster: null }, 'coc7'),
    ).toMatchObject({
      system: 'coc7',
      creature: null,
    });
  });

  it('Zusatzwirkung aus dem Editor geht vor dem Text', () => {
    const onHit = { ability: 'dex' as const, dc: 12, half: false, condition: 'prone' as const };
    const m = {
      ...blankMonster(),
      actions: [
        {
          name: 'Rammen',
          text: 'KO-Rettungswurf SG 10 oder vergiftet.',
          hit: 5,
          damage: '1d8',
          onHit,
        },
      ],
    };
    expect(monsterQuickRolls(m)[0]).toEqual({
      label: 'Rammen',
      expression: 'd20+5',
      cost: 'attack',
      onHit,
    });
    const parsed = monsterQuickRolls({
      ...m,
      actions: [{ ...m.actions[0]!, onHit: undefined }],
    })[0];
    expect(parsed?.onHit).toMatchObject({ ability: 'con', dc: 10, condition: 'poisoned' });
  });
});
