import { test as base } from '@playwright/test';

export { expect } from '@playwright/test';
export type { BrowserContext, Page, WebSocketRoute } from '@playwright/test';

/**
 * `test` mit Aufräumen: Kontexte, die ein Test selbst per `browser.newContext()` öffnet, schließt
 * Playwright nicht. Vergessene Spieltisch-Seiten liefen sonst weiter (Software-WebGL, WebSocket)
 * und bremsten alle folgenden Tests im selben Browser aus – so wurde z. B. der Dunkelheits-Test
 * nach zugaenglichkeit.spec wacklig. Kontexte aus `beforeAll` (table.spec) bleiben unberührt.
 */
export const test = base.extend<{ closeLeakedContexts: void }>({
  closeLeakedContexts: [
    async ({ browser }, use) => {
      const before = new Set(browser.contexts());
      await use();
      const leaked = browser.contexts().filter((c) => !before.has(c));
      await Promise.all(leaked.map((c) => c.close()));
    },
    { auto: true },
  ],
});
