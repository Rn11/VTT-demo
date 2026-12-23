import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { APP_VERSION } from '@vtt/shared';

it('Versionsnummer steht überall gleich', () => {
  for (const dir of ['', 'packages/shared/', 'apps/server/', 'apps/client/']) {
    const url = new URL(`../../../${dir}package.json`, import.meta.url);
    const { version } = JSON.parse(readFileSync(url, 'utf8')) as { version: string };
    expect(version, `${dir}package.json`).toBe(APP_VERSION);
  }
});
