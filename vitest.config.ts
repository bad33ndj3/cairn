import { defineConfig } from 'vitest/config'
// The time only stops a test that hangs. It says nothing about speed: an Intel Mac of GitHub is much slower than a computer of a developer.
export default defineConfig({ test: { globalSetup: './tests/temporary.ts', testTimeout: 30_000, include: ['src/**/*.test.ts', 'tests/**/*.test.ts'] } })
