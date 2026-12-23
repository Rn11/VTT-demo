import { describe, expect, it } from 'vitest';
import { fileSize } from '../src/lib/fileSize';

describe('Dateigröße', () => {
  it('wählt die passende Einheit', () => {
    expect(fileSize(0)).toBe('0 kB');
    expect(fileSize(12)).toBe('1 kB');
    expect(fileSize(820_400)).toBe('820 kB');
    expect(fileSize(12_440_000)).toBe('12,4 MB');
    expect(fileSize(3_200_000_000)).toBe('3,2 GB');
  });
});
