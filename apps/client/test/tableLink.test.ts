import { describe, expect, it } from 'vitest';
import { tableLinkPath } from '../src/lib/tableLink';

const HOME = 'https://tisch.example';

describe('tableLinkPath', () => {
  it('nimmt Einladung, persönlichen Link, Mitleitung und Tisch dieses Servers', () => {
    for (const path of ['/join/abc', '/rejoin/x-1', '/cogm/k', '/a/adv1'])
      expect(tableLinkPath(` ${HOME}${path} `, HOME)).toBe(path);
  });

  it('lehnt fremde Server, andere Seiten und Unsinn ab', () => {
    for (const bad of [
      'https://boese.example/join/abc',
      `${HOME}/api/me`,
      `${HOME}/join/a/b`,
      `${HOME}/`,
      'javascript:alert(1)',
      'hallo',
      '',
    ])
      expect(tableLinkPath(bad, HOME), bad).toBeNull();
  });
});
