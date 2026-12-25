import type { BuffKey } from './buffs';
import { applyAdvantage, type Advantage, type RollResult } from './dice';
import { rageMode } from './rage';
import type { Edition } from './edition';
import { exhaustionLevel, exhaustionMode, exhaustionTerm } from './exhaustion';
import { abilityModifier, fieldBonus, getTemplate } from './sheets';
import type { Character, Condition } from './types';
import type { DamageType, Defense } from './damage';
import { magicValues, spellMagic } from './magic';
import type { SheetItem } from './types';
import type { EmpowerOffer } from './metamagic';

/**
 * Zauber mit Rettungswurf (D&D 5e): Ziele würfeln W20 + Rettungswurfbonus gegen den SG.
 * Misslungen = voller Schaden, gelungen = halber (bzw. kein) Schaden.
 */

/** Attribute in Reihenfolge STR, GES, KON, INT, WEI, CHA. */
export const SAVE_ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;
export type SaveAbility = (typeof SAVE_ABILITIES)[number];

/** Höchstzahl Ziele eines Zaubers. */
export const SAVE_MAX_TARGETS = 20;

/** Zustände, die ein Zauber bei misslungener Rettung setzen darf (kein „tot“ o. Ä.). */
export const SAVE_CONDITIONS = [
  'paralyzed',
  'stunned',
  'unconscious',
  'frightened',
  'charmed',
  'restrained',
  'poisoned',
  'blinded',
  'prone',
  'turned',
] as const satisfies readonly Condition[];
export type SaveCondition = (typeof SAVE_CONDITIONS)[number];

/** Höchstdauer eines Zustands in Runden (10 Runden = 1 Minute). */
export const SAVE_MAX_ROUNDS = 100;
/** Runden je Minute (eine Runde = 6 Sekunden). */
export const ROUNDS_PER_MINUTE = 10;

/**
 * Zustand bei misslungenem Rettungswurf. `rounds` fehlt = bleibt, bis die SL ihn entfernt;
 * `repeat` = Ziel wiederholt die Rettung am Ende jedes eigenen Zugs.
 */
export interface SaveEffect {
  condition?: SaveCondition;
  rounds?: number;
  repeat?: boolean;
  /** Zustand endet, sobald das Ziel Schaden nimmt. */
  fragile?: boolean;
  /** Wer daneben steht, rüttelt das Ziel mit einer Aktion wach. */
  shake?: boolean;
  /** Erst kampfunfähig; der Zustand kommt mit dem zweiten Misserfolg am Ende des nächsten Zugs. */
  deepen?: boolean;
}

/** Rettungswurf eines Zaubers/einer Fähigkeit; `dc` fehlt = SG vom Bogen. */
export interface SpellSave extends SaveEffect {
  ability: SaveAbility;
  half: boolean;
  dc?: number;
}

export type SaveOutcome = 'pending' | 'success' | 'fail';

export interface SaveTarget {
  tokenId: string;
  name: string;
  outcome: SaveOutcome;
  /** Rettungswurf (W20 + Bonus); null = noch offen bzw. für Spieler verdeckt. */
  roll: RollResult | null;
  /** Von der Spielleitung gewürfelt: Spieler sehen nur das Ergebnis. */
  byGm?: boolean;
  /** Ziel war für Spieler unsichtbar: nur die SL sieht diesen Eintrag. */
  secret?: boolean;
  /** Abwehr des Ziels gegen die Schadensart (nur SL-Ansicht). */
  defense?: Defense;
  /** Misslungen, per legendärer Resistenz doch bestanden. */
  legendary?: boolean;
  /** Spieler kennen den Namen nicht (nur Server und SL). */
  unknown?: boolean;
  /** Vorteil bzw. Nachteil aus dem Zauber (Gesteigert) oder einem Merkmal (nur Server und SL). */
  mode?: Exclude<Advantage, 'normal'>;
  /** Behutsamer Zauber: ohne Wurf bestanden. */
  spared?: boolean;
  /** Behutsamer Zauber (2024): auch kein halber Schaden. */
  unharmed?: boolean;
  /** Entrinnen: bei Erfolg kein Schaden, bei Misserfolg der halbe; bei Gegnern nur für die SL. */
  evasion?: 'open' | 'secret';
}

