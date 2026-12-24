import {
  handDice,
  isHandMessage,
  type ClientMessage,
  type HandDie,
  type HandMessage,
  type HandPart,
  type ServerMessage,
} from '@vtt/shared';
import { deviceSwitch } from './deviceSetting';

/** Echte Würfel: Eingabe der Augen für Würfe, nach denen der Server fragt (shared/hand.ts). */
export type DiceAsk = Extract<ServerMessage, { type: 'dice.ask' }>;

/** Pro Gerät: Die Spielleitung trägt die Augen ihrer eigenen Würfe ein. */
export const useGmDice = deviceSwitch('vtt.gmDice', () => false);

/** Wurf der Spielleitung: auf Wunsch nach den Augen fragen lassen. */
export const askForDice = (msg: ClientMessage, isGm: boolean): ClientMessage =>
  isGm && useGmDice.getState().on && isHandMessage(msg) && msg.hand === undefined
    ? { ...msg, hand: 'ask' }
    : msg;

export const isLoss = (part: HandPart['part']): boolean =>
  part === 'lossPass' || part === 'lossFail';

/** Beschriftung eines Teils; bei mehreren Schüssen mit Nummer. */
export function partLabel(parts: readonly HandPart[], at: number, label: string): string {
  const { part } = parts[at]!;
  if (parts.filter((x) => x.part === part).length < 2) return label;
  return `${label} ${parts.slice(0, at + 1).filter((x) => x.part === part).length}`;
}

/** Mehr offene Fragen stauen sich nicht an (Knopf vielfach gedrückt). */
const MAX_ASKS = 20;

/** Frage anhängen; derselbe Wurf (Doppelklick) fragt nur einmal. */
export function queueAsk(asks: readonly DiceAsk[], ask: DiceAsk): DiceAsk[] {
  const key = JSON.stringify(ask.msg);
  if (asks.length >= MAX_ASKS || asks.some((a) => JSON.stringify(a.msg) === key)) return [...asks];
  return [...asks, ask];
}

/** Eingaben je Würfel (Text der Felder). */
export type HandInput = Readonly<Record<string, string>>;

const TENS_STEP = 10;

/** Kleinste und größte Zahl, die auf dem Würfel steht. */
export function dieRange(die: HandDie): { min: number; max: number; step: number } {
  if (die.digit === 'unit') return { min: 0, max: 9, step: 1 };
  if (die.digit === 'tens') return { min: 0, max: 90, step: TENS_STEP };
  return { min: 1, max: die.sides, step: 1 };
}

/** Eingabe als Augen fürs Protokoll (Ziffernwürfel: 0 = 10); undefined = leer oder unmöglich. */
export function dieValue(die: HandDie, text: string | undefined): number | undefined {
  if (!text || !/^\d{1,4}$/.test(text.trim())) return undefined;
  const n = Number(text);
  const { min, max, step } = dieRange(die);
  if (n < min || n > max || n % step) return undefined;
  if (!die.digit) return n;
  return (die.digit === 'tens' ? n / TENS_STEP : n) || 10;
}

/** W100 zeigt „00“: auch das ist die 100. */
const shown = (die: HandDie, text: string | undefined): string | undefined =>
  !die.digit && die.sides === 100 && /^0{1,3}$/.test(text?.trim() ?? '') ? '100' : text;

export interface HandForm {
  dice: { die: HandDie; value: number | undefined }[];
  /** Augen in der Folge des Protokolls, null = noch nicht vollständig. */
  values: number[] | null;
}

/** Felder zum Wurf und, sobald alles stimmt, die Augen zum Abschicken. */
export function handForm(parts: DiceAsk['parts'], input: HandInput): HandForm {
  // Der Schlüssel nennt nur den Platz; ob Ziffernwürfel, weiß erst der Würfel selbst.
  const read = (die: HandDie) => dieValue(die, shown(die, input[die.key]));
  const known = new Map<string, number | undefined>();
  let dice = handDice(parts, () => undefined);
  // Jede Runde deckt Würfel auf, die aus den bekannten Augen folgen (Wiederwurf, Explodieren, Krit).
  for (;;) {
    dice.forEach((d) => known.set(d.key, read(d)));
    const next = handDice(parts, (key) => known.get(key));
    const same = next.length === dice.length && next.every((d, i) => d.key === dice[i]!.key);
    dice = next;
    if (same) break;
  }
  const filled = dice.map((die) => ({ die, value: read(die) }));
  const values = filled.flatMap((x) => (x.value === undefined ? [] : [x.value]));
  return { dice: filled, values: values.length === filled.length ? values : null };
}

/** Antwort auf die Frage: derselbe Wurf mit Augen oder „Server würfelt“. */
export const answerAsk = (ask: DiceAsk, hand: number[] | 'server'): HandMessage => ({
  ...ask.msg,
  hand,
});
