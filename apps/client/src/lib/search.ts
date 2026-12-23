import { BUILTIN_ENTRIES, fold, getTemplate, localizeEntry } from '@vtt/shared';
import type { CompendiumEntry, CompendiumKind } from '@vtt/shared';
import { lang, sheetText, t, type TextKey } from '../i18n';
import type { IconName } from '../components/Icon';
import { plainText } from './markdown';
import { RULE_GROUP_LABEL, rulesFor, rulesSystem } from './rules';
import type { GameState } from './store';

/** Höchstens so viele Treffer zeigen, davon Kompendium und Regelhilfe. */
const HIT_LIMIT = 40;
const KIND_LIMIT: Partial<Record<HitKind, number>> = { compendium: 15, rule: 10 };
/** Länge des Textausschnitts und Vorlauf vor der Fundstelle. */
const SNIPPET_LENGTH = 90;
const SNIPPET_LEAD = 25;

export type HitKind =
  'scene' | 'character' | 'handout' | 'note' | 'pin' | 'journal' | 'table' | 'rule' | 'compendium';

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
  'journal',
  'table',
  'rule',
  'compendium',
];

/** Texte mit Formatierung: im Ausschnitt ohne deren Zeichen. */
const FORMATTED: ReadonlySet<HitKind> = new Set(['handout', 'note', 'pin', 'journal', 'rule']);

const COMPENDIUM_LABEL: Record<CompendiumKind, TextKey> = {
  monster: 'compMonsters',
  item: 'compItems',
  spell: 'compSpells',
};

const compendiumDoc = (e: CompendiumEntry): Doc => ({
  kind: 'compendium',
  id: e.id,
  title: lang === 'en' && e.nameEn ? e.nameEn : e.name,
  otherName: lang === 'en' ? e.name : e.nameEn,
  label: COMPENDIUM_LABEL[e.kind],
  icon: 'books',
  extra: [e.name, e.nameEn, e.meta].join(' '),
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
let builtin: { monster: boolean; prepared: Prepared }[] | null = null;
const builtinDocs = () =>
  (builtin ??= BUILTIN_ENTRIES.map((e) => ({
    monster: e.kind === 'monster',
    prepared: prepare(compendiumDoc(localizeEntry(e, lang))),
  })));

export type SearchState = Pick<
  GameState,
  | 'me'
  | 'adventure'
  | 'players'
  | 'scenes'
  | 'characters'
  | 'handouts'
  | 'notes'
  | 'journal'
  | 'rollTables'
  | 'compendium'
>;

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
        c.ownerPlayerId ? (s.players[c.ownerPlayerId]?.name ?? '') : '',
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
    ...Object.values(s.journal).map((j): Doc => ({
      kind: 'journal',
      id: j.id,
      title: j.title,
      label: 'tabJournal',
      icon: 'book',
      extra: '',
      body: j.body,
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
    ...rulesFor(rulesSystem(s), isGm).map((r): Doc => ({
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
}

const linkTarget = (doc: Doc): LinkTarget => ({
  hit: hitOf(doc),
  names: [doc.title, doc.otherName ?? ''].filter((n) => n.trim() !== ''),
});

let builtinLinks: { monster: boolean; target: LinkTarget }[] | null = null;

/** Mögliche Ziele, Eigenes vor Kompendium. Kartennotizen und Regelhilfe zählen nicht dazu. */
export function linkTargets(s: SearchState): LinkTarget[] {
  const isGm = s.me?.role === 'gm';
  const own = ownDocs(s).filter((d) => d.kind !== 'pin' && d.kind !== 'rule');
  if (cannotOpenBooks(s)) return own.filter((d) => d.kind !== 'compendium').map(linkTarget);
  builtinLinks ??= builtinDocs().map((b) => ({
    monster: b.monster,
    target: linkTarget(b.prepared.doc),
  }));
  return [
    ...own.map(linkTarget),
    ...builtinLinks.flatMap((b) => (b.monster && !isGm ? [] : [b.target])),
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
    : builtinDocs().flatMap((b) => (b.monster && !isGm ? [] : [b.prepared]));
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
