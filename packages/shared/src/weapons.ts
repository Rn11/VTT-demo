import { isHealing, isHealPool, withFixedHeal } from './heal';
import { parseDice } from './dice';
import { isSleepPool } from './endings';
import { abilityModifier, signed } from './sheets';
import { SAVE_TEMPLATES, itemSaveDc, spellDc, withEndings } from './save';
import type { Character, ItemSpell, QuickRoll, SheetItem, WeaponAbility } from './types';
import {
  canCastItemSpell,
  itemCasts,
  itemSpellEntry,
  itemSpellLevel,
  itemSpellUse,
  needsAttunement,
} from './item-spells';
import { canUse, itemUse } from './uses';
import { spellRoll } from './upcast';
import { MELEE_REACH, parseAttackRange, reachFromNote, type AttackRange } from './range';
import { castingCost } from './economy';
import { DEFAULT_EDITION, type Edition } from './edition';
import {
  ARCHERY_BONUS,
  DUELING_BONUS,
  greatWeaponDice,
  hasStyle,
  isLightMelee,
  twoHanded,
} from './fighting-styles';
import { OFFHAND_SUFFIX, classLevel, isSecondWind } from './class-features';
import { martialDice, unarmedRolls, usesMartialArts } from './monk';
import { isReady } from './prep-flags';
import { magicValues, spellMagic, weaponMagicBonus } from './magic';
import { isSdScroll, scrollCheck, scrollSpell } from './scrolls';
import { isSdSpell, sdCastExpression, sdSpellDc } from './sd-magic';
import {
  isMbPower,
  MB_DR,
  mbPowerBlock,
  mbTest,
  mbWeaponOf,
  mbWeaponRolls,
  withMbAttacks,
} from './mb-rules';
import { percentWeaponAttack, percentWeaponRolls, withPercentAttacks } from './percentWeapons';

/**
 * Waffenangriffe aus dem Inventar: Angriffswurf W20 + Attributsmodifikator (+ Übungsbonus
 * in D&D 5e), Schaden = Waffenwürfel + Modifikator. Nur Bögen mit Attributsmodifikatoren.
 */

/** Spielsysteme/Vorlagen mit Waffenangriffen und ob der Übungsbonus (`prof`) zählt. */
export const WEAPON_TEMPLATES: Record<string, { prof: boolean }> = {
  dnd5e: { prof: true },
  shadowdark: { prof: false },
};

/** Waffenart aus der Kurzinfo eines Kompendium-Gegenstands (deutsch oder englisch). */
export function weaponAbilityFromMeta(meta: string): WeaponAbility | undefined {
  // Magische Waffen würfeln meist Zusatzschaden (Flammenzunge 2W6 Feuer), keine Waffenwürfel.
  if (/magisch|magic/i.test(meta)) return undefined;
  if (/finesse/i.test(meta)) return 'finesse';
  if (/fernkampf|ranged/i.test(meta)) return 'dex';
  if (/waffe|weapon/i.test(meta)) return 'str';
  return undefined;
}

function num(v: unknown): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

/** Attributsmodifikator; leeres Attribut zählt als 10 (Modifikator 0). */
const mod = (values: Character['values'], key: string): number =>
  abilityModifier(num(values[key]) ?? 10);

export interface WeaponAttack {
  /** Angriffswurf, z. B. `d20+5`. */
  attack: string;
  /** Schadenswurf, z. B. `1d8+3`. */
  damage: string;
  bonus: number;
}

/** Attributsmodifikator, mit dem der Bogen diese Waffe führt. */
export function weaponModifier(
  edition: Edition,
  c: Pick<Character, 'templateId' | 'values'> & { items?: readonly SheetItem[] },
  it: SheetItem,
): number {
  const values = magicValues(c);
  return !it.weapon || it.weapon === 'finesse' || usesMartialArts(edition, c, it)
    ? Math.max(mod(values, 'str'), mod(values, 'dex'))
    : mod(values, it.weapon);
}

