import { OWN_CLASS_PREFIX } from './builds';
import { fold, type CompendiumData, type CompendiumEntry } from './compendium';
import { formatClasses, parseClasses, subclassOf } from './levelup';
import { ownSubclassOf, type Rulebook } from './rulebook';
import type { Character } from './types';

/**
 * Eigenes Material umbenennen (#253): Bögen, Unterklassen und Zauber kennen Klassen, Völker und
 * Hintergründe nur am Namen, der neue muss darum überall stehen, wo der alte stand.
 */

type Values = Character['values'];
type Named = Pick<CompendiumData, 'kind' | 'name' | 'nameEn'>;

const plain = (s: string): string => fold(s).replace(/\s+/g, ' ').trim();

/** Neuer Name zu einem alten in derselben Sprache; null = `text` ist nicht betroffen. */
export function renamedTo(text: string, was: Named, now: Named): string | null {
  const key = plain(text);
  const known = [now.name, now.nameEn].some((n) => n && plain(n) === key);
  if (!key || known) return null;
  if (key === plain(was.name)) return now.name.trim();
  return was.nameEn && key === plain(was.nameEn) ? (now.nameEn || now.name).trim() : null;
}

/** „Runenmeister (Glut) 5“ mit neuem Namen der Klasse oder der Unterklasse in Klammern. */
function renamedClassText(
  text: string,
  book: Rulebook,
  was: CompendiumEntry,
  now: Named,
): string | null {
  let hit = false;
  const parts = parseClasses(text, book).map((part) => {
    const label =
      was.kind === 'class'
        ? part.own?.ref === OWN_CLASS_PREFIX + was.id
          ? withBase(part.label, was, now)
          : null
        : withSubclass(part, book, was, now);
    if (label === null) return part;
    hit = true;
    return { ...part, label };
  });
  return hit ? formatClasses(parts) : null;
}

function withBase(label: string, was: Named, now: Named): string | null {
  const name = renamedTo(label.replace(/\([^)]*\)/g, ' '), was, now);
  return name && [name, ...(label.match(/\([^)]*\)/g) ?? [])].join(' ');
}

function withSubclass(
  part: ReturnType<typeof parseClasses>[number],
  book: Rulebook,
  was: CompendiumEntry,
  now: Named,
): string | null {
  const cls = part.own ?? (part.key ? book.classes[part.key] : undefined);
  const sub = subclassOf(part, false, book);
  if (!cls || sub.kind !== 'own') return null;
  if (ownSubclassOf(book, cls, sub.name)?.ref !== OWN_CLASS_PREFIX + was.id) return null;
  const name = renamedTo(sub.name, was, now);
  return name && part.label.replace(/\([^)]*\)/, () => `(${name})`);
}

/** Bogenwerte mit dem neuen Namen; `book` kennt noch den alten. Unberührt = null. */
export function renamedValues(
  values: Values,
  book: Rulebook,
  was: CompendiumEntry,
  now: Named,
): Values | null {
  if (was.kind === 'class' || was.kind === 'subclass') {
    const text = renamedClassText(String(values['class'] ?? ''), book, was, now);
    return text === null ? null : { ...values, class: text };
  }
  if (was.kind !== 'species' && was.kind !== 'background') return null;
  const text = renamedTo(String(values[was.kind] ?? ''), was, now);
  return text === null ? null : { ...values, [was.kind]: text };
}

const renamedRef = (ref: string, was: Named, now: Named): string | null => {
  if (!ref.startsWith(OWN_CLASS_PREFIX)) return null;
  const name = renamedTo(ref.slice(OWN_CLASS_PREFIX.length), was, now);
  return name && OWN_CLASS_PREFIX + name;
};

/** Unterklasse oder Zauber, die eine umbenannte Klasse nennen; unberührt = null. */
export function renamedEntry(
  e: CompendiumEntry,
  was: Named,
  now: Named,
): Pick<CompendiumEntry, 'build' | 'classes'> | null {
  if (was.kind !== 'class') return null;
  if (e.build?.type === 'subclass') {
    const cls = renamedRef(e.build.cls, was, now);
    return cls ? { build: { ...e.build, cls } } : null;
  }
  const classes = e.classes?.map((c) => renamedRef(c, was, now) ?? c);
  return classes?.some((c, i) => c !== e.classes![i]) ? { classes } : null;
}
