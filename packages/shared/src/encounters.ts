import { z } from 'zod';
import { rulesOf, type Edition } from './edition';

/** Aufstellung einer Monstergruppe um ihren Ankerpunkt. */
export const FORMATIONS = ['cluster', 'line', 'circle'] as const;
export type Formation = (typeof FORMATIONS)[number];

/** Gruppe gleicher Monster aus dem Kompendium. */
export interface EncounterGroup {
  /** Kompendium-Eintrag (eingebaut oder eigener). */
  entryId: string;
  count: number;
  /** Ankerpunkt auf der Karte (Kartenpixel). */
  x: number;
  y: number;
  formation: Formation;
  /** Figuren und Kampfeinträge verdeckt setzen. */
  hidden: boolean;
  /** Bild der Figuren (Porträt); null = keins. */
  assetId: string | null;
  /** Verstärkung: kommt erst ab dieser Runde; fehlt = von Anfang an. */
  fromRound?: number;
}

/** Verstärkung, die im laufenden Kampf noch aussteht. Nur die Spielleitung sieht sie. */
export interface Reinforcement {
  id: string;
  /** Runde, zu deren Beginn sie eintrifft. */
  round: number;
  sceneId: string;
  group: EncounterGroup;
  /** Sprache der Figurennamen und Bögen. */
  lang?: 'de' | 'en';
  /** TP aus den Trefferwürfeln statt Durchschnitt. */
  rollHp?: true;
}

/** Späteste Runde für Verstärkung. */
export const MAX_WAVE_ROUND = 20;

export const isWave = (g: Pick<EncounterGroup, 'fromRound'>): boolean => (g.fromRound ?? 1) > 1;

/** Vorbereitete Begegnung einer Szene. Nur die Spielleitung sieht sie. */
export interface Encounter {
  id: string;
  sceneId: string;
  name: string;
  groups: EncounterGroup[];
  updatedAt: number;
}

export const MAX_ENCOUNTERS = 200;
export const MAX_ENCOUNTER_GROUPS = 20;
export const MAX_GROUP_COUNT = 20;
/** Höchstzahl Monster einer Begegnung (entspricht der Grenze von `combat.add`). */
export const MAX_ENCOUNTER_MONSTERS = 50;

/** Monster aller Gruppen zusammen. */
export const encounterMonsterCount = (groups: readonly { count: number }[]): number =>
  groups.reduce((n, g) => n + g.count, 0);

const id = z.string().min(1).max(64);
const name = z.string().trim().min(1).max(80);
const coord = z.number().finite().min(-100_000).max(100_000);

export const encounterGroupSchema = z.object({
  entryId: id,
  count: z.number().int().min(1).max(MAX_GROUP_COUNT),
  x: coord,
  y: coord,
  formation: z.enum(FORMATIONS),
  hidden: z.boolean(),
  assetId: id.nullable(),
  fromRound: z.number().int().min(1).max(MAX_WAVE_ROUND).optional(),
});

/** Gruppen einer Begegnung (höchstens `MAX_ENCOUNTER_MONSTERS` Monster insgesamt). */
export const encounterGroupsSchema = z
  .array(encounterGroupSchema)
  .max(MAX_ENCOUNTER_GROUPS)
  .refine((g) => encounterMonsterCount(g) <= MAX_ENCOUNTER_MONSTERS);

export const encounterMessages = [
  z.object({
    type: z.literal('encounter.create'),
    sceneId: id,
    name,
    groups: encounterGroupsSchema.optional(),
  }),
  z.object({
    type: z.literal('encounter.update'),
    id,
    name: name.optional(),
    groups: encounterGroupsSchema.optional(),
  }),
  z.object({ type: z.literal('encounter.delete'), id }),
  /** Ausstehende Verstärkung sofort holen oder absagen. */
  z.object({
    type: z.literal('encounter.reinforce'),
    id,
    action: z.enum(['now', 'cancel']),
  }),
  /** Figuren setzen, in den Kampf aufnehmen, Initiative würfeln, Kampf beginnen. */
  z.object({
    type: z.literal('encounter.start'),
    id,
    lang: z.enum(['de', 'en']).optional(),
    /** TP aus den Trefferwürfeln statt Durchschnitt. */
    rollHp: z.boolean().optional(),
  }),
  /** Ausgewürfelte Begegnung setzen: Den Platz nahe der Gruppe sucht der Server. */
  z.object({
    type: z.literal('encounter.place'),
    sceneId: id,
    monsters: z
      .array(
        z.object({
          entryId: id,
          count: z.number().int().min(1).max(MAX_ENCOUNTER_MONSTERS),
          assetId: id.nullable(),
        }),
      )
      .min(1)
      .max(MAX_ENCOUNTER_GROUPS)
      .refine((m) => encounterMonsterCount(m) <= MAX_ENCOUNTER_MONSTERS),
    hidden: z.boolean(),
    /** Gleich in den Kampf aufnehmen (beginnt ihn, wenn keiner läuft). */
    fight: z.boolean(),
    /** Von dieser Szene (Überlandkarte) die Gruppe dazustellen und die Zielszene allen zeigen. */
    bringFrom: id.optional(),
    /** Würfelergebnis, aus dem sie stammt: gilt mit dem Setzen als übernommen (Karte nur für die SL). */
    result: z.object({ tableId: id, resultId: id }).optional(),
    lang: z.enum(['de', 'en']).optional(),
    rollHp: z.boolean().optional(),
  }),
] as const;