/** Angriff einer Waffe auf diesem Bogen; null = keine Waffe, kein gültiger Wurf oder Vorlage ohne Angriffe. */
export function weaponAttack(
  c: Pick<Character, 'templateId' | 'values'> & { items?: readonly SheetItem[] },
  it: SheetItem,
  /** Angriff mit der zweiten Waffe (Bonusaktion) oder beim Spalten: Schaden ohne Attributsbonus. */
  offhand = false,
  /** Ändert nur die Kampfkunst der Mönche. */
  edition: Edition = DEFAULT_EDITION,
  /** Spalten: Auch der Kampfstil mit zwei Waffen bringt den Bonus nicht zurück. */
  cleave = false,
): WeaponAttack | null {
  const tpl = WEAPON_TEMPLATES[c.templateId];
  if (!tpl || it.kind !== 'item' || !it.weapon || !it.roll) return null;
  try {
    if (!parseDice(it.roll).some((t) => t.type === 'dice')) return null;
  } catch {
    return null;
  }
  // Gürtel der Riesenstärke & Co. zählen; +X-Waffen addieren auf Angriff und Schaden.
  const values = magicValues(c);
  const magic = weaponMagicBonus(it);
  const martial = usesMartialArts(edition, c, it);
  const ab = weaponModifier(edition, c, it);
  const ranged = it.weapon === 'dex';
  const archery = ranged && hasStyle(c, 'archery') ? ARCHERY_BONUS : 0;
  const bonus = ab + magic + archery + (tpl.prof ? (num(values['prof']) ?? 0) : 0);
  const both = twoHanded(it);
  const dueling = !ranged && !both && !offhand && hasStyle(c, 'dueling') ? DUELING_BONUS : 0;
  const bare = cleave || (offhand && !hasStyle(c, 'twoWeapon'));
  const abDamage = bare ? Math.min(ab, 0) : ab;
  const m = abDamage + magic + dueling;
  const own = martial ? martialDice(edition, c, it.roll) : it.roll;
  const dice = !ranged && both && hasStyle(c, 'greatWeapon') ? greatWeaponDice(own) : own;
  const damage = m === 0 ? dice : `${dice}${signed(m)}`;
  return { attack: `d20${signed(bonus)}`, damage, bonus };
}

/** Angriffspaare („Langschwert“, „Langschwert ⚔“) aller Waffen im Inventar (ohne Anzahl 0). */
export function weaponQuickRolls(
  c: Pick<Character, 'templateId' | 'values' | 'items'>,
  edition: Edition = DEFAULT_EDITION,
): QuickRoll[] {
  const light =
    c.templateId === 'dnd5e'
      ? c.items.reduce((n, it) => (isLightMelee(it) ? n + it.qty : n), 0)
      : 0;
  return c.items.flatMap((it) => {
    const a = it.qty > 0 ? weaponAttack(c, it, false, edition) : null;
    // Zwei leichte Nahkampfwaffen: Angriff mit der zweiten als Bonusaktion.
    const second = a && light >= 2 && isLightMelee(it) ? weaponAttack(c, it, true, edition) : null;
    const main = a
      ? [
          {
            label: it.name,
            expression: a.attack,
            cost: 'attack' as const,
            ...(it.onHit ? { onHit: it.onHit } : {}),
            ...rangeOf(weaponRange(it)),
            ...useOf(c, it),
          },
          { label: `${it.name} ⚔`, expression: a.damage, ...typeOf(it) },
        ]
      : [];
    if (!second) return main;
    const label = `${it.name}${OFFHAND_SUFFIX}`;
    return [
      ...main,
      {
        label,
        expression: second.attack,
        cost: 'bonus' as const,
        ...(it.onHit ? { onHit: it.onHit } : {}),
        ...rangeOf(weaponRange(it)),
        ...useOf(c, it),
      },
      { label: `${label} ⚔`, expression: second.damage, ...typeOf(it) },
    ];
  });
}

/** Verbrauch (Munition, Ladung, Zauberplatz, Anzahl) eines abgeleiteten Wurfs. */
function useOf(c: Pick<Character, 'templateId' | 'values' | 'items'>, it: SheetItem) {
  const use = itemUse(c, it);
  return use ? { use, usable: canUse(c, it) } : {};
}

