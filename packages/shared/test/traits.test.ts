import { describe, expect, it } from 'vitest';
import {
  applyAdvantage,
  evades,
  findTrait,
  hasTrait,
  luckyExpression,
  regenerationOf,
  rerollD20,
  rerollExpression,
  rollDice,
  saveTraits,
  spendRelentless,
  stripMonsterState,
  sunlightHampers,
  targetDamage,
  type Character,
  type Combatant,
  type SaveThreat,
  type SheetItem,
} from '../src';

const sheet = (features: string, cls = '', items: SheetItem[] = []) =>
  ({ templateId: 'dnd5e', values: { features, class: cls }, items }) satisfies Pick<
    Character,
    'templateId' | 'values' | 'items'
  >;
const entry = (name: string, uses: number | null = 1, note = ''): SheetItem => ({
  kind: 'ability',
  name,
  qty: 1,
  note,
  roll: '',
  uses,
  usesMax: uses === null ? null : 1,
});
const vs = (features: string, threat: SaveThreat, edition: '2014' | '2024' = '2014') =>
  saveTraits(edition, sheet(features), threat, []);

describe('Merkmale erkennen', () => {
  it('liest „Name: Text“, Aufzählungen und Einträge im Bogen', () => {
    expect(findTrait(sheet('Magieresistenz: Vorteil gegen Zauber.'), 'magicResistance')).toEqual({
      name: 'Magieresistenz',
      text: 'Vorteil gegen Zauber.',
    });
    expect(hasTrait(sheet('Mönch 7: Entrinnen, Geistesruhe'), 'evasion')).toBe(true);
    expect(hasTrait(sheet('Dunkelsicht\nTapfer\nGlückspilz'), 'brave')).toBe(true);
    expect(hasTrait(sheet('**Pack Tactics.** The wolf has …'), 'packTactics')).toBe(true);
    expect(hasTrait(sheet('', '', [entry('Durchhaltevermögen')]), 'relentless')).toBe(true);
  });

  it('verwechselt Ähnliches nicht', () => {
    expect(hasTrait(sheet('Unerbittlicher Kampfrausch'), 'relentless')).toBe(false);
    expect(hasTrait(sheet('Mächtige Magieresistenz: …'), 'magicResistance')).toBe(false);
    expect(hasTrait(sheet('Greater Magic Resistance. …'), 'magicResistance')).toBe(false);
    expect(hasTrait(sheet('Gebiss: Der tapfere Wolf nutzt Rudeltaktik.'), 'packTactics')).toBe(
      false,
    );
    expect(hasTrait(sheet('Lucky: You have 3 luck points.'), 'halflingLuck')).toBe(false);
  });

  it('nur in D&D-Bögen; Klassenstufe genügt', () => {
    const cthulhu = { templateId: 'coc7', values: { features: 'Glück' } };
    expect(hasTrait(cthulhu, 'halflingLuck')).toBe(false);
    expect(hasTrait(sheet('', 'Barbar 2'), 'dangerSense')).toBe(true);
    expect(hasTrait(sheet('', 'Barbar 1'), 'dangerSense')).toBe(false);
    expect(hasTrait(sheet('', 'Schurke 7'), 'evasion')).toBe(true);
    expect(hasTrait(sheet('', 'Mönch 6'), 'evasion')).toBe(false);
  });
});

