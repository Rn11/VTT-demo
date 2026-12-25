import { BUILTIN_ENTRIES, fold, inEdition, getTemplate, localizeEntry } from '@vtt/shared';
import type { CompendiumEntry } from '@vtt/shared';
import { lang, sheetText, t, type TextKey } from '../i18n';
import type { IconName } from '../components/Icon';
import { KIND_LABEL } from './compendium';
import { plainText } from './markdown';
import { editionOf } from './edition';
import { RULE_GROUP_LABEL, rulesFor, rulesSystem } from './rules';
import { LORE_ICON, LORE_LABEL } from './lore';
import { QUEST_LABEL } from './sessionPlan';
import type { GameState } from './store';
import { realOwner } from './standIn';

/** Höchstens so viele Treffer zeigen, davon Kompendium und Regelhilfe. */
const HIT_LIMIT = 40;
const KIND_LIMIT: Partial<Record<HitKind, number>> = { compendium: 15, rule: 10 };
/** Länge des Textausschnitts und Vorlauf vor der Fundstelle. */
const SNIPPET_LENGTH = 90;
const SNIPPET_LEAD = 25;

export type HitKind =
  | 'scene'
  | 'character'
  | 'handout'
  | 'note'
  | 'pin'
  | 'quest'
  | 'journal'
  | 'lore'
  | 'playerNote'
  | 'table'
  | 'houseRule'
  | 'rule'
  | 'compendium';

export interface SearchHit {
  kind: HitKind;
  id: string;
  title: string;
  /** Beschriftung der Art (Kompendium: Monster/Gegenstände/Zauber). */
  label: TextKey;
  icon: IconName;
  /** Ordner, Besitzer, Kurzinfo oder Textausschnitt. */
  detail: string;
  /** Kartennotiz: ihre Szene. */
  sceneId?: string;
}

interface Doc extends Omit<SearchHit, 'detail'> {
  /** Name in der anderen Sprache (Kompendium). */
  otherName?: string;
  /** Weitere Suchwörter (Ordner, Besitzer, englischer Name …). */
  extra: string;
  body: string;
}

/** Eigenes vor Kompendium, sonst in der Reihenfolge der Reiter. */
const KIND_ORDER: HitKind[] = [
  'scene',
  'character',
  'handout',
  'note',
  'pin',
  'quest',
  'journal',
  'lore',
  'playerNote',
  'table',
  'houseRule',
  'rule',
  'compendium',
];

/** Texte mit Formatierung: im Ausschnitt ohne deren Zeichen. */
const FORMATTED: ReadonlySet<HitKind> = new Set([
  'handout',
  'note',
  'pin',
  'quest',
  'journal',
  'lore',
  'playerNote',
  'houseRule',
  'rule',
]);

const compendiumDoc = (e: CompendiumEntry): Doc => ({
  kind: 'compendium',
  id: e.id,
  title: lang === 'en' && e.nameEn ? e.nameEn : e.name,
  otherName: lang === 'en' ? e.name : e.nameEn,
  label: KIND_LABEL[e.kind],
  icon: 'books',
  extra: [e.name, e.nameEn, ...(e.aliases ?? []), e.meta].join(' '),
  body: '',
});

interface Prepared {
  doc: Doc;
  title: string;
  hay: string;
}

const prepare = (doc: Doc): Prepared => ({
  doc,
  title: fold(doc.title),
  hay: fold(`${doc.title} ${doc.extra} ${doc.body}`),
});

/** Eingebautes Kompendium ändert sich nicht: nur einmal aufbereiten. */
type Builtin = Pick<CompendiumEntry, 'edition'> & { monster: boolean };
let builtin: (Builtin & { prepared: Prepared })[] | null = null;
const builtinDocs = () =>
  (builtin ??= BUILTIN_ENTRIES.map((e) => ({
    monster: e.kind === 'monster',
    edition: e.edition,
    prepared: prepare(compendiumDoc(localizeEntry(e, lang))),
  })));

export const SEARCH_SLICES = [
  'me',
  'adventure',
  'players',
  'scenes',
  'characters',
  'handouts',
  'notes',
  'quests',
  'journal',
  'lore',
  'houseRules',
  'playerNotes',
  'rollTables',
  'compendium',
] as const satisfies readonly (keyof GameState)[];

export type SearchState = Pick<GameState, (typeof SEARCH_SLICES)[number]>;

/** Nur das Durchsuchte aus dem Zustand (mit `useShallow` abonnieren). */
export const searchState = (s: SearchState): SearchState =>
  Object.fromEntries(SEARCH_SLICES.map((k) => [k, s[k]])) as SearchState;

