import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CRAWL,
  advanceCrawl,
  crawlCurrent,
  encounterDue,
  haltedByPause,
  normalizeCrawl,
  pruneCrawl,
  reorderCrawl,
} from '../src';

const start = reorderCrawl(null, ['a', 'b', 'a']);

describe('Erkundungsrunden', () => {
  it('lässt jede Figur einmal dran, dann beginnt die nächste Runde', () => {
    expect(start).toEqual({ round: 1, order: ['a', 'b'], done: [] });
    const first = advanceCrawl(start);
    expect(first).toEqual({ state: { round: 1, order: ['a', 'b'], done: ['a'] }, wrapped: false });
    expect(advanceCrawl(first.state)).toEqual({
      state: { round: 2, order: ['a', 'b'], done: [] },
      wrapped: true,
    });
  });

  it('behält beim Umsortieren, wer schon dran war', () => {
    const s = reorderCrawl(advanceCrawl(start).state, ['c', 'a', 'b']);
    expect(s.done).toEqual(['a']);
    expect(crawlCurrent(s)).toBe('c');
  });

  it('überspringt gelöschte Figuren', () => {
    const s = pruneCrawl(start, (id) => id !== 'a');
    expect(crawlCurrent(s)).toBe('b');
    expect(advanceCrawl(s).wrapped).toBe(true);
  });

  it('prüft Begegnungen nur mit Tabelle und in fälligen Runden', () => {
    expect(encounterDue(DEFAULT_CRAWL, 1)).toBe(false);
    const rules = { ...DEFAULT_CRAWL, tableId: 't', every: 2 };
    expect([1, 2, 3, 4].map((n) => encounterDue(rules, n))).toEqual([false, true, false, true]);
  });

  it('verwirft kaputte Stände und ruht bei angehaltenem Spiel', () => {
    expect(normalizeCrawl(null)).toBeNull();
    expect(normalizeCrawl({ round: 0, order: [], done: [] })).toBeNull();
    expect(haltedByPause({ type: 'crawl.next' })).toBe(true);
  });
});