export interface SaveResult extends SaveEffect {
  dc: number;
  ability: SaveAbility;
  half: boolean;
  targets: SaveTarget[];
  /** Schadensart des Zaubers. */
  damageType?: DamageType;
  /** Dauerwirkung an Zielen mit misslungener Rettung. */
  buff?: BuffKey;
  /** Zauberfläche, Falle auf Wunsch: Schaden wendet der Server nach dem Wurf selbst an. */
  auto?: boolean;
  /** Nachricht des Zaubers, an dessen Konzentration Zustände hängen (fehlt = diese). */
  source?: string;
  /** Verlängerter Zauber: Faktor für die Dauer von `buff`. */
  buffFactor?: number;
  /** Untote zerstören: Wer scheitert und höchstens diesen HG hat, vergeht. */
  destroy?: number;
  /** Zustand endet, wenn der Zug dieses Kampfteilnehmers beginnt (nur Server und SL). */
  until?: string;
  /** Betäubender Schlag (2024): Wer besteht, ist bis dahin erschüttert. */
  shaken?: boolean;
  /** Treffer, aus dem der Zustand kommt: Dessen Schaden beendet ihn nicht (nur Server und SL). */
  cause?: string;
  /** Im Zug nur eines (Bewegung, Aktion, Bonusaktion): im nächsten bzw. solange der Zustand hält. */
  daze?: true;
  /** „Verstärkter Zauber“ noch offen (nur Wirker und SL). */
  empower?: EmpowerOffer;
  /** Zauber oder andere magische Wirkung (Magieresistenz). */
  magic?: true;
}

/** Vorlagen, deren Bögen Zauber-SG und Rettungswürfe kennen. */
export const SAVE_TEMPLATES: ReadonlySet<string> = new Set(['dnd5e']);

const DE_ABILITY: Record<string, SaveAbility> = {
  st: 'str',
  ge: 'dex',
  ko: 'con',
  in: 'int',
  we: 'wis',
  ch: 'cha',
};

/** Halber Schaden bei Erfolg; nicht „innerhalb“ und nicht „bis zur halben Bewegungsrate“. */
const HALF =
  /(?<!andert|einein|inner|außer|ober|unter|des|wes)halb(?!\p{L}*\s+(?:bewegung|geschwindigkeit|flug|deckung))|half(?!\s+(?:(?:its|their|your|his|her)\s+)?(?:\p{L}+\s+)?(?:speed|cover))|die hälfte(?! (?:der|ihrer|seiner) (?:bewegung|geschwindigkeit|flug))/iu;

/** Schreibweise von 2024: „… Misserfolg: 28 (8W6) Feuer. Erfolg: Halber Schaden.“ */
const ON_FAIL = /(?:Misserfolg|Failure)\s*:/;
const ON_SUCCESS = /(?<!\p{L})(?:Erfolg|Success)\s*:/u;
/** Strengere Folge eines deutlichen oder zweiten Misserfolgs: ansagen, nicht automatisch. */
const WORSE_FAIL = /(?:Misserfolg um|Failure by)\s|(?:Zweiter Misserfolg|Second Failure)\s*:/;
/** „Wenn das Ziel höchstens 20 Trefferpunkte hat, …“ trifft nicht jeden, der scheitert. */
const BY_HP = /(?:Wenn|If)\s[^.]*(?:Trefferpunkte|Hit Points)[^.]*\./g;
/** Gilt bei jedem Ausgang: gehört weder zum Misserfolg noch zum Erfolg. */
const EITHER_WAY = /(?:Erfolg oder Misserfolg|Misserfolg oder Erfolg|Failure or Success)\s*:/;

/** Folgen bei Misserfolg und Erfolg; null = in Prosa geschrieben, ohne diese Abschnitte. */
function saveOutcomes(text: string): { fail: string; success: string } | null {
  const own = text.split(EITHER_WAY)[0]!;
  const at = ON_FAIL.exec(own);
  if (!at) return null;
  const [fail = '', success = ''] = own.slice(at.index + at[0].length).split(ON_SUCCESS);
  return { fail: fail.split(WORSE_FAIL)[0]!.replace(BY_HP, ''), success };
}

/** SG direkt am Rettungswurf; „Flucht-SG 14“ davor zählt nicht. */
const SAVE_DC = /(?:Rettungswurf|Saving Throw)\s*:?\s*(?:SG|DC)\s*(\d{1,2})\b/;

