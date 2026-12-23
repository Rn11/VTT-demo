import type { Page } from './test';

/** Werkzeugknöpfe, deren Mitte von etwas anderem verdeckt ist. */
export const coveredTools = (page: Page) =>
  page.locator('.map-rail .rail-btn').evaluateAll((buttons) =>
    buttons
      .filter((b) => {
        const r = b.getBoundingClientRect();
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return !b.contains(hit);
      })
      .map((b) => b.getAttribute('aria-label')),
  );
