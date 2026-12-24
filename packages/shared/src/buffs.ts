import type { SaveAbility } from './save';

/**
 * Zauber mit Dauerwirkung (D&D 5e): Segnen, Verderben, Hast, Schild des Glaubens, Verlangsamen,
 * Mal des Jägers, Verhexen. Der Server hängt sie als `TokenBuff` an die Ziel-Figuren, rechnet sie
 * in Angriff, RK, Rettungswürfe, Bewegung und Aktionen ein und zählt die Runden zu Beginn des
 * Wirker-Zugs herunter. Konzentrationszauber enden mit der Konzentration; `free` (Federfall) nicht.
 */

export const BUFF_KEYS = [
  'bless',
  'bane',
  'haste',
  'shieldOfFaith',
  'slow',
  'huntersMark',
  'hex',
  'featherFall',
] as const;
export type BuffKey = (typeof BUFF_KEYS)[number];

/** Wirkung an einer Figur. Spieler sehen `caster` nie und verdeckte Wirkungen gar nicht. */
export interface TokenBuff {
  key: BuffKey;
  /** Verbleibende Runden (zählen zu Beginn des Wirker-Zugs herunter). */
  rounds: number;
  /** Bogen- bzw. Figuren-ID des Wirkers (Konzentration); null = unbekannt. */
  caster: string | null;
  /** Verdeckt gewirkt: nur die SL sieht die Wirkung. */
  hidden?: boolean;
}

export interface BuffDef {
  /** Dauer in Runden (1 Minute = 10). */
  rounds: number;
  /** Grad des Zaubers (für mehr Ziele bei höherem Platz). */
  level: number;
  /** Höchstzahl Ziele auf dem Grundgrad. */
  targets: number;
  /** Zusätzliche Ziele je höherem Grad. */
  targetsPerLevel: number;
  /** Ziele dürfen einen Rettungswurf ablegen (Wirkung nur bei Misserfolg). */
  save?: SaveAbility;
  /** Feind-Markierung: Zusatzschaden bei Treffern des Wirkers. */
  mark?: string;
  /** Wirkzeit Bonusaktion (sonst Aktion). */
  bonus?: boolean;
  /** Wirkzeit Reaktion (sonst Aktion). */
  reaction?: boolean;
  /** Ohne Konzentration: Ablauf und Ende betreffen nur diese Wirkung. */
  free?: boolean;
  /** Symbol am Token. */
  icon: string;
  /** Erkennung am Zaubernamen (deutsch/englisch). */
  name: RegExp;
}