/**
 * Rettungswurf aus einem Regeltext lesen („GE-Rettungswurf SG 14 … (halb bei Erfolg)“ bzw.
 * „Dexterity saving throw … DC 14 … half“); null = kein Rettungswurf.
 */
export function parseSave(text: string): SpellSave | null {
  const de = /\b(ST|GE|KO|IN|WE|CH)-Rettungswurf/.exec(text);
  const en = /\b(Str|Dex|Con|Int|Wis|Cha)[a-z]*\s+sav(?:ing throw|e)/i.exec(text);
  const ability = de
    ? DE_ABILITY[de[1]!.toLowerCase()]
    : en
      ? (en[1]!.toLowerCase() as SaveAbility)
      : undefined;
  if (!ability) return null;
  const dcMatch = SAVE_DC.exec(text) ?? /\b(?:SG|DC)\s*(\d{1,2})\b/.exec(text);
  const parts = saveOutcomes(text);
  const half = HALF.test(parts?.success ?? text);
  return {
    ability,
    half,
    ...(dcMatch ? { dc: Number(dcMatch[1]) } : {}),
    ...(parseSecondFailure(text) ?? parseSaveEffect(parts?.fail ?? text)),
  };
}

/** Zustandswörter (deutsch/englisch); früheste Fundstelle im Text gewinnt. */
const CONDITION_WORDS: readonly [RegExp, SaveCondition][] = [
  [/gelähmt|\bparaly[sz]ed/i, 'paralyzed'],
  [/betäubt|\bstunned/i, 'stunned'],
  [/bewusstlos|\bunconscious/i, 'unconscious'],
  [/verängstigt|\bfrightened/i, 'frightened'],
  [/bezaubert|\bcharmed/i, 'charmed'],
  [/festgesetzt|festgehalten|\brestrained/i, 'restrained'],
  [/vergiftet|\bpoisoned/i, 'poisoned'],
  [/\bblind\b|geblendet|\bblinded/i, 'blinded'],
  [/liegend|\bprone/i, 'prone'],
];

const NEXT_TURN =
  /(until the (?:start|end) of)[^.;:]{0,40}next turn|bis zum (Beginn|Ende)[^.;:]{0,20}nächsten Zug/i;

/** „bis zum Ende des nächsten Zugs“: Runden zählen am Zugbeginn herunter, das Ende braucht zwei. */
function turnRounds(text: string): number {
  const m = NEXT_TURN.exec(text);
  if (!m) return 0;
  return /end/i.test(m[1] ?? m[2]!) ? 2 : 1;
}

/** Neue Rettung am Ende jedes Zugs, auch ausgeschrieben wie in Büchern. */
const REPEAT =
  /Wiederholung am Zugende|repeat[^.;]{0,80}end of[^.;]{0,60}turn|end of[^.;]{0,60}turns?,[^.;]{0,40}repeat|wiederhol[^.;]{0,80}Ende[^.;]{0,60}Z[uü]g|Ende[^.;]{0,60}Z[uü]g[^.;]{0,80}wiederhol/i;

/**
 * Zustand bei Misserfolg aus einem Regeltext: „… oder 1 Minute gelähmt; Wiederholung am
 * Zugende“ bzw. „… or paralyzed for 1 minute; repeats the save at the end of each turn“.
 */
export function parseSaveEffect(text: string): SaveEffect {
  let found: { at: number; condition: SaveCondition } | null = null;
  for (const [re, condition] of CONDITION_WORDS) {
    const m = re.exec(text);
    if (m && (!found || m.index < found.at)) found = { at: m.index, condition };
  }
  if (!found) return {};
  const repeat = REPEAT.test(text);
  const minutes =
    /(?<![\p{L}\d])(\d{1,2}|einer?|zehn)\s*(?:Min(?:\.|uten?|utes?)?)(?!\p{L})/iu.exec(text);
  const rounds = /(\d{1,2})\s*(?:Runden?|rounds?)\b/i.exec(text);
  const n = minutes
    ? (/zehn/i.test(minutes[1]!) ? 10 : Number(minutes[1]) || 1) * ROUNDS_PER_MINUTE
    : rounds
      ? Number(rounds[1])
      : repeat
        ? ROUNDS_PER_MINUTE
        : turnRounds(text);
  return {
    condition: found.condition,
    ...(n > 0 ? { rounds: Math.min(n, SAVE_MAX_ROUNDS) } : {}),
    ...(repeat ? { repeat: true } : {}),
    ...parseEndings(text, found.condition),
  };
}

