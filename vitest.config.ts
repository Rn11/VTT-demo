import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['packages/*/test/**/*.test.ts', 'apps/*/test/**/*.test.ts'],
    environment: 'node',
    // Servertests brauchen in der CI regulär 3–4 s; 5 s (Vorgabe) reißt schon ein kurzer Aussetzer.
    testTimeout: 20_000,
  },
});
