import { defineConfig } from 'vitest/config';

// Separate from vite.config.js: the tests need neither the `src` root nor the PWA plugin.
export default defineConfig({
  test: {
    environment: 'jsdom',
    pool: 'threads',
    include: ['tests/**/*.test.js'],
    setupFiles: ['tests/setup.js'],
    restoreMocks: true,
    unstubGlobals: true,
    // main.test.js loads the real Monaco, which imports CSS files from node_modules.
    server: { deps: { inline: [/monaco-editor/] } },
    coverage: {
      provider: 'v8',
      include: ['src/js/**/*.js'],
      reporter: ['text', 'html'],
      thresholds: { 100: true },
    },
  },
});
