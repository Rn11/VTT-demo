import { z } from 'zod';
import { spellBaseName } from './buffs';
import { armorByName } from './armor';
import { STUDY_KEY } from './prep-flags';
import type { Character, SheetItem } from './types';
import {
  SHEET_ITEMS_MAX,
  itemStats,
  statsField,
  type ItemSecret,
  type ItemStats,
} from './sheet-item';

/**
 * Unerkannte magische Gegenstände (Foundry Unidentified Items). Gespeichert ist überall der
 * Deckname samt harmlosen Werten, die Wahrheit steckt in `secret.real`: Protokoll, Weitergabe,
 * Händler und Beute rechnen von selbst nur mit dem, was alle sehen dürfen. Beim Verteilen an
 * Spieler fällt `real` weg (`publicItem`, `publicStats`), beim Erkennen ersetzt es den Decknamen.
 */

/** Gegenstand, wie er in Beute, Gruppe und Laden liegt. */
interface Goods {
  name: string;
  note: string;
  stats?: ItemStats;
}

/** Systeme, in denen Zauber und kurze Rast Gegenstände erkennen (sonst nur die SL). */
export const IDENTIFY_TEMPLATES: ReadonlySet<string> = new Set(['dnd5e']);

const NAME_PLUS = /\s*\+[1-3]$/;

/** Name ohne „+1“: verriete die Magie. */
export const plainName = (name: string): string => name.trim().replace(NAME_PLUS, '') || name;

/** Rüstung ohne magischen Bonus: Grundwert laut Name, sonst abzüglich des Bonus am Namen. */
function plainArmor(name: string, armor: ItemStats['armor']): Pick<ItemStats, 'armor'> {
  if (!armor) return {};
  const base = armorByName(plainName(name));
  if (base && base.category === armor.category) return { armor: base };
  const plus = Number(/\+([1-3])$/.exec(name.trim())?.[1] ?? 0);
  return { armor: { ...armor, base: Math.max(0, armor.base - plus) } };
}

/** Was man auch ohne Erkennen merkt: Waffe und Rüstung funktionieren wie gewöhnliche. */
export function plainStats({ name, stats = {} }: Pick<Goods, 'name' | 'stats'>): ItemStats {
  const { weapon, percent, roll, damageType, armor } = stats;
  const fights = weapon !== undefined || percent !== undefined;
  return {
    ...(weapon ? { weapon } : {}),
    ...(percent ? { percent } : {}),
    ...(fights && roll ? { roll } : {}),
    ...(fights && damageType ? { damageType } : {}),
    ...plainArmor(name, armor),
  };
}

/** Die Wahrheit hinter einem Gegenstand (selbst, wenn er nicht verdeckt ist). */
export function realGoods<T extends Goods>(it: T): Goods {
  const real = it.stats?.secret?.real;
  if (real) return { name: real.name, note: real.note, ...statsField(real.stats) };
  const { secret: _secret, ...stats } = it.stats ?? {};
  return { name: it.name, note: it.note, ...statsField(stats) };
}

const NOTE_MAX = 1000;
const joinNotes = (...parts: string[]): string =>
  parts.filter(Boolean).join('\n').slice(0, NOTE_MAX);

/** Was Spieler über den Decktext hinaus notiert haben. */
function ownNote({ shown = '' }: NonNullable<ItemSecret['real']>, note: string): string {
  return (shown && note.startsWith(shown) ? note.slice(shown.length) : note).trim();
}

/** Gegenstand verdecken bzw. den Decknamen ändern. `id` muss jedes Mal neu sein. */
export function maskGoods<T extends Goods>(
  it: T,
  cover: { id: string; name: string; note: string },
): T {
  const { stats, ...real } = realGoods(it);
  const before = it.stats?.secret?.real;
  const secret: ItemSecret = {
    id: cover.id,
    real: { ...real, ...statsField(stats), shown: cover.note },
  };
  return {
    ...it,
    name: cover.name,
    note: joinNotes(cover.note, before ? ownNote(before, it.note) : ''),
    stats: { ...plainStats({ name: real.name, stats }), secret },
  };
}

/** Erkannt: Name, Notiz und Werte sind die echten. Nicht Verdecktes bleibt, wie es ist. */
export function revealGoods<T extends Goods>(it: T): T {
  if (!it.stats?.secret) return it;
  const { stats: _stats, ...rest } = it;
  const { stats } = realGoods(it);
  const real = it.stats.secret.real;
  return {
    ...rest,
    ...(real ? { name: real.name, note: joinNotes(real.note, ownNote(real, it.note)) } : {}),
    ...statsField(stats),
  } as T;
}

/** Bogeneintrag aus neuen Namen, Notiz und Werten; Anzahl und „angelegt“ bleiben. */
function withGoods(it: SheetItem, g: Goods): SheetItem {
  return {
    kind: it.kind,
    name: g.name,
    qty: it.qty,
    note: g.note,
    roll: '',
    uses: null,
    usesMax: null,
    ...g.stats,
    ...(it.equipped ? { equipped: true } : {}),
  };
}

const goodsOf = (it: SheetItem): Goods => ({
  name: it.name,
  note: it.note,
  ...statsField(itemStats(it)),
});

export const maskItem = (
  it: SheetItem,
  cover: { id: string; name: string; note: string },
): SheetItem => withGoods(it, maskGoods(goodsOf(it), cover));

export const revealItem = (it: SheetItem): SheetItem =>
  it.secret ? withGoods(it, revealGoods(goodsOf(it))) : it;

/** Für Spieler: dass etwas unerkannt ist, aber nicht, was es ist. */
export const publicSecret = ({ id }: ItemSecret): ItemSecret => ({ id });