/** „bis es Schaden erleidet“; „neuer Rettungswurf bei Schaden“ ist etwas anderes. */
const ENDS_BY_DAMAGE =
  /(?:bis|wenn) (?:es|sie|er|das Ziel) Schaden erleidet|Schaden oder Wachrütteln|endet bei Schaden|(?:until|if) (?:it|they|the target) takes? (?:any )?damage|until damaged|ends on damage|damage or (?:a shake|being shaken)/i;
const SHAKEN_AWAKE =
  /Wachrütteln|wachgerüttelt|geweckt|zu wecken|shak(?:en|ing) awake|a shake ends|action to (?:shake|wake)|awakened|woken/i;
/** Daran hängen diese Enden; „vergiftet, dazu bewusstlos, bis …“ meint nicht das Gift. */
const ENDING_CONDITIONS: readonly SaveCondition[] = ['unconscious', 'charmed', 'frightened'];

function parseEndings(
  text: string,
  condition: SaveCondition,
): Pick<SaveEffect, 'fragile' | 'shake'> {
  if (!ENDING_CONDITIONS.includes(condition)) return {};
  return {
    ...(ENDS_BY_DAMAGE.test(text) ? { fragile: true } : {}),
    ...(SHAKEN_AWAKE.test(text) ? { shake: true } : {}),
  };
}

const SECOND_FAILURE = /(?:Zweiter Misserfolg|Second Failure)\s*:/;
const FIRST_DAZE = /kampfunfähig|incapacitated/i;
/** Schlaf (2024) in der Kurzfassung des Kompendiums. */
const SLUMBER = /neuer Rettungswurf oder in tiefem Schlaf|new save or in a deep slumber/i;

/** Schlaf (2024), Schlafodem: erst kampfunfähig, beim zweiten Misserfolg bewusstlos; null = anders. */
function parseSecondFailure(text: string): SaveEffect | null {
  if (!FIRST_DAZE.test(text)) return null;
  if (SLUMBER.test(text))
    return {
      condition: 'unconscious',
      rounds: ROUNDS_PER_MINUTE,
      deepen: true,
      ...parseEndings(text, 'unconscious'),
    };
  const at = SECOND_FAILURE.exec(text);
  const effect = at ? parseSaveEffect(text.slice(at.index)) : {};
  return effect.condition === 'unconscious' ? { ...effect, deepen: true } : null;
}

/**
 * Bogen von früher: Der Rettungswurf kennt seine Enden noch nicht, der Text daneben schon.
 * Abgewähltes (`false`) bleibt abgewählt.
 */
export function withEndings<T extends SaveEffect>(save: T, note = ''): T {
  if (save.fragile !== undefined || save.shake !== undefined || save.deepen !== undefined)
    return save;
  const found = parseSecondFailure(note) ?? parseSaveEffect(note);
  if (!found.fragile && !found.shake) return save;
  if (found.deepen && !save.condition) return { ...save, ...found };
  if (found.condition !== save.condition) return save;
  const { fragile, shake } = found;
  return { ...save, ...(fragile ? { fragile } : {}), ...(shake ? { shake } : {}) };
}

/** Nur die Zustandsfelder (für Nachricht und Bogen). */
export function saveEffectOf(s: SaveEffect): SaveEffect {
  if (!s.condition) return {};
  return {
    condition: s.condition,
    ...(s.rounds ? { rounds: s.rounds } : {}),
    ...(s.repeat ? { repeat: true } : {}),
    ...(s.fragile ? { fragile: true } : {}),
    ...(s.shake ? { shake: true } : {}),
    ...(s.deepen ? { deepen: true } : {}),
  };
}

/** Schaden eines Ziels nach Rettungswurf; null = noch offen. */
export function saveDamage(total: number, half: boolean, outcome: SaveOutcome): number | null {
  if (outcome === 'pending') return null;
  if (outcome === 'fail') return Math.max(0, total);
  return half ? Math.floor(Math.max(0, total) / 2) : 0;
}