/** Hat der Ausdruck echte Würfel (kein fester Wert, kein Text)? */
function hasDice(expr: string): boolean {
  if (!expr.trim()) return false;
  try {
    return parseDice(expr).some((t) => t.type === 'dice');
  } catch {
    return false;
  }
}

/**
 * Weitere Würfe aus dem Inventar (Zauber, Fähigkeiten, Tränke, Waffen anderer Systeme):
 * Zauber mit Rettungswurf tragen den SG des Bogens, Gegenstände ihren eigenen, sonst zählt der Würfelausdruck.
 * Ohne Vorrat (Anzahl/Nutzungen 0) oder mit Waffenangriff (siehe oben) nicht.
 * `only` beschränkt auf einzelne Einträge; das übrige Inventar (magische Boni) wirkt trotzdem mit.
 */
export function itemQuickRolls(
  c: Pick<Character, 'templateId' | 'values' | 'items'>,
  only: readonly SheetItem[] = c.items,
): QuickRoll[] {
  return only.flatMap((it): QuickRoll[] => {
    if (it.qty <= 0 || it.uses === 0 || weaponAttack(c, it) || !isReady(c, it)) return [];
    if (percentWeaponAttack(c, it) || mbWeaponOf(c, it) || isSecondWind(c, it)) return [];
    if (isMbPower(c, it))
      return [
        {
          label: it.name,
          expression: mbTest(c, 'presence'),
          spellDc: MB_DR,
          power: true,
          usable: mbPowerBlock(c) === null,
        },
      ];
    if (isSdSpell(c, it))
      return [
        {
          label: it.name,
          expression: sdCastExpression(c),
          spellDc: sdSpellDc(it.level!),
          usable: !it.lost,
          ...concOf(it),
        },
      ];
    if (isSdScroll(c, it))
      return [
        {
          label: it.name,
          expression: sdCastExpression(c),
          spellDc: sdSpellDc(scrollSpell(it)!.level),
          ...(scrollSpell(it)!.concentration ? { concentration: true } : {}),
        },
      ];
    const dosed = withFixedHeal(it);
    const dice = hasDice(it.roll);
    const expression = spellRoll(c, dosed);
    if (isSpellAttack(c, it)) return spellAttackRolls(c, it, dice ? expression : '');
    if (it.save && SAVE_TEMPLATES.has(c.templateId))
      return [
        {
          label: it.name,
          expression: dice ? expression : '',
          save: { ...withEndings(it.save, it.note), dc: itemSaveDc(c, it) },
          ...costOf(it),
          ...useOf(c, it),
          ...upcastOf(it),
          ...concOf(it),
          ...typeOf(it),
        },
      ];
    return dice || isHealing(it)
      ? [
          {
            label: it.name,
            expression,
            ...costOf(it),
            ...useOf(c, it),
            ...upcastOf(dosed),
            ...concOf(it),
            ...healOf(it),
            ...sleepOf(it),
            ...typeOf(it),
          },
        ]
      : [];
  });
}

/** Reichweite einer Waffe: aus der Notiz (Kompendium: „Fernkampfwaffe · 24/96 m“), sonst Nahkampf. */
export function weaponRange(it: Pick<SheetItem, 'note' | 'weapon'>): AttackRange | undefined {
  const range = parseAttackRange(it.note);
  if (it.weapon === 'dex') return range;
  if (!range) return { melee: reachFromNote(it.note) ?? MELEE_REACH };
  // „Nahkampfwaffe · weitreichend“: Eigenschaft ohne Zahl.
  const reach = range.melee === MELEE_REACH ? reachFromNote(it.note) : undefined;
  return reach === undefined ? range : { ...range, melee: reach };
}

const rangeOf = (range: AttackRange | undefined): Pick<QuickRoll, 'range'> =>
  range ? { range } : {};

const SPELL_ATTACK = /zauberangriff|spell attack/i;

