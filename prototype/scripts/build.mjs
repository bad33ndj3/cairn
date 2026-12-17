// Three production builds: main (ES module), preload (CommonJS, because the sandbox needs that), renderer.
import { build } from 'vite'
import react from '@vitejs/plugin-react'
import { builtinModules } from 'node:module'

const node = { external: ['electron', ...builtinModules, /^node:/] }
const shared = { configFile: false, logLevel: 'warn' }

await build({
  ...shared,
  build: {
    outDir: 'dist/main',
    target: 'node24',
    lib: { entry: 'src/main/main.ts', formats: ['es'], fileName: () => 'main.js' },
    rollupOptions: node,
  },
})
await build({
  ...shared,
  build: {
    outDir: 'dist/preload',
    lib: { entry: 'src/main/preload.ts', formats: ['cjs'], fileName: () => 'preload.cjs' },
    rollupOptions: node,
  },
})
await build({
  ...shared,
  root: 'src/renderer',
  plugins: [react()],
  worker: { format: 'es' },
  build: {
    outDir: '../../dist/renderer',
    emptyOutDir: true,
    chunkSizeWarningLimit: 5000,
    target: 'esnext',
    modulePreload: { polyfill: false },
    rollupOptions: { input: ['src/renderer/index.html', 'src/renderer/diagram.html'] },
  },
})