export const publicItem = <T extends { secret?: ItemSecret }>(it: T): T =>
  it.secret ? { ...it, secret: publicSecret(it.secret) } : it;

export const publicGoods = <T extends { stats?: ItemStats }>(it: T): T =>
  it.stats?.secret ? { ...it, stats: publicItem(it.stats) } : it;

/** Ganz ohne Geheimnis (Datei eines Spielers, Datei ohne Wahrheit): gewöhnlicher Gegenstand. */
export function withoutSecret(it: SheetItem): SheetItem {
  const { secret: _secret, ...rest } = it;
  return rest;
}

/** Kennt der Bogen eine der Kennungen nicht (inzwischen erkannt, erfunden)? */
export const hasStaleSecret = (old: readonly SheetItem[], next: readonly SheetItem[]): boolean =>
  next.some((it) => it.secret && !old.some((o) => o.secret?.id === it.secret!.id));

/**
 * Bogen-Bearbeitung durch Spieler: Name und Werte Unerkannter bleiben, wie sie gespeichert sind,
 * mehr werden sie auch nicht. Fehlt die Kennung (gerade erst verdeckt, weggelassen), gehört ein
 * gleichnamiger Eintrag trotzdem dazu: Sonst wäre die Wahrheit verloren.
 */
export function keepSecrets(old: readonly SheetItem[], next: readonly SheetItem[]): SheetItem[] {
  const used = new Set<number>();
  const found = new Map<number, SheetItem>();
  const pair = (fits: (it: SheetItem, o: SheetItem) => boolean) =>
    next.forEach((it, n) => {
      if (found.has(n)) return;
      const i = old.findIndex((o, k) => !used.has(k) && o.secret !== undefined && fits(it, o));
      if (i < 0) return;
      used.add(i);
      found.set(n, old[i]!);
    });
  const sameId = (it: SheetItem, o: SheetItem) => it.secret?.id === o.secret!.id;
  // Erst Unverändertes: Fällt eines von zwei gleichen weg, behält das andere seine Anzahl.
  pair(
    (it, o) =>
      sameId(it, o) && it.qty === o.qty && it.note === o.note && !it.equipped === !o.equipped,
  );
  pair(sameId);
  const plain = new Set(old.filter((o) => !o.secret).map((o) => o.name));
  pair(
    (it, o) =>
      !it.secret &&
      it.kind === o.kind &&
      !plain.has(it.name) &&
      (it.name === o.name || it.name === o.secret!.real?.name),
  );
  return next.map((it, n) => {
    const before = found.get(n);
    if (!before) return it.secret ? withoutSecret(it) : it;
    const { equipped: _e, ...kept } = before;
    return {
      ...kept,
      qty: Math.min(it.qty, before.qty),
      // Ohne Kennung kann die Notiz noch die echte sein: dann gilt der Decktext.
      note: it.secret ? it.note : before.note,
      ...(it.equipped ? { equipped: true } : {}),
    };
  });
}

const IDENTIFY = new Set(['identifizieren', 'identify']);

/** Zauber „Identifizieren“ im Bogen (nur D&D 5e). */
export const identifySpell = (c: Pick<Character, 'templateId' | 'items'>): SheetItem | undefined =>
  IDENTIFY_TEMPLATES.has(c.templateId)
    ? c.items.find((it) => it.kind === 'ability' && IDENTIFY.has(spellBaseName(it.name)))
    : undefined;

/** Kurze Rast gehalten und noch keinen Gegenstand dabei untersucht (SRD 5.1: einen je Rast). */
export const canStudy = (c: Pick<Character, 'templateId' | 'values'>): boolean =>
  IDENTIFY_TEMPLATES.has(c.templateId) && c.values[STUDY_KEY] === true;

/** Merker nach einer Rast: Die kurze erlaubt das Untersuchen, die lange beendet es. */
export function studyAfterRest(
  c: Pick<Character, 'templateId'>,
  values: Character['values'],
  allowed: boolean,
): Character['values'] {
  const { [STUDY_KEY]: _old, ...rest } = values;
  if (allowed && IDENTIFY_TEMPLATES.has(c.templateId)) return { ...rest, [STUDY_KEY]: true };
  return _old === undefined ? values : rest;
}

const id = z.string().min(1).max(64);

/** Wo der Gegenstand liegt; `name` und `secret` prüfen im Bogen, dass `index` noch stimmt. */
const placeSchema = z.discriminatedUnion('in', [
  z.object({
    in: z.literal('sheet'),
    characterId: id,
    index: z
      .number()
      .int()
      .min(0)
      .max(SHEET_ITEMS_MAX - 1),
    name: z.string().max(80),
    /** Kennung des gesehenen Unerkannten: Gleiche Decknamen gibt es öfter. */
    secret: id.optional(),
  }),
  z.object({ in: z.literal('party'), itemId: id }),
  z.object({ in: z.literal('shop'), shopId: id, itemId: id }),
]);
export type ItemPlace = z.infer<typeof placeSchema>;

export const IDENTIFY_WAYS = ['spell', 'ritual', 'rest'] as const;
export type IdentifyWay = (typeof IDENTIFY_WAYS)[number];

export const unidentifiedMessages = [
  /** Verdecken oder Decknamen ändern (nur SL). */
  z.object({
    type: z.literal('item.mask'),
    at: placeSchema,
    name: z.string().trim().min(1).max(80),
    note: z.string().trim().max(1000),
  }),
  /** Erkennen: SL ohne weitere Angabe, Spieler mit eigenem Charakter und Weg. */
  z.object({
    type: z.literal('item.identify'),
    at: placeSchema,
    by: z.object({ characterId: id, way: z.enum(IDENTIFY_WAYS) }).optional(),
  }),
] as const;
