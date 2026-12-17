import { defineConfig } from '@playwright/test'
import { randomUUID } from 'node:crypto'

// Playwright loads this file again in each worker.
if (!process.env.TEST_WORKER_INDEX) process.env.CAIRN_RUN = randomUUID()
export default defineConfig({
  testDir: 'tests',
  globalSetup: './tests/temporary.ts',
  workers: 1,
  timeout: 60_000,
  reporter: [['list'], ['./tests/report.ts']],
  outputDir: '.verify/evidence/' + process.env.CAIRN_RUN,
})