describe('Vorteil auf Rettungswürfe', () => {
  it('Magieresistenz nur gegen Magie', () => {
    expect(vs('Magieresistenz: …', { ability: 'wis', magic: true })).toEqual(['magicResistance']);
    expect(vs('Magieresistenz: …', { ability: 'wis' })).toEqual([]);
  });

  it('Völker: Bezauberung, Furcht, Gift nach Regelstand', () => {
    expect(vs('Feenblut', { ability: 'wis', condition: 'charmed' })).toEqual(['feyAncestry']);
    expect(vs('Tapferkeit', { ability: 'wis', condition: 'frightened' })).toEqual(['brave']);
    const dwarf = 'Zwergische Unverwüstlichkeit';
    const cloud: SaveThreat = { ability: 'con', damageType: 'poison' };
    expect(vs(dwarf, cloud)).toEqual(['dwarvenResilience']);
    expect(vs(dwarf, cloud, '2024')).toEqual([]);
    expect(vs(dwarf, { ability: 'con', condition: 'poisoned' }, '2024')).toHaveLength(1);
  });

  it('Gnomische Gerissenheit: 2014 gegen Magie, 2024 immer', () => {
    const gnome = 'Gnomische Gerissenheit';
    expect(vs(gnome, { ability: 'int' })).toEqual([]);
    expect(vs(gnome, { ability: 'int', magic: true })).toEqual(['gnomeCunning']);
    expect(vs(gnome, { ability: 'int' }, '2024')).toEqual(['gnomeCunning']);
    expect(vs(gnome, { ability: 'dex', magic: true }, '2024')).toEqual([]);
  });

  it('Gefahrengespür: GE, nicht kampfunfähig; 2014 auch nicht blind', () => {
    const at = (edition: '2014' | '2024', ...c: ('blinded' | 'stunned')[]) =>
      saveTraits(edition, sheet('', 'Barbar 5'), { ability: 'dex' }, c).length;
    expect(at('2014')).toBe(1);
    expect(at('2014', 'blinded')).toBe(0);
    expect(at('2024', 'blinded')).toBe(1);
    expect(at('2024', 'stunned')).toBe(0);
  });

  it('Monster: Duergar, zwei Köpfe, Trittsicher', () => {
    expect(vs('Duergar Resilience. …', { ability: 'con', condition: 'paralyzed' })).toHaveLength(1);
    expect(vs('Zwei Köpfe: …', { ability: 'con', condition: 'stunned' })).toHaveLength(1);
    expect(vs('Trittsicher: …', { ability: 'str', condition: 'prone' })).toHaveLength(1);
    expect(vs('Trittsicher: …', { ability: 'con', condition: 'prone' })).toEqual([]);
  });
});

describe('Entrinnen', () => {
  const x = (outcome: 'success' | 'fail' | 'pending', evasion = true) =>
    targetDamage(25, { half: true }, { outcome, ...(evasion ? { evasion: 'open' as const } : {}) });
  it('nichts bei Erfolg, halb bei Misserfolg', () => {
    expect([x('success'), x('fail'), x('pending')]).toEqual([0, 12, null]);
    expect([x('success', false), x('fail', false)]).toEqual([12, 25]);
    expect(targetDamage(25, { half: false }, { outcome: 'fail', evasion: 'open' })).toBe(25);
  });
  it('2024 nicht, solange kampfunfähig', () => {
    expect(evades('2014', sheet('Entrinnen'), ['paralyzed'])).toBe(true);
    expect(evades('2024', sheet('Entrinnen'), ['paralyzed'])).toBe(false);
  });
});

describe('Halblingsglück', () => {
  it('würfelt eine 1 neu, auch mit Vorteil', () => {
    expect(luckyExpression('d20+5')).toBe('d20r1+5');
    expect(luckyExpression('2d20kl1-1d4')).toBe('2d20r1kl1-1d4');
    expect(luckyExpression('1d20r1+2')).toBe('1d20r1+2');
    expect(applyAdvantage(luckyExpression('1d20+2'), 'advantage')).toContain('2d20');
    const human = { ...sheet('Lucky'), values: { features: 'Lucky', species: 'Mensch' } };
    expect(hasTrait(human, 'halflingLuck')).toBe(false);
    const dice = [1, 14];
    expect(rollDice(luckyExpression('1d20+2'), () => dice.shift()!).total).toBe(16);
    const first = rollDice('1d20r1', () => 3);
    const again = [1, 17];
    expect(rerollExpression('2024', first, 'inspiration')).toBe('1d20r1');
    expect(rerollD20('2024', first, 'inspiration', () => again.shift()!)!.total).toBe(17);
  });
});

describe('Sonnenlicht', () => {
  it('welche Würfe leiden, steht im Merkmal', () => {
    const drow = sheet(
      'Empfindlich gegen Sonnenlicht: Im Sonnenlicht Nachteil auf Angriffe und Wahrnehmung per Sicht.',
    );
    expect(sunlightHampers(drow, 'attack')).toBe(true);
    expect(sunlightHampers(drow, 'check', 'perception')).toBe(true);
    expect(sunlightHampers(drow, 'check', 'stealth')).toBe(false);
    expect(sunlightHampers(drow, 'save')).toBe(false);
    const kobold = sheet(
      'Sunlight Sensitivity. While in sunlight, the kobold has Disadvantage on ability checks and attack rolls.',
    );
    expect(sunlightHampers(kobold, 'check', 'stealth')).toBe(true);
    const shadow = sheet(
      'Schwach im Sonnenlicht: Im Sonnenlicht ist der Schatten bei W20-Prüfungen im Nachteil.',
    );
    expect(sunlightHampers(shadow, 'save')).toBe(true);
    const vampire = sheet(
      'Vampirschwächen: Fließendes Wasser: 20 Säure. Sonnenlicht: 20 gleißend zu Zugbeginn, Nachteil auf Angriffe und Attributswürfe.',
    );
    expect(sunlightHampers(vampire, 'attack')).toBe(true);
    expect(sunlightHampers(vampire, 'save')).toBe(false);
    expect(sunlightHampers(sheet('Sunlight Sensitivity'), 'attack')).toBe(true);
    expect(sunlightHampers(sheet('Dunkelsicht'), 'attack')).toBe(false);
  });
});

