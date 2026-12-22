import { configDefaults, defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { RESEARCH_TESTS } from './vitest.research.config';
// @ts-expect-error a plain .mjs build helper, no types
import { dataVersion } from './scripts/static-data.mjs';

export default defineConfig({
  plugins: [tailwindcss(), react()],
  // Content hashes of the static data: the client puts them into data URLs
  // (src/data/staticUrl.ts), which vercel.json then caches as immutable.
  define: {
    __DATA_V__: JSON.stringify(dataVersion('public/data')),
    __BUILDS_V__: JSON.stringify(dataVersion('public/builds')),
  },
  server: {
    port: 5173,
  },
  preview: {
    port: 4173,
  },
  test: {
    // Retired item/build research (ТЗ №77) is kept for reference only and is
    // never part of the active test suite.
    // Frozen STRATZ research suites (FIX9–FIX17) pin the hashes of the
    // FIX-era public/data snapshot and generator, so every scheduled data
    // refresh would fail them and never be published. They run separately:
    // `npm run test:research`.
    exclude: [...configDefaults.exclude, 'archive/**', ...RESEARCH_TESTS],
  },
});