/** Schaden, den ein Ziel nimmt (Behutsamer Zauber, Entrinnen); null = noch offen. */
export function targetDamage(
  total: number,
  { half }: Pick<SaveResult, 'half'>,
  x: Pick<SaveTarget, 'outcome' | 'unharmed' | 'evasion'>,
): number | null {
  if (!half || !x.evasion) return saveDamage(total, half && !x.unharmed, x.outcome);
  if (x.outcome === 'pending') return null;
  return x.outcome === 'success' ? 0 : Math.floor(Math.max(0, total) / 2);
}

function num(v: unknown): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

const SAVE_FIELD: Record<SaveAbility, string> = {
  str: 'saveStr',
  dex: 'saveDex',
  con: 'saveCon',
  int: 'saveInt',
  wis: 'saveWis',
  cha: 'saveCha',
};

/** Rettungswurfbonus eines Bogens: Feld „Rettungswurf …“, sonst Attributsmodifikator, sonst 0. */
export function saveModifier(
  c: (Pick<Character, 'templateId' | 'values'> & { items?: readonly SheetItem[] }) | null,
  ability: SaveAbility,
): number {
  if (!c) return 0;
  const key = SAVE_FIELD[ability];
  const values = magicValues(c);
  const field = getTemplate(c.templateId)
    .sections.flatMap((s) => s.fields)
    .find((f) => f.key === key);
  if (field) return fieldBonus(field, values[key], values) ?? 0;
  const score = num(values[ability]);
  return score === null ? 0 : abilityModifier(score);
}

/** Attribut hinter einem Bogenfeld für Rettungswürfe; null = kein solches Feld. */
export const saveAbilityOf = (field: string | undefined): SaveAbility | null =>
  SAVE_ABILITIES.find((a) => SAVE_FIELD[a] === field) ?? null;

/**
 * Würfelausdruck für einen Rettungswurf (W20 + Bonus). `mode` = Vorteil/Nachteil aus der Lage
 * (z. B. Ausweichen); Erschöpfung wirkt nach Regelstand mit.
 */
export function saveExpression(
  edition: Edition,
  c: (Pick<Character, 'templateId' | 'values'> & { items?: readonly SheetItem[] }) | null,
  ability: SaveAbility,
  mode: Advantage = 'normal',
): string {
  const mod = saveModifier(c, ability);
  const base = mod === 0 ? 'd20' : `d20${mod < 0 ? mod : `+${mod}`}`;
  const level = exhaustionLevel(c?.values);
  return (
    applyAdvantage(
      base,
      exhaustionMode(edition, rageMode(mode, c?.values, SAVE_FIELD[ability]), level, 'save'),
    ) + exhaustionTerm(edition, level)
  );
}

/** Zauber-SG eines Bogens: Feld `spellDc`, sonst 8 + Übung + bester Modifikator aus IN/WE/CH. */
export function spellDc(
  c: Pick<Character, 'values'> & { templateId?: string; items?: readonly SheetItem[] },
): number {
  const magic = spellMagic(c).dc;
  const own = num(c.values['spellDc']);
  if (own !== null) return own + magic;
  const values = c.templateId ? magicValues({ ...c, templateId: c.templateId }) : c.values;
  const best = Math.max(
    ...(['int', 'wis', 'cha'] as const).map((k) => abilityModifier(num(values[k]) ?? 10)),
  );
  return 8 + (num(values['prof']) ?? 0) + best + magic;
}

/** SG eines Eintrags: eigener (Zauberstab der Feuerbälle: 15), sonst der Zauber-SG des Bogens. */
export const itemSaveDc = (c: Parameters<typeof spellDc>[0], it: Pick<SheetItem, 'save'>): number =>
  it.save?.dc ?? spellDc(c);

const OWN_DC = /\b(?:SG|DC)\s*\d{1,2}\b/;
const WEARER_DC = /zauber-sg|spell save dc/i;

/**
 * Rettungswurf eines Gegenstands, den er anderen aufzwingt: nur mit festem SG oder dem Zauber-SG
 * des Trägers im Text; „Vorteil auf Rettungswürfe“ allein zählt nicht.
 */
export function parseItemSave(text: string): SpellSave | null {
  return OWN_DC.test(text) || WEARER_DC.test(text) ? parseSave(text) : null;
}