/** Alles Durchsuchbare, das dieser Client kennt; der Server hat für Spieler schon gefiltert. */
function ownDocs(s: SearchState): Doc[] {
  const isGm = s.me?.role === 'gm';
  const scenes = Object.values(s.scenes);
  const shownPins = scenes.filter((sc) => isGm || sc.id === s.adventure?.activeSceneId);
  return [
    // Spieler können Szenen nicht wechseln: dort wäre der Treffer eine Sackgasse.
    ...(isGm ? scenes : []).map((sc): Doc => ({
      kind: 'scene',
      id: sc.id,
      title: sc.name,
      label: 'tabScene',
      icon: 'map',
      extra: sc.folder ?? '',
      body: '',
    })),
    ...Object.values(s.characters).map((c): Doc => ({
      kind: 'character',
      id: c.id,
      title: c.name,
      label: 'searchCharacter',
      icon: 'shield',
      extra: [
        sheetText(getTemplate(c.templateId).name),
        s.players[realOwner(c) ?? '']?.name ?? '',
        c.folder ?? '',
      ]
        .filter(Boolean)
        .join(' · '),
      body: c.items.map((i) => i.name).join(', '),
    })),
    ...Object.values(s.handouts).map((h): Doc => ({
      kind: 'handout',
      id: h.id,
      title: h.title,
      label: 'searchHandout',
      icon: 'envelope',
      extra: h.folder,
      body: h.body,
    })),
    ...Object.values(s.notes).map((n): Doc => ({
      kind: 'note',
      id: n.id,
      title: n.title,
      label: 'searchNote',
      icon: 'quill',
      extra: n.folder,
      body: n.body,
    })),
    ...shownPins.flatMap((sc) =>
      sc.pins.map((p): Doc => ({
        kind: 'pin',
        id: p.id,
        sceneId: sc.id,
        title: p.title || t('pinDefaultName'),
        label: 'pinDefaultName',
        icon: 'pin',
        extra: sc.name,
        body: p.text,
      })),
    ),
    ...s.quests.map((q): Doc => ({
      kind: 'quest',
      id: q.id,
      title: q.title,
      label: 'searchQuest',
      icon: 'book',
      extra: t(QUEST_LABEL[q.status]),
      body: q.text,
    })),
    ...Object.values(s.journal).map((j): Doc => ({
      kind: 'journal',
      id: j.id,
      title: j.title,
      label: 'tabJournal',
      icon: 'book',
      extra: '',
      body: j.body,
    })),
    ...Object.values(s.lore).map((e): Doc => ({
      kind: 'lore',
      id: e.id,
      title: e.name,
      label: LORE_LABEL[e.kind],
      icon: LORE_ICON[e.kind],
      extra: [e.placeId && s.lore[e.placeId]?.name, e.folder].filter(Boolean).join(' · '),
      body: [e.line, ...e.remarks.map((r) => r.text), e.gmText].filter(Boolean).join('\n'),
    })),
    ...Object.values(s.playerNotes).map((n): Doc => ({
      kind: 'playerNote',
      id: n.id,
      title: n.title,
      label: 'searchNote',
      icon: 'quill',
      extra: isGm ? (s.players[n.playerId]?.name ?? '') : '',
      body: n.body,
    })),
    ...Object.values(s.rollTables).map((r): Doc => ({
      kind: 'table',
      id: r.id,
      title: r.name,
      label: 'searchTable',
      icon: 'dice',
      extra: '',
      body: r.rows.join(' · '),
    })),
    ...Object.values(s.houseRules).map((r): Doc => ({
      kind: 'houseRule',
      id: r.id,
      title: r.title,
      label: 'houseRule',
      icon: 'book',
      extra: isGm && !r.shown ? t('rulesGmOnly') : '',
      body: r.body,
    })),
    ...rulesFor(rulesSystem(s), isGm, editionOf(s)).map((r): Doc => ({
      kind: 'rule',
      id: r.key,
      title: r.title,
      label: 'rulesTitle',
      icon: 'book',
      extra: t(RULE_GROUP_LABEL[r.group]),
      body: r.text,
    })),
    ...Object.values(s.compendium).map(compendiumDoc),
  ];
}

/** Zuschauer und Spieleransicht der SL haben keinen Kompendium-Reiter. */
const cannotOpenBooks = (s: SearchState): boolean =>
  s.me?.spectator === true || s.me?.preview !== undefined;

/** 0 = Titel beginnt so, 1 = ein Wort im Titel beginnt so, 2 = im Titel, 3 = nur im Text. */
function score(p: Prepared, query: string, words: string[]): number {
  if (p.title.startsWith(query)) return 0;
  if (words.every((w) => p.title.split(/[^\p{L}\p{N}]+/u).some((x) => x.startsWith(w)))) return 1;
  return words.every((w) => p.title.includes(w)) ? 2 : 3;
}

