import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { APP_VERSION } from '@vtt/shared';
import { RELEASES } from '../src/i18n/changelog';

it('oberste Ausgabe der Änderungsliste ist die laufende Version', () => {
  expect(RELEASES[0]!.version).toBe(APP_VERSION);
});

it('CHANGELOG.md enthält jede Ausgabe wortgleich', () => {
  const file = readFileSync(new URL('../../../CHANGELOG.md', import.meta.url), 'utf8');
  for (const r of RELEASES) {
    expect(file).toContain(`## ${r.version} (${r.date})\n\n${r.intro[0]}\n`);
    for (const s of r.sections)
      expect(file).toContain(`### ${s.title[0]}\n\n${s.items.map(([de]) => `- ${de}\n`).join('')}`);
  }
});