/** Zauber mit Angriffswurf (Notiz nennt „Zauberangriff“), nur Systeme mit Zauber-SG (D&D 5e). */
export function isSpellAttack(
  c: Pick<Character, 'templateId'>,
  it: Pick<SheetItem, 'kind' | 'level' | 'save' | 'note'>,
): boolean {
  return (
    it.kind === 'ability' &&
    it.level !== undefined &&
    !it.save &&
    SAVE_TEMPLATES.has(c.templateId) &&
    SPELL_ATTACK.test(it.note)
  );
}

/** Verborgener Bogenwert: Zauberangriff eines Monsters, der nicht zu seinem Zauber-SG passt. */
export const SPELL_ATTACK_KEY = 'spellAttack';

/** Zauberangriff = Zauber-SG − 8 (Übung + Zaubermodifikator); magische Zuschläge zählen getrennt. */
export function spellAttackBonus(c: Parameters<typeof spellDc>[0]): number {
  const magic = spellMagic(c);
  return (num(c.values[SPELL_ATTACK_KEY]) ?? spellDc(c) - magic.dc - 8) + magic.attack;
}

/** Zauberangriff als Paar („Feuerpfeil“ W20 + Bonus, „Feuerpfeil ⚔“ Schaden); ohne Würfel nur der Angriff. */
function spellAttackRolls(
  c: Pick<Character, 'templateId' | 'values' | 'items'>,
  it: SheetItem,
  damage: string,
): QuickRoll[] {
  return [
    {
      label: it.name,
      expression: `d20${signed(spellAttackBonus(c))}`,
      cost: castingCost(it.note),
      ...(it.onHit ? { onHit: it.onHit } : {}),
      ...rangeOf(parseAttackRange(it.note)),
      ...useOf(c, it),
      ...concOf(it),
    },
    ...(damage
      ? [{ label: `${it.name} ⚔`, expression: damage, ...upcastOf(it), ...typeOf(it) }]
      : []),
  ];
}

/**
 * Würfe eines Zaubers aus einem Gegenstand (Angriff mit Schaden, Rettungswurf oder nur Würfel);
 * leer = nichts zu würfeln. `level` legt den Grad fest, sonst sind alle bezahlbaren wählbar.
 */
export function itemSpellRolls(
  c: Pick<Character, 'templateId' | 'values' | 'items'>,
  it: SheetItem,
  s: ItemSpell,
  level?: number,
): QuickRoll[] {
  const entry = withFixedHeal(itemSpellEntry(it, s));
  const at = level ?? itemSpellLevel(s);
  const casts = itemCasts(it, s).filter((x) => level === undefined || x.level === level);
  const dice = hasDice(s.roll) || isHealing(entry) ? spellRoll(c, entry, at) : '';
  const cast = {
    cost: castingCost(s.note),
    use: itemSpellUse(it, s, at),
    usable: canCastItemSpell(it, s) && casts.length > 0,
    ...(at >= 1 ? { casts } : {}),
    ...concOf(entry),
  };
  const damage = { expression: dice, ...upcastOf(entry), ...typeOf(entry) };
  if (s.attack !== undefined) {
    const bonus = s.attack === 'own' ? spellAttackBonus(c) : s.attack;
    return [
      {
        label: entry.name,
        expression: `d20${signed(bonus)}`,
        ...rangeOf(parseAttackRange(s.note)),
        ...cast,
      },
      ...(dice ? [{ label: `${entry.name} ⚔`, ...damage }] : []),
    ];
  }
  if (entry.save)
    return [
      {
        label: entry.name,
        ...damage,
        save: { ...entry.save, dc: itemSaveDc(c, entry) },
        ...cast,
      },
    ];
  return dice
    ? [{ label: entry.name, ...damage, ...cast, ...healOf(entry), ...sleepOf(entry) }]
    : [];
}

