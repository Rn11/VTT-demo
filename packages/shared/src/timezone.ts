/** Ortszeit in einer IANA-Zeitzone (Terminserien): Wochentag und Uhrzeit überstehen die Zeitumstellung. */

const DAY_MS = 86_400_000;

const formats = new Map<string, Intl.DateTimeFormat>();
/** Obergrenze, damit beliebige Eingaben den Zwischenspeicher nicht füllen. */
const FORMATS_MAX = 50;

function formatFor(tz: string): Intl.DateTimeFormat {
  const known = formats.get(tz);
  if (known) return known;
  const created = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    calendar: 'gregory',
    numberingSystem: 'latn',
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  });
  if (formats.size >= FORMATS_MAX) formats.clear();
  formats.set(tz, created);
  return created;
}

export function isTimeZone(tz: string): boolean {
  try {
    formatFor(tz);
    return true;
  } catch {
    return false;
  }
}

/** Uhr an der Wand in `tz`, gelesen als wäre sie UTC. */
function wallClock(ms: number, tz: string): number {
  const parts = formatFor(tz).formatToParts(ms);
  const num = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((p) => p.type === type)?.value);
  return Date.UTC(
    num('year'),
    num('month') - 1,
    num('day'),
    num('hour'),
    num('minute'),
    num('second'),
  );
}

/** `days` Tage später zur selben Ortszeit; fällt sie in die Umstellungslücke, eine Stunde daneben. */
export function sameLocalTime(ms: number, days: number, tz: string): number {
  const seconds = Math.floor(ms / 1000) * 1000;
  const target = wallClock(seconds, tz) + days * DAY_MS;
  const offsetAt = (at: number) => wallClock(at, tz) - at;
  const guess = target - offsetAt(seconds + days * DAY_MS);
  return target - offsetAt(guess) + (ms - seconds);
}
