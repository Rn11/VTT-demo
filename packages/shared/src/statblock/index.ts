import { parseDnd, type StatblockResult } from './dnd';
import { isShadowdark, parseShadowdark } from './shadowdark';
import { detectLang, toLines } from './text';

export type { StatblockResult } from './dnd';
export type { StatblockGap } from './header';
export { STATBLOCK_MAX_LENGTH } from './text';
export { formatBonuses, parseBonuses } from './bonuses';

/**
 * Werteblock aus eingefügtem Text lesen: D&D 5e (deutsch, englisch) oder die Kurzform von Shadowdark.
 * Rein im Code, ohne fremden Dienst; null = kein Werteblock erkannt (weder RK noch TP).
 */
export function parseStatblock(input: string): StatblockResult | null {
  const lines = toLines(input);
  const lang = detectLang(lines.map((l) => l.text).join('\n'));
  return isShadowdark(lines) ? parseShadowdark(lines, lang) : parseDnd(lines, lang);
}
