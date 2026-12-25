import type { BuildFeature } from './builds';
import { parseClasses, subclassOf } from './levelup';
import { ruleOf, type OwnRule } from './own-rules';
import {
  ownBackgroundOf,
  ownSpeciesOf,
  ownSubclassOf,
  type BookClass,
  type Rulebook,
} from './rulebook';
import type { Character } from './types';
import { characterLevel } from './upcast';

type Values = Character['values'];

/** Eigener Teil eines Bogens: seine Merkmale und die Stufe, die für sie zählt. */
export interface OwnSource {
  id: string;
  ruleOf: (f: BuildFeature) => OwnRule | null;
  features: readonly BuildFeature[];
  level: number;
}

/** Völker und Hintergründe: nur ausdrücklich gewählte Regeln, gleiche Namen meinen dort anderes. */
const chosenRule = (f: BuildFeature): OwnRule | null => f.rule ?? null;

export function ownSources(book: Rulebook, values: Values): OwnSource[] {
  const level = characterLevel(values);
  const species = ownSpeciesOf(book, values['species']);
  const background = ownBackgroundOf(book, values['background']);
  const classes = parseClasses(String(values['class'] ?? ''), book).flatMap((p): OwnSource[] => {
    const cls: BookClass | undefined = p.own ?? (p.key ? book.classes[p.key] : undefined);
    if (!cls) return [];
    const sub = subclassOf(p, false, book);
    const own = sub.kind === 'own' ? ownSubclassOf(book, cls, sub.name) : null;
    const byName = (f: BuildFeature) => ruleOf(f, cls.like);
    return [
      { id: cls.ref, features: cls.features, level: p.level, ruleOf: byName },
      ...(own
        ? [{ id: own.ref, features: own.build.features, level: p.level, ruleOf: byName }]
        : []),
    ];
  });
  const all = [
    ...[species, background].flatMap((own) =>
      own ? [{ id: own.ref, features: own.build.features, level, ruleOf: chosenRule }] : [],
    ),
    ...classes,
  ];
  // Dieselbe Klasse zweimal im Feld: nur die höhere Stufe.
  const best = new Map<string, OwnSource>();
  for (const s of all) if (s.level >= (best.get(s.id)?.level ?? 0)) best.set(s.id, s);
  return [...best.values()];
}