/** Textstelle um das erste gefundene Wort, sonst Zusatzangaben. */
function detailOf(doc: Doc, words: string[]): string {
  const rest = fold(`${doc.title} ${doc.extra}`);
  const inBody = words.find((w) => !rest.includes(w));
  if (!inBody)
    return doc.kind === 'compendium' ? doc.extra.split(' · ').slice(1).join(' · ') : doc.extra;
  const source = FORMATTED.has(doc.kind) ? plainText(doc.body) : doc.body;
  const text = source.replace(/\s+/g, ' ');
  const at = Math.max(0, fold(text).indexOf(inBody) - SNIPPET_LEAD);
  const cut = text.slice(at, at + SNIPPET_LENGTH);
  return `${at > 0 ? '…' : ''}${cut}${at + SNIPPET_LENGTH < text.length ? '…' : ''}`;
}

function hitOf(doc: Doc): SearchHit {
  const { extra: _extra, body: _body, otherName: _other, ...hit } = doc;
  return { ...hit, detail: '' };
}

/** Ein Ziel für Verweise in Texten (`lib/refs.ts`) mit allen Namen, unter denen es zu finden ist. */
export interface LinkTarget {
  hit: SearchHit;
  names: string[];
  /** Nur im anderen Regelstand: Verweise finden es, Vorschläge nennen es nicht. */
  other?: boolean;
}

const linkTarget = (doc: Doc): LinkTarget => ({
  hit: hitOf(doc),
  names: [doc.title, doc.otherName ?? ''].filter((n) => n.trim() !== ''),
});

let builtinLinks: (Builtin & { target: LinkTarget })[] | null = null;

/** Rang gleichnamiger Ziele: später hinzugekommene Arten verdrängen keine älteren. */
const LINK_ORDER: HitKind[] = [
  'scene',
  'character',
  'handout',
  'note',
  'journal',
  'table',
  'quest',
  'pin',
  'playerNote',
  'lore',
  'houseRule',
  'compendium',
];

/** Mögliche Ziele: Eigenes vor Kompendium vor Regelhilfe. */
export function linkTargets(s: SearchState): LinkTarget[] {
  const isGm = s.me?.role === 'gm';
  const docs = ownDocs(s);
  const rules = docs.filter((d) => d.kind === 'rule').map(linkTarget);
  const own = docs
    // Ohne eigenen Titel heißen alle Kartennotizen gleich.
    // Geteilte Notizen kann der Verfasser jederzeit zurückziehen: Die SL verweist nicht darauf.
    .filter((d) => !(isGm && d.kind === 'playerNote'))
    .filter((d) => d.kind !== 'rule' && !(d.kind === 'pin' && d.title === t('pinDefaultName')))
    .sort((a, b) => LINK_ORDER.indexOf(a.kind) - LINK_ORDER.indexOf(b.kind));
  if (cannotOpenBooks(s))
    return [...own.filter((d) => d.kind !== 'compendium').map(linkTarget), ...rules];
  builtinLinks ??= builtinDocs().map((b) => ({
    monster: b.monster,
    edition: b.edition,
    target: linkTarget(b.prepared.doc),
  }));
  const edition = editionOf(s);
  const books = builtinLinks.filter((b) => isGm || !b.monster);
  return [
    ...own.map(linkTarget),
    // Zuerst die Fassung des Abenteuers: Bei gleichem Namen gilt das erste Ziel.
    ...books.filter((b) => inEdition(b, edition)).map((b) => b.target),
    ...books.filter((b) => !inEdition(b, edition)).map((b) => ({ ...b.target, other: true })),
    ...rules,
  ];
}

/** Suche über alles, was dieser Client kennt. Alle Wörter müssen vorkommen. */
export function search(s: SearchState, input: string): SearchHit[] {
  const query = fold(input).trim().replace(/\s+/g, ' ');
  if (!query) return [];
  const words = query.split(' ');
  const isGm = s.me?.role === 'gm';
  const watching = cannotOpenBooks(s);
  const books = watching
    ? []
    : builtinDocs()
        .filter((b) => (isGm || !b.monster) && inEdition(b, editionOf(s)))
        .map((b) => b.prepared);
  const own = ownDocs(s)
    .filter((d) => d.kind !== 'compendium' || !watching)
    .map(prepare);
  const ranked = [...own, ...books]
    .filter((p) => words.every((w) => p.hay.includes(w)))
    .map((p) => ({ doc: p.doc, rank: score(p, query, words) }))
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        KIND_ORDER.indexOf(a.doc.kind) - KIND_ORDER.indexOf(b.doc.kind) ||
        a.doc.title.localeCompare(b.doc.title),
    );
  const seen = new Map<HitKind, number>();
  return ranked
    .filter(({ doc: { kind } }) => {
      const n = (seen.get(kind) ?? 0) + 1;
      seen.set(kind, n);
      return n <= (KIND_LIMIT[kind] ?? HIT_LIMIT);
    })
    .slice(0, HIT_LIMIT)
    .map(({ doc }) => {
      return { ...hitOf(doc), detail: detailOf(doc, words) };
    });
}
