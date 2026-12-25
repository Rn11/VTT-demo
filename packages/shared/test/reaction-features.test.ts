import { describe, expect, it } from 'vitest';
import {
  canCut,
  canDeflect,
  cutDice,
  deflectDice,
  deflectable,
  hasUncannyDodge,
  ignoresWords,
  openReactions,
  liveReactions,
  parryBonus,
  partsTotal,
  redirectOf,
  rollDice,
  subtractRoll,
  targetParts,
  type AttackExtra,
  type Character,
  type Combat,
  type Message,
  type ReactionSpell,
  type RollResult,
} from '../src';

const sheet = (values: Character['values'], items: Character['items'] = []) => ({
  templateId: 'dnd5e' as const,
  values,
  items,
});
const total = (n: number): RollResult => rollDice(String(n), Math.random);

describe('Wer welche Reaktion hat', () => {
  it('Unglaubliches Ausweichen ab Schurke 5 oder nach Namen', () => {
    expect(hasUncannyDodge(sheet({ class: 'Schurke 4' }))).toBe(false);
    expect(hasUncannyDodge(sheet({ class: 'Schurke 5' }))).toBe(true);
    expect(hasUncannyDodge(sheet({ features: 'Uncanny Dodge. Halves damage.' }))).toBe(true);
    expect(hasUncannyDodge(sheet({ features: 'kein Unglaubliches Ausweichen' }))).toBe(false);
  });

  it('Mönch ab 3 wehrt ab, um 1W10 + GES + Stufe', () => {
    expect(canDeflect(sheet({ class: 'Mönch 2' }))).toBe(false);
    const monk = sheet({ class: 'Mönch 5', dex: 16 });
    expect(canDeflect(monk)).toBe(true);
    expect(deflectDice(monk)).toBe('1d10+8');
  });

  it('Schneidende Worte: Kolleg des Wissens ab 3 mit übriger Inspiration', () => {
    const uses = (n: number): Character['items'] => [
      {
        kind: 'ability',
        name: 'Bardische Inspiration',
        qty: 1,
        note: '',
        roll: '',
        uses: n,
        usesMax: 3,
      },
    ];
    const lore = { class: 'Barde (Kolleg des Wissens) 5' };
    expect(canCut(sheet(lore, uses(1)))).toBe(true);
    expect(canCut(sheet({ class: 'Barde (Schule des Wissens) 3' }))).toBe(true);
    expect(cutDice(sheet(lore))).toBe('1d8');
    expect(canCut(sheet(lore, uses(0)))).toBe(false);
    expect(canCut(sheet({ class: 'Barde 5' }, uses(1)))).toBe(false);
    expect(canCut(sheet({ class: 'Barde 5', features: 'Schneidende Worte' }))).toBe(true);
  });

  it.each([
    ['Reaktion: Parieren: +2 RK gegen einen Nahkampftreffer.', 2],
    ['Reaction: Parry: +4 AC against one melee attack.', 4],
    ['Biss\nParieren (Reaktion): +3 RK gegen einen Nahkampftreffer', 3],
    [
      'Parieren (Reaktion): Auslöser: Treffer. Antwort: Die Erinnye fügt ihrer RK gegen diesen Angriff 4 hinzu.',
      4,
    ],
    ['Parry (Reaction): Trigger. Response: The gladiator adds 3 to its AC against that attack.', 3],
    ['Parieren: senkt den Schaden um 1W8', null],
    ['Er kann parieren: +2 RK', null],
  ])('Parieren aus „%s“', (features, n) => {
    expect(parryBonus(sheet({ features }))).toBe(n);
  });

  it('gegen Bezauberung Immune hören nur 2014 weg', () => {
    const foe = sheet({ features: 'Immun gegen Zustände: bezaubert, vergiftet.' });
    expect(ignoresWords('2014', foe)).toBe(true);
    expect(ignoresWords('2024', foe)).toBe(false);
    expect(ignoresWords('2014', sheet({ features: 'Tapfer: gegen bezaubert' }))).toBe(false);
  });

  it('Abwehren: 2014 nur Geschosse, 2024 Hieb/Stich/Wucht, ab 13 alles', () => {
    const monk = sheet({ class: 'Mönch 5' });
    const shot = { kind: 'ranged', damageType: 'piercing' } as const;
    const slash = { kind: 'melee', damageType: 'slashing' } as const;
    const fire = { kind: 'ranged', damageType: 'fire' } as const;
    expect(deflectable('2014', monk, shot, false)).toBe(true);
    expect(deflectable('2014', monk, shot, true)).toBe(false);
    expect(deflectable('2014', monk, slash, false)).toBe(false);
    expect(deflectable('2024', monk, slash, false)).toBe(true);
    expect(deflectable('2024', monk, fire, true)).toBe(false);
    expect(deflectable('2024', sheet({ class: 'Mönch 13' }), fire, true)).toBe(true);
  });

  it('Umlenken: Angriff (2014) oder GE-Rettung (2024)', () => {
    const monk = sheet({ class: 'Mönch 5', dex: 16, wis: 14, prof: 3 });
    expect(redirectOf('2014', monk)).toEqual({ attack: '1d20+6', damage: '1d6+3' });
    expect(redirectOf('2024', monk)).toEqual({ dc: 13, damage: '2d8+3' });
  });
});

describe('targetParts', () => {
  const extra = (n: number, damageType: AttackExtra['damageType']): AttackExtra => ({
    feature: 'smite',
    dice: '1d8',
    roll: total(n),
    ...(damageType ? { damageType } : {}),
  });
  const attack = {
    damage: total(7),
    damageType: 'slashing' as const,
    extras: [extra(6, 'radiant')],
  };

  it('ohne Reaktion unverändert', () => {
    expect(targetParts(attack)).toEqual([
      { amount: 7, damageType: 'slashing' },
      { amount: 6, damageType: 'radiant' },
    ]);
  });

  it('Abzug nimmt erst den Grundschaden, dann den Zusatz', () => {
    expect(targetParts(attack, { cut: { less: 9 } })).toEqual([
      { amount: 4, damageType: 'radiant' },
    ]);
    expect(targetParts(attack, { cut: { less: 30 } })).toEqual([]);
  });

  it('die Hälfte rundet die Summe ab, nicht jeden Teil', () => {
    expect(partsTotal(targetParts(attack, { cut: { half: true } }))).toBe(6);
    const odd = { ...attack, extras: [extra(5, 'radiant')] };
    expect(partsTotal(targetParts(odd, { cut: { half: true } }))).toBe(6);
    expect(partsTotal(targetParts(odd, { cut: { less: 3, half: true } }))).toBe(4);
  });
});

it('subtractRoll zieht Würfel ab und zeigt sie', () => {
  const low = subtractRoll(
    rollDice('1d20+5', () => 10),
    rollDice('1d6', () => 4),
  );
  expect(low.total).toBe(11);
  expect(low.expression).toBe('1d20+5-1d6');
});

describe('offene Reaktionen', () => {
  const offers = (['dodge', 'rebuke'] as ReactionSpell[]).map((spell) => ({
    spell,
    tokenId: spell,
    name: 'X',
    owner: null,
    round: 1,
  }));
  const m = { reactions: { offers } } as unknown as Message;
  const combat = { active: true, round: 1, combatants: [] } as unknown as Combat;

  it('Höllischer Tadel hält den Schaden nicht auf, bleibt aber sichtbar', () => {
    expect(openReactions(m, combat)).toEqual(['dodge']);
    expect(liveReactions(m, combat)).toHaveLength(2);
    expect(liveReactions(m, { ...combat, round: 2 })).toEqual([]);
  });
});