describe('Durchhaltevermögen und Unerbittlich', () => {
  const hit = { damage: 12, excess: 2, hpMax: 20 };
  it('einmal je langer Rast; der Zähler entsteht beim Einsatz', () => {
    const orc = sheet('Durchhaltevermögen');
    const items = spendRelentless(orc, hit)!;
    expect(items).toEqual([
      expect.objectContaining({ name: 'Durchhaltevermögen', uses: 0, usesMax: 1, refresh: 'long' }),
    ]);
    expect(spendRelentless({ ...orc, items }, hit)).toBeNull();
    expect(orc.items).toEqual([]);
    expect(spendRelentless(sheet('', '', [entry('Relentless Endurance')]), hit)![0]!.uses).toBe(0);
  });
  it('Eber im Wortlaut des Kompendiums: Grenze gilt', () => {
    const boar = sheet(
      'Unerbittlich: Fällt es durch 7 oder weniger Schaden auf 0 TP, bleibt 1 TP.',
    );
    expect(spendRelentless(boar, { damage: 8, excess: 0, hpMax: 11 })).toBeNull();
    expect(spendRelentless(boar, { damage: 7, excess: 0, hpMax: 11 })).not.toBeNull();
  });
  it('nicht, wer auf der Stelle tot wäre', () => {
    expect(spendRelentless(sheet('Durchhaltevermögen'), { ...hit, excess: 20 })).toBeNull();
  });
  it('Eber: nur bis 7 Schaden, je kurzer Rast', () => {
    const boar = sheet(
      'Unerbittlich: Fiele es durch höchstens 7 Schaden auf 0 TP, bleibt 1 TP (1× je Rast).',
    );
    expect(spendRelentless(boar, { damage: 8, excess: 0, hpMax: 11 })).toBeNull();
    expect(spendRelentless(boar, { damage: 7, excess: 0, hpMax: 11 })![0]!.refresh).toBe('short');
    const book = sheet(
      'Relentless (Recharges after a Short or Long Rest). If the boar takes 7 damage or less that would reduce it to 0 hit points, it is reduced to 1 hit point instead.',
    );
    expect(spendRelentless(book, { damage: 8, excess: 0, hpMax: 11 })).toBeNull();
    expect(spendRelentless(book, { damage: 7, excess: 0, hpMax: 11 })![0]!.refresh).toBe('short');
  });
});

describe('Regeneration', () => {
  it('Troll: auch bei 0 TP, Säure und Feuer setzen aus', () => {
    expect(
      regenerationOf(
        sheet(
          'Regeneration: Erhält zu Beginn seines Zuges 10 TP, außer er hat seit seinem letzten Zug Säure- oder Feuerschaden erlitten.',
        ),
      ),
    ).toEqual({ amount: 10, fromZero: true, stops: ['acid', 'fire'], sunlight: false });
  });
  it('Vampir: ab 1 TP, nicht im Sonnenlicht, gleißend setzt aus', () => {
    expect(
      regenerationOf(
        sheet(
          'Regeneration. The vampire regains 20 hit points at the start of its turn if it has at least 1 hit point and isn’t in sunlight or running water. If the vampire takes radiant damage or damage from holy water, this trait doesn’t function.',
        ),
      ),
    ).toEqual({ amount: 20, fromZero: false, stops: ['radiant'], sunlight: true });
  });
  it('ohne Zahl keine; die Marke bleibt bei der SL', () => {
    expect(regenerationOf(sheet('Regeneration'))).toBeNull();
    const c = { id: 'x', regenStop: true } as unknown as Combatant;
    expect(stripMonsterState(c)).toEqual({ id: 'x' });
  });
});
