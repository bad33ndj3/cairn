import { defineConfig } from 'vitest/config'
export default defineConfig({ test: { globalSetup: './tests/temporary.ts', include: ['src/**/*.test.ts'] } })
