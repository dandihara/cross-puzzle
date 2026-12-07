import { defineConfig } from '@playwright/test';

// Isolated mobile engine coverage; native iPhone keyboard/IME remains a device check.
export default defineConfig({
  testDir: './e2e',
  testMatch: ['qa-independent.spec.ts', 'rules.spec.ts', 'boards.spec.ts', 'arcade.spec.ts', 'avatar-clipping.spec.ts', 'crossword-update.spec.ts', 'buttons.spec.ts', 'new-arcade.spec.ts'],
  grep: /independent |generated upper-right|Gomoku touch confirmation|answer panel follows|changing lower clothes|Korean-only|hint stock survives|wardrobe entry keeps|new arcade/,
  workers: 1,
  timeout: 60000,
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:8899',
    browserName: 'webkit',
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  reporter: 'list',
});
