import {
  describeTerm,
  germanExpression,
  type CompareOp,
  type DiceTerm,
  CARE_PLACES,
  PURSUITS,
  boutText,
  mindTable,
  unpackEffects,
  unpackImprovements,
  type Message,
  type MessageI18n,
  languageName,
} from '@vtt/shared';
import { de, type Dict } from './de';
import { en } from './en';
import { SHEET_EN } from './sheets-en';

export type TextKey = keyof Dict;
export type Lang = 'de' | 'en';

const STORAGE_KEY = 'vtt.lang';
const dicts: Record<Lang, Dict> = { de, en };

/** Gespeicherte Wahl, sonst Browsersprache (Deutsch für de-*, sonst Englisch). */
export function detectLang(stored: string | null, browser: string | undefined): Lang {
  if (stored === 'de' || stored === 'en') return stored;
  return (browser ?? 'de').toLowerCase().startsWith('de') ? 'de' : 'en';
}

function readStored(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

export const lang: Lang =
  typeof window === 'undefined' ? 'de' : detectLang(readStored(), navigator.language);
const dict: Dict = dicts[lang];
if (typeof document !== 'undefined') document.documentElement.lang = lang;

/** Sprache wechseln: speichern und Seite neu laden (Texte sind nicht reaktiv). */
export function switchLang(): void {
  try {
    localStorage.setItem(STORAGE_KEY, lang === 'de' ? 'en' : 'de');
  } catch {
    /* privates Fenster: Wechsel gilt dann nicht dauerhaft */
  }
  location.reload();
}

/** Text holen und Platzhalter wie {name} ersetzen. */
export function t(key: TextKey, vars?: Record<string, string | number>): string {
  if (!vars) return dict[key];
  // Ein Durchgang mit Funktion: Werte wie `$&` oder `{name}` bleiben wörtlich.
  return dict[key].replace(/\{(\w+)\}/g, (m, k: string) =>
    Object.hasOwn(vars, k) ? String(vars[k]) : m,
  );
}

/** Würfelausdruck für die Anzeige: W (Deutsch) bzw. d (Englisch). */
export function diceExpr(expression: string): string {
  if (lang === 'de') return germanExpression(expression);
  return expression.replace(/[dw]%/gi, 'd100').replace(/[dw]/gi, 'd');
}

const SUCCESS_EN: Record<CompareOp, string> = {
  '>=': 'at least',
  '>': 'above',
  '<=': 'at most',
  '<': 'below',
  '=': 'exactly',
};

/** Beschreibung eines Würfelterms in der aktuellen Sprache. */
export function describeDice(term: DiceTerm): string {
  if (lang === 'de') return describeTerm(term);
  const { reroll, keep, success, factor, tens } = term;
  const parts = [`${term.count > 1 ? term.count : ''}d${term.sides}`];
  if (reroll !== undefined) parts.push(`reroll ${reroll > 1 ? `1 to ${reroll}` : '1'} once`);
  if (term.explode) parts.push(`${term.sides} explodes`);
  if (keep) parts.push(`keep ${keep.mode === 'high' ? 'highest' : 'lowest'} ${keep.count}`);
  if (success) parts.push(`success on ${SUCCESS_EN[success.op]} ${success.value}`);
  if (tens) {
    const dice = `${tens.count} ${tens.mode} ${tens.count > 1 ? 'dice' : 'die'}`;
    parts.push(`${dice}, ${tens.mode === 'bonus' ? 'lowest' : 'highest'} tens counts`);
  }
  if (factor !== undefined) parts.push(`times ${factor}`);
  return parts.join(', ');
}

/** Text aus einer zweisprachigen Tabelle [deutsch, englisch]. */
export const pick = (text: readonly [string, string]): string => text[lang === 'de' ? 0 : 1];

/** Text einer Bogenvorlage (Name, Abschnitt, Feld) in der aktuellen Sprache. */
export function sheetText(german: string): string {
  return lang === 'de' ? german : Object.hasOwn(SHEET_EN, german) ? SHEET_EN[german]! : german;
}

/** Ergebnis der Steigerungsphase mit übersetzten Feldnamen. */
function improvementText({ templateId, list }: MessageI18n['params']): string {
  return unpackImprovements(String(templateId), String(list))
    .map(({ label, from, to }) =>
      t(from === to ? 'improveStays' : 'improveTo', { name: sheetText(label), from, to }),
    )
    .join(', ');
}

const EFFECT: Record<string, TextKey> = {
  san: 'effectSan',
  bond: 'effectBond',
  newBond: 'effectNewBond',
  trained: 'effectTrained',
  cured: 'effectCured',
};

/** Folgen einer Beschäftigung zwischen den Einsätzen (Delta Green). */
function effectsText(packed: string): string {
  const parts = unpackEffects(packed).flatMap(({ key, n }) =>
    Object.hasOwn(EFFECT, key) ? [t(EFFECT[key]!, { n: n > 0 ? `+${n}` : `−${-n}` })] : [],
  );
  return parts.join(', ') || t('effectNone');
}

/** Meldungen mit Schlüsseln statt fertigem Text (Tabellen, Listen) übersetzen. */
function codedParams(key: string, params: MessageI18n['params']): MessageI18n['params'] {
  switch (key) {
    case 'logImprove':
      return { list: improvementText(params) };
    case 'logBoutNow':
    case 'logBoutLater': {
      const bout = String(params['bout']);
      const part = key === 'logBoutNow' ? 'now' : 'later';
      return { bout: pick(boutText(bout, 'name')), text: pick(boutText(bout, part)) };
    }
    case 'logMindTrait': {
      const trait = mindTable(String(params['templateId']))?.[String(params['trait'])];
      return trait ? { trait: pick(trait.name), text: pick(trait.text) } : { text: '' };
    }
    case 'logCare': {
      const place = CARE_PLACES.find((p) => p === params['place']);
      return place ? { place: t(`care_${place}`) } : {};
    }
    case 'logDowntime':
    case 'logDowntimeFor': {
      const pursuit = PURSUITS.find((p) => p === params['pursuit']);
      return {
        list: effectsText(String(params['list'])),
        ...(pursuit ? { pursuit: t(`pursuit_${pursuit}`) } : {}),
      };
    }
    default:
      return {};
  }
}

/** Sprache der Spielwelt („Elfisch“/„Elvish“) in der aktuellen Sprache. */
export const spokenName = (name: string): string => languageName(name, lang);

/** Protokolltext: Systemmeldungen mit Textschlüssel übersetzen, sonst gespeicherter Text. */
export function messageText(m: Pick<Message, 'text' | 'i18n' | 'language'>): string {
  if (m.language?.unknown) return t('languageSpeaks', { language: spokenName(m.language.name) });
  const key = m.i18n?.key;
  if (!key || !Object.hasOwn(dict, key)) return m.text;
  const { params } = m.i18n!;
  return t(key as TextKey, { ...params, ...codedParams(key, params) });
}
