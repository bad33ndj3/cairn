import { defineConfig } from '@playwright/test'
import { randomUUID } from 'node:crypto'

// Playwright loads this file again in each worker.
if (!process.env.TEST_WORKER_INDEX || !/^[0-9a-f-]{36}$/.test(process.env.CAIRN_RUN ?? '')) {
  process.env.CAIRN_RUN = randomUUID()
}
export default defineConfig({
  testDir: 'tests',
  globalSetup: './tests/temporary.ts',
  workers: 1,
  // Opening large files and publishing a review can take longer with two worktrees in use.
  expect: { timeout: 15_000 },
  timeout: 60_000,
  reporter: [['list'], ['./tests/report.ts']],
  outputDir: '.verify/evidence/' + process.env.CAIRN_RUN,
})