/**
 * Versatz (in Feldern) der `count` Figuren einer Gruppe um den Anker.
 * cluster: Ringe nach außen; line: abwechselnd rechts/links; circle: Kreis um den Anker.
 */
export function formationOffsets(
  count: number,
  formation: Formation,
): { dx: number; dy: number }[] {
  if (count <= 0) return [];
  if (formation === 'line')
    return Array.from({ length: count }, (_, i) => ({
      dx: i % 2 === 1 ? (i + 1) / 2 : i === 0 ? 0 : -i / 2,
      dy: 0,
    }));
  if (formation === 'circle') {
    if (count === 1) return [{ dx: 0, dy: 0 }];
    // Umfang ≈ ein Feld je Figur, mindestens ein Feld Abstand zur Mitte.
    const r = Math.max(1, count / (2 * Math.PI));
    return Array.from({ length: count }, (_, i) => {
      const a = (2 * Math.PI * i) / count - Math.PI / 2;
      return { dx: round2(r * Math.cos(a)), dy: round2(r * Math.sin(a)) };
    });
  }
  const out: { dx: number; dy: number }[] = [];
  for (let ring = 0; out.length < count; ring++)
    for (let dy = ring === 0 ? 0 : -ring; dy <= ring && out.length < count; dy++)
      for (let dx = ring === 0 ? 0 : -ring; dx <= ring && out.length < count; dx++)
        if (Math.max(Math.abs(dx), Math.abs(dy)) === ring) out.push({ dx, dy });
  return out;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

// --- Schwierigkeit (D&D 5e: Spielleiterhandbuch 2014 bzw. EP-Budget des SRD 5.2.1) ---

/** Erfahrungspunkte je Herausforderungsgrad. */
const CR_XP: Record<string, number> = {
  '0': 10,
  '1/8': 25,
  '1/4': 50,
  '1/2': 100,
  '1': 200,
  '2': 450,
  '3': 700,
  '4': 1100,
  '5': 1800,
  '6': 2300,
  '7': 2900,
  '8': 3900,
  '9': 5000,
  '10': 5900,
  '11': 7200,
  '12': 8400,
  '13': 10000,
  '14': 11500,
  '15': 13000,
  '16': 15000,
  '17': 18000,
  '18': 20000,
  '19': 22000,
  '20': 25000,
  '21': 33000,
  '22': 41000,
  '23': 50000,
  '24': 62000,
  '25': 75000,
  '26': 90000,
  '27': 105000,
  '28': 120000,
  '29': 135000,
  '30': 155000,
};

/** EP eines Herausforderungsgrads („1/4“, „5“); unbekannt = null. */
export function crXp(cr: string): number | null {
  return CR_XP[cr.trim().replace(/\s/g, '')] ?? null;
}

/** EP-Schwellen je Charakterstufe 1–20: leicht, mittel, schwer, tödlich. */
const THRESHOLDS: readonly (readonly [number, number, number, number])[] = [
  [25, 50, 75, 100],
  [50, 100, 150, 200],
  [75, 150, 225, 400],
  [125, 250, 375, 500],
  [250, 500, 750, 1100],
  [300, 600, 900, 1400],
  [350, 750, 1100, 1700],
  [450, 900, 1400, 2100],
  [550, 1100, 1600, 2400],
  [600, 1200, 1900, 2800],
  [800, 1600, 2400, 3600],
  [1000, 2000, 3000, 4500],
  [1100, 2200, 3400, 5100],
  [1250, 2500, 3800, 5700],
  [1400, 2800, 4300, 6400],
  [1600, 3200, 4800, 7200],
  [2000, 3900, 5900, 8800],
  [2100, 4200, 6300, 9500],
  [2400, 4900, 7300, 10900],
  [2800, 5700, 8500, 12700],
];

export const DIFFICULTIES = ['trivial', 'easy', 'medium', 'hard', 'deadly'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

/** Summierte Schwellen der Gruppe (Stufen außerhalb 1–20 werden begrenzt). */
export function partyThresholds(levels: readonly number[]): [number, number, number, number] {
  const sum: [number, number, number, number] = [0, 0, 0, 0];
  for (const lvl of levels) {
    const row = THRESHOLDS[Math.min(Math.max(Math.trunc(lvl), 1), 20) - 1]!;
    for (let i = 0; i < 4; i++) sum[i]! += row[i]!;
  }
  return sum;
}

/** EP-Budget je Charakterstufe 1–20: niedrig, moderat, hoch (SRD 5.2.1). */
const BUDGETS: readonly (readonly [number, number, number])[] = [
  [50, 75, 100],
  [100, 150, 200],
  [150, 225, 400],
  [250, 375, 500],
  [500, 750, 1100],
  [600, 1000, 1400],
  [750, 1300, 1700],
  [1000, 1700, 2100],
  [1300, 2000, 2600],
  [1600, 2300, 3100],
  [1900, 2900, 4100],
  [2200, 3700, 4700],
  [2600, 4200, 5400],
  [2900, 4900, 6200],
  [3300, 5400, 7800],
  [3800, 6100, 9800],
  [4500, 7200, 11700],
  [5000, 8700, 14200],
  [5500, 10700, 17200],
  [6400, 13200, 22000],
];

/** Budget der ganzen Gruppe. */
export function partyBudget(levels: readonly number[]): [number, number, number] {
  const rows = levels.map((l) => BUDGETS[Math.min(Math.max(Math.trunc(l), 1), 20) - 1]!);
  const sum = (i: 0 | 1 | 2) => rows.reduce((n, r) => n + r[i], 0);
  return [sum(0), sum(1), sum(2)];
}

/** Unter diesem Anteil des niedrigen Budgets ist die Begegnung kaum der Rede wert. */
const TRIVIAL_SHARE = 0.5;

/**
 * Schwierigkeit 2024: das kleinste Budget, in das die Begegnung passt. „Leicht“ heißt dort niedrig,
 * „mittel“ moderat, „schwer“ hoch; „tödlich“ sprengt auch das hohe Budget.
 */
function budgetDifficulty(xp: number, [low, moderate, high]: readonly number[]): Difficulty {
  if (xp < low! * TRIVIAL_SHARE) return 'trivial';
  if (xp <= low!) return 'easy';
  if (xp <= moderate!) return 'medium';
  return xp <= high! ? 'hard' : 'deadly';
}

const MULTIPLIERS = [0.5, 1, 1.5, 2, 2.5, 3, 4] as const;

/** Multiplikator für mehrere Monster; kleine Gruppen (<3) eine Stufe höher, große (≥6) niedriger. */
export function encounterMultiplier(monsters: number, partySize: number): number {
  if (monsters <= 0) return 1;
  const base =
    monsters === 1
      ? 1
      : monsters === 2
        ? 2
        : monsters <= 6
          ? 3
          : monsters <= 10
            ? 4
            : monsters <= 14
              ? 5
              : 6;
  const shift = partySize < 3 ? 1 : partySize >= 6 ? -1 : 0;
  return MULTIPLIERS[Math.min(Math.max(base + shift, 0), MULTIPLIERS.length - 1)]!;
}

export interface EncounterRating {
  /** Summe der Monster-EP (Belohnung). */
  xp: number;
  /** Mit Multiplikator angepasste EP (für die Schwierigkeit); 2024 ohne Aufschlag. */
  adjusted: number;
  multiplier: number;
  /** Schwellen leicht, mittel, schwer, tödlich bzw. Budget niedrig, moderat, hoch. */
  thresholds: readonly number[];
  difficulty: Difficulty;
}

/**
 * Schwierigkeit nach D&D 5e: `crs` = Herausforderungsgrad je Monster, `levels` = Stufe je SC.
 * null, wenn kein SC da ist oder ein Grad unbekannt ist (z. B. andere Systeme).
 */
export function rateEncounter(
  edition: Edition,
  crs: readonly string[],
  levels: readonly number[],
): EncounterRating | null {
  if (crs.length === 0 || levels.length === 0) return null;
  let xp = 0;
  for (const cr of crs) {
    const v = crXp(cr);
    if (v === null) return null;
    xp += v;
  }
  if (rulesOf(edition).encounter === 'budget') {
    const budget = partyBudget(levels);
    const difficulty = budgetDifficulty(xp, budget);
    return { xp, adjusted: xp, multiplier: 1, thresholds: budget, difficulty };
  }
  const multiplier = encounterMultiplier(crs.length, levels.length);
  const adjusted = Math.round(xp * multiplier);
  const thresholds = partyThresholds(levels);
  const reached = thresholds.filter((t) => adjusted >= t).length;
  return { xp, adjusted, multiplier, thresholds, difficulty: DIFFICULTIES[reached]! };
}
