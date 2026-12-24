import { crValue, monsterSize, type CompendiumEntry, type CompendiumSystem } from '../compendium';
import { creatureKind, type CreatureKind } from '../creature-kind';
import { inEdition } from '../compendium-edition';
import type { Edition } from '../edition';
import { DIFFICULTIES, rateEncounter, type Difficulty } from '../encounters';
import type { LayoutEncounter } from './items';

/** Monsterauswahl fürs Zufallsverlies: passend zu System, Stufe, Gruppengröße und Raum. */

type Groups = LayoutEncounter['groups'];

export interface Party {
  system: CompendiumSystem;
  /** Regelstand des Abenteuers (D&D 5e). */
  edition: Edition;
  level: number;
  size: number;
}

/** Was unter der Erde haust (keine Tiere: viele leben im Wasser oder unter freiem Himmel). */
const DUNGEON_KINDS: readonly CreatureKind[] = [
  'undead',
  'humanoid',
  'monstrosity',
  'aberration',
  'construct',
  'ooze',
  'fiend',
  'giant',
];
/** Größer passt nicht durch Gänge und Türen. */
const MAX_SIZE = 2;
const MAX_COUNT = 6;
/** So oft wohnt in einem Raum etwas, das zum Verlies passt. */
const THEME_CHANCE = 0.75;

interface Candidate {
  entry: CompendiumEntry;
  size: number;
  kind: CreatureKind | null;
}

/** Schwierigkeit ohne EP-Tabelle (Shadowdark): Stufen der Monster gegen Stufen der Gruppe. */
const LEVEL_SHARES: readonly (readonly [below: number, Difficulty])[] = [
  [0.25, 'trivial'],
  [0.5, 'easy'],
  [1, 'medium'],
  [1.5, 'hard'],
];

/** Schwierigkeit von `count` gleichen Monstern; null = das System kennt keine Stufen. */
export function rateMonsters(
  entry: CompendiumEntry,
  count: number,
  party: Party,
): Difficulty | null {
  if (entry.monster) {
    const crs = new Array<string>(count).fill(entry.monster.cr);
    const levels = new Array<number>(party.size).fill(party.level);
    return rateEncounter(party.edition, crs, levels)?.difficulty ?? null;
  }
  const level = Number(entry.creature?.values['level'] ?? NaN);
  if (!Number.isFinite(level)) return null;
  const share = (Math.max(level, 0.5) * count) / (party.level * party.size);
  return LEVEL_SHARES.find(([below]) => share < below)?.[1] ?? 'deadly';
}

export interface RoomNeed {
  /** Kürzere Seite des Raums in Feldern. */
  space: number;
  boss: boolean;
}

interface Dice {
  chance(p: number): boolean;
  shuffle<T>(arr: readonly T[]): T[];
}

/** Rang der Schwierigkeit, aufsteigend. */
const rank = (d: Difficulty): number => DIFFICULTIES.indexOf(d);

/** Dichtgedrängte Gruppe: mehrere Figuren stehen im Ring um die mittlere. */
const fits = (size: number, count: number, space: number): boolean =>
  count === 1 ? size <= space : size * 3 <= space;

/** Wählt je Raum eine Begegnung; die Art der Bewohner bleibt im Verlies meist gleich. */
export class MonsterPicker {
  private readonly pool: Candidate[];
  private readonly theme: CreatureKind | null;
  private readonly used = new Set<string>();

  constructor(
    entries: readonly CompendiumEntry[],
    private readonly party: Party,
    private readonly dice: Dice,
  ) {
    this.pool = entries
      .filter(
        (e) => e.kind === 'monster' && e.system === party.system && inEdition(e, party.edition),
      )
      .map((entry) => ({
        entry,
        size: monsterSize(entry.monster?.type ?? ''),
        kind: entry.monster ? creatureKind(entry.monster.type) : null,
      }))
      .filter((c) => c.size <= MAX_SIZE && (!c.kind || DUNGEON_KINDS.includes(c.kind)));
    this.theme = dice.shuffle(DUNGEON_KINDS).find((k) => this.hasBoss(k)) ?? null;
  }

  private hasBoss(kind: CreatureKind): boolean {
    return this.pool.some(
      (c) => c.kind === kind && rateMonsters(c.entry, 1, this.party) === 'hard',
    );
  }

  /**
   * Leicht bis mittel, im letzten Raum schwer; null, wenn es keine Monster gibt. Was schon in einem
   * anderen Raum haust, kommt erst wieder, wenn nichts Neues passt.
   */
  pick(need: RoomNeed): Groups | null {
    const themed = this.pool.filter((c) => c.kind === this.theme);
    const first = this.theme && this.dice.chance(need.boss ? 1 : THEME_CHANCE) ? themed : this.pool;
    const fresh = (from: readonly Candidate[]) => from.filter((c) => !this.used.has(c.entry.id));
    const found =
      this.search(fresh(first), need) ??
      // Beim Endgegner geht die Art des Verlieses vor.
      (need.boss ? null : this.search(fresh(this.pool), need)) ??
      this.search(first, need) ??
      this.search(this.pool, need) ??
      this.weakest(need);
    found?.forEach((g) => this.used.add(g.entryId));
    return found;
  }

  private search(from: readonly Candidate[], need: RoomNeed): Groups | null {
    const counts = Array.from({ length: MAX_COUNT }, (_, i) => i + 1);
    for (const c of this.dice.shuffle(from)) {
      // Endgegner möglichst allein, sonst zufällige Anzahl.
      for (const count of need.boss ? counts : this.dice.shuffle(counts)) {
        if (!fits(c.size, count, need.space)) continue;
        const d = rateMonsters(c.entry, count, this.party);
        const ok = d
          ? need.boss
            ? d === 'hard'
            : d === 'easy' || d === 'medium'
          : count <= (need.boss ? 1 : 2);
        if (ok) return [{ entryId: c.entry.id, count }];
      }
    }
    return null;
  }

  /** Nichts passt genau (winzige Gruppe, sehr hohe Stufe): am nächsten an „mittel“. */
  private weakest(need: RoomNeed): Groups | null {
    const gap = (c: Candidate) =>
      Math.abs(rank(rateMonsters(c.entry, 1, this.party) ?? 'medium') - rank('medium'));
    const best = this.pool
      .filter((c) => fits(c.size, 1, need.space))
      .toSorted((a, b) => gap(a) - gap(b) || strength(b) - strength(a))[0];
    return best ? [{ entryId: best.entry.id, count: 1 }] : null;
  }
}

const strength = (c: Candidate): number => (c.entry.monster ? crValue(c.entry.monster.cr) : 0);