/** Schnellwürfe aller Zauber in vorhandenen, eingestimmten Gegenständen (D&D 5e). */
function itemSpellQuickRolls(
  edition: Edition,
  c: Pick<Character, 'templateId' | 'values' | 'items'> & Partial<Pick<Character, 'ownerPlayerId'>>,
): QuickRoll[] {
  if (!SAVE_TEMPLATES.has(c.templateId)) return [];
  return c.items.flatMap((it) => {
    if (it.qty <= 0 || needsAttunement(it)) return [];
    const rolls = (it.spells ?? []).flatMap((s) => itemSpellRolls(c, it, s));
    const check = scrollCheck(edition, c, it);
    if (!check || !rolls[0]) return rolls;
    // Gleicher Name wie der Zauber: Ein Makro liest erst und wirkt beim nächsten Mal.
    const { expression, dc } = check;
    return [
      {
        label: rolls[0].label,
        expression,
        spellDc: dc,
        scroll: { item: it.name, spell: check.spell.name },
      },
    ];
  });
}

/** Zauber ab Grad 1 mit Skalierung: Würfel je höherem Platz (Knopf wählt den Grad). */
const upcastOf = (it: SheetItem): Pick<QuickRoll, 'scale'> =>
  it.scale && (it.level ?? 0) >= 1 && (hasDice(it.roll) || isHealing(it))
    ? { scale: it.scale }
    : {};

/** Schadensart des Eintrags. */
const typeOf = (it: SheetItem): Pick<QuickRoll, 'damageType'> =>
  it.damageType ? { damageType: it.damageType } : {};

/** Zauber (mit Grad): Wirkzeit aus der Kurzinfo; sonstige Gegenstände zählen nicht. */
const costOf = (it: SheetItem): Pick<QuickRoll, 'cost'> =>
  it.kind === 'ability' && it.level !== undefined ? { cost: castingCost(it.note) } : {};

/** Heilender Zauber oder Trank: Der Wurf merkt sich seine Ziele. */
const healOf = (it: Parameters<typeof isHealing>[0]): Pick<QuickRoll, 'heal' | 'healPool'> => {
  if (!isHealing(it)) return {};
  return { heal: true, ...(isHealPool(it.note) ? { healPool: true } : {}) };
};

/** Schlaf nach TP: Der Wurf braucht Ziele. */
const sleepOf = (it: Parameters<typeof isSleepPool>[0]): Pick<QuickRoll, 'sleep'> =>
  isSleepPool(it) ? { sleep: true } : {};

/** Konzentrationszauber (nur Fähigkeiten). */
const concOf = (it: SheetItem): Pick<QuickRoll, 'concentration'> =>
  it.kind === 'ability' && it.concentration ? { concentration: true } : {};

/**
 * Schnellwürfe eines Bogens: erst Waffenangriffe, dann übrige Inventarwürfe, dann eigene.
 * Abgeleitete Würfe mit gleichem Namen wie ein eigener Schnellwurf entfallen (kein Doppel).
 */
export function characterQuickRolls(
  c: Pick<Character, 'templateId' | 'values' | 'items' | 'quickRolls'> &
    Partial<Pick<Character, 'ownerPlayerId'>>,
  /** Wirkt auf die Kampfkunst der Mönche und die Probe an Schriftrollen. */
  edition: Edition = DEFAULT_EDITION,
): QuickRoll[] {
  const own = c.quickRolls.map((q) => ({
    ...q,
    // Monster („Heilende Berührung“) haben nur den Namen des Wurfs.
    ...healOf({
      name: q.label,
      roll: q.expression,
      ...(q.save ? { save: q.save } : {}),
      ...(q.damageType ? { damageType: q.damageType } : {}),
    }),
  }));
  const quick = withMbAttacks(c, withPercentAttacks(c.templateId, own));
  // Der Schlag ist die Waffe des Mönchs; bei allen anderen steht er ganz hinten.
  const fists = unarmedRolls(edition, c);
  const monk = classLevel(c, 'monk') > 0;
  const derived = [
    ...weaponQuickRolls(c, edition),
    ...(monk ? fists : []),
    ...percentWeaponRolls(c),
    ...mbWeaponRolls(c, (it) => useOf(c, it)),
    ...itemQuickRolls(c),
    ...itemSpellQuickRolls(edition, c),
  ];
  const taken = new Set(quick.map((q) => q.label));
  const fresh = (q: QuickRoll) => !taken.has(q.label.replace(/ ⚔$/, ''));
  return [...derived.filter(fresh), ...quick, ...(monk ? [] : fists.filter(fresh))];
}
