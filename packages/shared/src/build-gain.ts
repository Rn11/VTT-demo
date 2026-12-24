import type { BuildFeature } from './builds';
import { findSpellItem } from './catalog';
import type { Edition } from './edition';
import { parseClasses, subclassOf } from './levelup';
import {
  ownBackgroundOf,
  ownSpeciesOf,
  ownSubclassOf,
  type BookClass,
  type Rulebook,
} from './rulebook';
import { abilityModifier, fieldNumber } from './sheets';
import type { Character, SheetItem } from './types';
import { characterLevel } from './upcast';

/**
 * Merkmale aus eigenem Material (#233) als Bogeneinträge: Was mit einer Stufe dazukommt, wird
 * angelegt, was schon dasteht, wächst mit. Von Hand geänderte Werte bleiben.
 */

type Lang = 'de' | 'en';
type Values = Character['values'];

/** Eigener Teil eines Bogens: seine Merkmale und die Stufe, die für sie zählt. */
interface Source {
  id: string;
  features: readonly BuildFeature[];
  level: number;
}

function sourcesOf(book: Rulebook, values: Values): Source[] {
  const level = characterLevel(values);
  const species = ownSpeciesOf(book, values['species']);
  const background = ownBackgroundOf(book, values['background']);
  const classes = parseClasses(String(values['class'] ?? ''), book).flatMap((p): Source[] => {
    const cls: BookClass | undefined = p.own ?? (p.key ? book.classes[p.key] : undefined);
    if (!cls) return [];
    const sub = subclassOf(p, false, book);
    const own = sub.kind === 'own' ? ownSubclassOf(book, cls, sub.name) : null;
    return [
      { id: cls.ref, features: cls.features, level: p.level },
      ...(own ? [{ id: own.ref, features: own.build.features, level: p.level }] : []),
    ];
  });
  return [
    ...(species ? [{ id: species.ref, features: species.build.features, level }] : []),
    ...(background ? [{ id: background.ref, features: background.build.features, level }] : []),
    ...classes,
  ];
}

const norm = (s: string) => s.trim().toLocaleLowerCase();

/** Je Name die Fassung der höchsten erreichten Stufe. */
function current(features: readonly BuildFeature[], level: number): Map<string, BuildFeature> {
  const reached = features.filter((f) => f.level <= level);
  return new Map([...reached].sort((a, b) => a.level - b.level).map((f) => [norm(f.name), f]));
}

function usesOf(f: BuildFeature, values: Values): number | null {
  if (f.uses === null || typeof f.uses === 'number') return f.uses;
  if (f.uses === 'prof') return Math.max(1, fieldNumber(values['prof']) ?? 2);
  return Math.max(1, abilityModifier(fieldNumber(values[f.uses]) ?? 10));
}

const REFRESH_TEXT = {
  long: ['Neu nach langer Rast.', 'Regained on a long rest.'],
  short: ['Neu nach kurzer Rast.', 'Regained on a short rest.'],
  shortOne: [
    'Kurze Rast bringt eine Nutzung zurück, lange Rast alle.',
    'A short rest regains one use, a long rest all.',
  ],
} as const;

/** Bogeneintrag; null = das Merkmal steht nur als Name unter „Merkmale“. */
function featureItem(f: BuildFeature, values: Values, lang: Lang): SheetItem | null {
  const uses = usesOf(f, values);
  if (uses === null && !f.text.trim() && !f.roll) return null;
  const refresh = uses === null ? '' : REFRESH_TEXT[f.refresh][lang === 'en' ? 1 : 0];
  return {
    ...{ kind: 'ability', name: f.name, qty: 1, roll: f.roll, uses, usesMax: uses },
    note: [f.text.trim(), refresh].filter(Boolean).join('\n'),
    ...(uses === null ? {} : { refresh: f.refresh }),
  };
}

/** Eintrag anpassen, soweit er noch so dasteht, wie das Merkmal ihn angelegt hatte. */
function grown(it: SheetItem, was: SheetItem, now: SheetItem): SheetItem {
  const counted = it.usesMax === was.usesMax && was.usesMax !== now.usesMax;
  const gain = (now.usesMax ?? 0) - (was.usesMax ?? 0);
  return {
    ...it,
    ...(it.roll === was.roll ? { roll: now.roll } : {}),
    ...(it.note === was.note ? { note: now.note } : {}),
    ...(counted
      ? {
          usesMax: now.usesMax,
          uses: now.usesMax === null ? null : Math.max(0, (it.uses ?? 0) + gain),
        }
      : {}),
    ...(now.refresh && it.refresh === was.refresh ? { refresh: now.refresh } : {}),
  };
}

const at = (items: readonly SheetItem[], name: string): number =>
  items.findIndex((it) => it.kind === 'ability' && norm(it.name) === norm(name));

function gainFeature(
  items: SheetItem[],
  was: SheetItem | null,
  now: SheetItem | null,
): SheetItem[] {
  if (!now) return items;
  const i = at(items, now.name);
  if (i < 0) return was ? items : [...items, now];
  return was ? items.map((it, k) => (k === i ? grown(it, was, now) : it)) : items;
}

/** Zauber eines Merkmals: Zaubertricks einfach, andere immer vorbereitet; Unbekannte fehlen. */
function gainSpell(
  items: SheetItem[],
  name: string,
  book: Rulebook,
  edition: Edition,
  lang: Lang,
): SheetItem[] {
  const spell = findSpellItem(name, { custom: book.custom, edition, lang });
  if (!spell) return items;
  const ready = spell.level ? { prepared: true, alwaysPrepared: true } : {};
  const i = at(items, spell.name);
  if (i < 0) return [...items, { ...spell, ...ready }];
  return items.map((it, k) => (k === i ? { ...it, ...ready } : it));
}

/**
 * Einträge nach Erstellung (`before` null) oder Aufstieg, ergänzt um Merkmale und Zauber aus eigenen
 * Klassen, Unterklassen, Völkern und Hintergründen.
 */
export function gainFeatures(
  items: readonly SheetItem[],
  book: Rulebook,
  edition: Edition,
  before: Values | null,
  after: Values,
  lang: Lang,
): SheetItem[] {
  const old = before ? sourcesOf(book, before) : [];
  return sourcesOf(book, after).reduce<SheetItem[]>(
    (list, { id, features, level }) => {
      const from = old.find((s) => s.id === id)?.level ?? 0;
      const had = current(features, from);
      const counted = [...current(features, level)].reduce((l, [name, f]) => {
        const was = had.get(name);
        const old = was && before ? featureItem(was, before, lang) : null;
        return gainFeature(l, old, featureItem(f, after, lang));
      }, list);
      return features
        .filter((f) => f.level > from && f.level <= level)
        .flatMap((f) => f.spells)
        .reduce((l, name) => gainSpell(l, name, book, edition, lang), counted);
    },
    [...items],
  );
}
