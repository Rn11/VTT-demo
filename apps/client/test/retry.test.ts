import { describe, expect, it, vi } from 'vitest';
import { retryWhile } from '../src/lib/retry';

describe('retryWhile', () => {
  it('versucht es nach einem Fehler erneut', async () => {
    const task = vi.fn().mockRejectedValueOnce(new Error('weg')).mockResolvedValue('bild');
    expect(await retryWhile(task, () => true, [0])).toBe('bild');
    expect(task).toHaveBeenCalledTimes(2);
  });

  it('hört auf, sobald niemand das Ergebnis mehr braucht', async () => {
    let wanted = true;
    const task = vi.fn(async () => {
      wanted = false;
      throw new Error('weg');
    });
    expect(await retryWhile(task, () => wanted, [0])).toBeNull();
    expect(task).toHaveBeenCalledTimes(1);
  });
});