export const BUFFS: Readonly<Record<BuffKey, BuffDef>> = {
  bless: {
    rounds: 10,
    level: 1,
    targets: 3,
    targetsPerLevel: 1,
    icon: '✨',
    name: /^(segnen|segen|bless)$/,
  },
  bane: {
    rounds: 10,
    level: 1,
    targets: 3,
    targetsPerLevel: 1,
    save: 'cha',
    icon: '🥀',
    name: /^(verderben|fluch|bane)$/,
  },
  haste: {
    rounds: 10,
    level: 3,
    targets: 1,
    targetsPerLevel: 0,
    icon: '⚡',
    name: /^(hast|haste)$/,
  },
  shieldOfFaith: {
    rounds: 100,
    level: 1,
    targets: 1,
    targetsPerLevel: 0,
    bonus: true,
    icon: '🔰',
    name: /^(schild des glaubens|glaubensschild|shield of faith)$/,
  },
  slow: {
    rounds: 10,
    level: 3,
    targets: 6,
    targetsPerLevel: 0,
    save: 'wis',
    icon: '🐌',
    name: /^(verlangsamen|verlangsamung|slow)$/,
  },
  huntersMark: {
    rounds: 600,
    level: 1,
    targets: 1,
    targetsPerLevel: 0,
    mark: '1d6',
    bonus: true,
    icon: '🎯',
    name: /^(mal des jägers|jägermal|jagdbeute|zeichen des jägers|hunter'?s mark)$/,
  },
  hex: {
    rounds: 600,
    level: 1,
    targets: 1,
    targetsPerLevel: 0,
    mark: '1d6',
    bonus: true,
    icon: '🔮',
    name: /^(verhexen|hexenfluch|verwünschung|hex)$/,
  },
  featherFall: {
    rounds: 10,
    level: 1,
    targets: 5,
    targetsPerLevel: 0,
    reaction: true,
    free: true,
    icon: '🪶',
    name: /^(federfall|feather fall)$/,
  },
};

/** Bonus/Malus auf Angriffe und Rettungswürfe (Segnen/Verderben). */
const ROLL_DIE = '1d4';
/** RK-Änderung durch Hast, Schild des Glaubens, Verlangsamen. */
const AC_CHANGE: Partial<Record<BuffKey, number>> = { haste: 2, shieldOfFaith: 2, slow: -2 };
/** Verlangsamen: Malus auf GE-Rettungswürfe. */
const SLOW_DEX_SAVE = 2;

/** Zaubername ohne Grad-Zusatz („Segnen (Grad 2)“ → „segnen“). */
export function spellBaseName(name: string): string {
  return name
    .replace(/\(.*?\)/g, '')
    .trim()
    .toLowerCase()
    .replace(/[’`]/g, "'");
}

/** Dauerwirkung zu einem Zaubernamen, sonst null. */
export function buffForSpell(name: string): BuffKey | null {
  const n = spellBaseName(name);
  return BUFF_KEYS.find((k) => BUFFS[k].name.test(n)) ?? null;
}

/** Höchstzahl Ziele beim Wirken mit Platz `slot` (fehlt = Grundgrad). */
export function buffMaxTargets(key: BuffKey, slot?: number | null): number {
  const d = BUFFS[key];
  const extra = slot && slot > d.level ? (slot - d.level) * d.targetsPerLevel : 0;
  return d.targets + extra;
}

const has = (buffs: readonly TokenBuff[] | undefined, key: BuffKey) =>
  Boolean(buffs?.some((b) => b.key === key));

/** Ausdruck-Zusatz für Angriffs- und Rettungswürfe („+1d4“, „-1d4“, beides oder leer). */
export function buffRollTerm(buffs: readonly TokenBuff[] | undefined): string {
  return (has(buffs, 'bless') ? `+${ROLL_DIE}` : '') + (has(buffs, 'bane') ? `-${ROLL_DIE}` : '');
}

/** Rettungswurf-Zusatz je Attribut (Segnen/Verderben, Verlangsamen bei GE). */
export function buffSaveTerm(
  buffs: readonly TokenBuff[] | undefined,
  ability: SaveAbility,
): string {
  const slow = ability === 'dex' && has(buffs, 'slow') ? `-${SLOW_DEX_SAVE}` : '';
  return buffRollTerm(buffs) + slow;
}

/** Hast: Vorteil auf GE-Rettungswürfe. */
export function buffSaveAdvantage(
  buffs: readonly TokenBuff[] | undefined,
  ability: SaveAbility,
): boolean {
  return ability === 'dex' && has(buffs, 'haste');
}

/** RK-Änderung durch Wirkungen (je Art nur einmal). */
export function buffAc(buffs: readonly TokenBuff[] | undefined): number {
  const keys = new Set(buffs?.map((b) => b.key));
  return [...keys].reduce((sum, k) => sum + (AC_CHANGE[k] ?? 0), 0);
}

/** Bewegungsfaktor: Hast verdoppelt, Verlangsamen halbiert. */
export function buffSpeedFactor(buffs: readonly TokenBuff[] | undefined): number {
  return (has(buffs, 'haste') ? 2 : 1) * (has(buffs, 'slow') ? 0.5 : 1);
}

/** Zusatzschaden des Angreifers `caster` gegen ein markiertes Ziel („+1d6“ je Markierung). */
export function buffMarkTerm(buffs: readonly TokenBuff[] | undefined, caster: string): string {
  return (buffs ?? [])
    .filter((b) => b.caster === caster && BUFFS[b.key].mark)
    .map((b) => `+${BUFFS[b.key].mark}`)
    .join('');
}

/** Aktionsökonomie: Hast gibt eine Zusatzaktion, Verlangsamen nimmt Reaktion bzw. Aktion+Bonus. */
export interface BuffEconomy {
  extraAction: boolean;
  slowed: boolean;
}

export function buffEconomy(buffs: readonly TokenBuff[] | undefined): BuffEconomy {
  return { extraAction: has(buffs, 'haste'), slowed: has(buffs, 'slow') };
}

/** Eine Wirkung je Art und Wirker: neu gewirkt ersetzt sie die alte. */
export function withBuff(list: readonly TokenBuff[] | undefined, b: TokenBuff): TokenBuff[] {
  return [...(list ?? []).filter((x) => !(x.key === b.key && x.caster === b.caster)), b];
}

/** Wirkungen eines Wirkers um eine Runde verkürzen; `expired` = eine mit Konzentration lief ab. */
export function tickBuffList(
  list: readonly TokenBuff[],
  caster: string,
): { buffs: TokenBuff[]; expired: boolean } {
  let expired = false;
  const buffs = list.flatMap((b) => {
    if (b.caster !== caster) return [b];
    const rounds = b.rounds - 1;
    if (rounds > 0) return [{ ...b, rounds }];
    expired ||= !BUFFS[b.key].free;
    return [];
  });
  return { buffs, expired };
}
