import {
  areaForSpell,
  DEFAULT_EDITION,
  damagedTargets,
  type DamageType,
  type Message,
  type SaveOutcome,
  type SpellArea,
  type Token,
} from '@vtt/shared';
import { create } from 'zustand';

/*
 * Kurze Zaubereffekte auf der Karte: abgeleitet aus Nachrichten und Zustand, die dieser Browser
 * ohnehin bekommt (Server filtert pro Empfänger). Darum verraten sie keine verdeckten Treffer.
 */

/** Waffenschaden bleibt ohne Effekt, dort genügt das Aufblitzen der Figur. */
type PhysicalDamage = 'bludgeoning' | 'piercing' | 'slashing';
export type SpellElement = Exclude<DamageType, PhysicalDamage>;
/** `plain`: Fläche ohne (bekannte) Schadensart, in ihrer eigenen Farbe. */
export type FxKind = SpellElement | 'heal' | 'plain';

export type FxCue =
  /** `afterDice`: erst zeigen, wenn die 3D-Würfel liegen. */
  | { type: 'token'; kind: FxKind; tokenId: string; afterDice: boolean }
  | { type: 'area'; kind: FxKind; areaId: string };

/** Ausschnitt des Spielzustands, aus dem Effekte abgeleitet werden. */
export interface FxView {
  me: unknown;
  messages: readonly Message[];
  tokens: Readonly<Record<string, Token>>;
  /** Figuren nach zurückgenommenem Schaden (siehe Store). */
  quietTokens?: Readonly<Record<string, Token>> | null;
  scenes: Readonly<Record<string, { areas?: readonly SpellArea[] }>>;
}

/** So weit zurück darf die Ansage „… wirkt Feuerwand“ vor ihrer Fläche liegen (Nachrichten). */
const CAST_LOOKBACK = 5;

const PHYSICAL: ReadonlySet<DamageType> = new Set<PhysicalDamage>([
  'bludgeoning',
  'piercing',
  'slashing',
]);

const isElement = (type: DamageType): type is SpellElement => !PHYSICAL.has(type);

const elementOf = (type: DamageType | undefined): SpellElement | null =>
  type && isElement(type) ? type : null;

/** Neu gewürfelte Rettungen, bei denen Schaden ankommt. */
function saveHits(before: Message | undefined, m: Message): string[] {
  const { save, roll } = m;
  if (!save || !roll) return [];
  const old = new Map<string, SaveOutcome>(
    before?.save?.targets.map((x) => [x.tokenId, x.outcome]),
  );
  return save.targets
    .filter((x) => x.outcome === 'fail' || (x.outcome === 'success' && save.half))
    .filter((x) => (old.get(x.tokenId) ?? 'pending') === 'pending')
    .map((x) => x.tokenId);
}

function messageCues(prev: FxView, next: FxView): FxCue[] {
  if (next.messages === prev.messages) return [];
  const cues = (type: DamageType | undefined, ids: string[], afterDice: boolean): FxCue[] => {
    const kind = elementOf(type);
    return kind ? ids.map((tokenId) => ({ type: 'token', kind, tokenId, afterDice })) : [];
  };
  const last = next.messages.at(-1);
  const appended = last && prev.messages.at(-1) === next.messages.at(-2) ? last : null;
  if (appended) {
    const { attack } = appended;
    const hit = attack?.damage ? damagedTargets(attack).map((x) => x.tokenId) : [];
    return [
      ...cues(attack?.damageType, hit, true),
      ...cues(appended.save?.damageType, saveHits(undefined, appended), true),
    ];
  }
  // Gleiche ID, neuer Stand: Rettungswürfe sind eingetroffen.
  const old = new Map(prev.messages.map((m) => [m.id, m]));
  return next.messages.flatMap((m) => {
    const before = old.get(m.id);
    if (!before || before === m) return [];
    return cues(m.save?.damageType, saveHits(before, m), true);
  });
}

/** Gestiegene TP sichtbarer Figuren (nicht durch zurückgenommenen Schaden); neue Höchst-TP (Stufe, Gestalt) sind keine Heilung. */
function healCues(prev: FxView, next: FxView): FxCue[] {
  if (next.tokens === prev.tokens || next.quietTokens === next.tokens) return [];
  return Object.values(next.tokens).flatMap((tok): FxCue[] => {
    const before = prev.tokens[tok.id];
    if (!before || before === tok || before.hp === null || tok.hp === null) return [];
    if (tok.hp <= before.hp || tok.hpMax !== before.hpMax) return [];
    return [{ type: 'token', kind: 'heal', tokenId: tok.id, afterDice: false }];
  });
}

/**
 * Schadensart einer Fläche; Spieler kennen die Wirkung nicht, nur den (sichtbaren) Zaubernamen. Die
 * Farbe folgt der Fassung von 2014 (nur die Klingenbarriere wiche 2024 ab).
 */
function areaKind(a: SpellArea): FxKind {
  const type = a.effect?.damageType ?? areaForSpell(DEFAULT_EDITION, a.name)?.damage?.type;
  return elementOf(type) ?? 'plain';
}

/** Gerade gewirkte Flächen; bloß aufgedeckte (Nebel, neue Sicht) haben keine frische Ansage. */
function areaCues(prev: FxView, next: FxView): FxCue[] {
  const lists = (v: FxView) => [...Object.values(v.scenes), ...Object.values(v.tokens)];
  if (next.scenes === prev.scenes && next.tokens === prev.tokens) return [];
  const known = new Set(lists(prev).flatMap((x) => (x.areas ?? []).map((a) => a.id)));
  const announced = new Set(next.messages.slice(-CAST_LOOKBACK).map((m) => m.text));
  return lists(next)
    .flatMap((x) => x.areas ?? [])
    .filter((a) => !known.has(a.id) && announced.has(a.name))
    .map((a) => ({ type: 'area', kind: areaKind(a), areaId: a.id }));
}

/** Effekte für eine Zustandsänderung; nach Neuladen/Wiederverbinden (neues `me`) keine. */
export function spellFxFor(prev: FxView, next: FxView): FxCue[] {
  if (next.me !== prev.me || !prev.me) return [];
  return [...messageCues(prev, next), ...healCues(prev, next), ...areaCues(prev, next)];
}

const KEY = 'vtt.spellFx';

function initial(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
}

/** Pro Gerät: Zaubereffekte an/aus („Weniger Bewegung“ schaltet sie zusätzlich ab). */
export const useSpellFx = create<{ on: boolean; toggle(): void }>((set, get) => ({
  on: initial(),
  toggle() {
    const on = !get().on;
    try {
      localStorage.setItem(KEY, on ? 'on' : 'off');
    } catch {
      /* gilt dann nur bis zum Neuladen */
    }
    set({ on });
  },
}));
