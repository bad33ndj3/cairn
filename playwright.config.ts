import { defineConfig } from '@playwright/test'
import { randomUUID } from 'node:crypto'

// Playwright loads this file again in each worker.
if (!process.env.TEST_WORKER_INDEX || !/^[0-9a-f-]{36}$/.test(process.env.CAIRN_RUN ?? '')) {
  process.env.CAIRN_RUN = randomUUID()
}
export default defineConfig({
  testDir: 'tests',
  // The tests of the fakes themselves (*.test.ts) open no window. Vitest runs them.
  testMatch: '**/*.spec.ts',
  // Measuring time only makes sense on a computer that does nothing else. GitHub does not run it.
  testIgnore: process.env.CAIRN_SPEED === 'off' ? 'speed.spec.ts' : undefined,
  globalSetup: './tests/temporary.ts',
  workers: 1,
  // A forgotten `test.only` would make every part on GitHub pass with one test.
  forbidOnly: !!process.env.CI,
  // Opening large files and publishing a review can take longer with two worktrees in use.
  expect: { timeout: 15_000 },
  timeout: 60_000,
  reporter: [['list'], ['./tests/report.ts']],
  outputDir: '.verify/evidence/' + process.env.CAIRN_RUN,
})
