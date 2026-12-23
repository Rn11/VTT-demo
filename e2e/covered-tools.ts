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

/** Paare von Bedienfeldern, deren Flächen sich überschneiden. */
export const overlapping = (page: Page, selectors: string[]) =>
  page.evaluate((all) => {
    const boxes = all.map((name) => ({
      name,
      box: document.querySelector(name)!.getBoundingClientRect(),
    }));
    return boxes.flatMap((a, i) =>
      boxes
        .slice(i + 1)
        .filter(
          (b) =>
            a.box.left < b.box.right &&
            b.box.left < a.box.right &&
            a.box.top < b.box.bottom &&
            b.box.top < a.box.bottom,
        )
        .map((b) => `${a.name} / ${b.name}`),
    );
  }, selectors);
