import { t } from '../i18n';

const STEP = 1000;
const UNITS = ['kB', 'MB', 'GB', 'TB'];

/** Byte lesbar: „820 kB“, „12,4 MB“. */
export function fileSize(bytes: number): string {
  let value = bytes / STEP;
  let unit = 0;
  while (value >= STEP && unit < UNITS.length - 1) {
    value /= STEP;
    unit += 1;
  }
  const digits = unit === 0 || value >= 100 ? 0 : 1;
  const rounded = unit === 0 && bytes > 0 ? Math.max(1, value) : value;
  const text = rounded.toLocaleString(t('timeLocale'), { maximumFractionDigits: digits });
  return `${text} ${UNITS[unit]}`;
}
