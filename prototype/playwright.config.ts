import { defineConfig } from '@playwright/test'
export default defineConfig({ testDir: 'tests', workers: 1, timeout: 120_000, reporter: 'list', outputDir: 'out/test-results' })
