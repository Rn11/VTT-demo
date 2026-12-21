import { describe, expect, it } from 'vitest';
import { animationFormat, withAnimation } from '../src';

describe('Format animierter Dateien in der ID', () => {
  it('liest das angehängte Format zurück', () => {
    expect(animationFormat(withAnimation('aB_-9', 'webm'))).toBe('webm');
    expect(animationFormat(withAnimation('aB_-9', null))).toBeNull();
  });

  it('ignoriert unbekannte Anhänge', () => {
    expect(animationFormat('abc~exe')).toBeNull();
    expect(animationFormat('abc~toString')).toBeNull();
  });
});
