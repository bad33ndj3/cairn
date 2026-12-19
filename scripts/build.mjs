// Makes the colors and sizes, then three builds: main (ES module), preload (CommonJS, because the sandbox needs that), renderer.
import { build } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { builtinModules } from 'node:module'
import { resolve } from 'node:path'
import source from './source.mjs'
import { skill } from './skill.mjs'

/** design/tokens.json is the only source of colors and sizes. This version has the dark theme. */
const tokens = JSON.parse(readFileSync('design/tokens.json', 'utf8'))
const groups = ['spacing', 'radius', 'fontSize', 'lineHeight', 'fontWeight', 'size', 'layer']
const value = (token) => (typeof token.value === 'string' ? token.value : token.value.dark)
const all = [...tokens.color.tokens, ...tokens.shadow.tokens, ...groups.flatMap((g) => tokens[g].tokens)]
const missing = all.filter((token) => typeof value(token) !== 'string')
if (missing.length) throw new Error(`design/tokens.json: no dark value for ${missing.map((t) => t.name).join(', ')}`)
const fonts = Object.entries(tokens.type.families).map(([name, family]) => `  --font-${name}: ${family};`)
writeFileSync('src/renderer/tokens.css', `/* Made by scripts/build.mjs from design/tokens.json. */\n:root {\n${all.map((t) => `  --${t.name}: ${value(t)};`).concat(fonts).join('\n')}\n}\n`)

rmSync('dist', { recursive: true, force: true })
const external = ['electron', ...builtinModules, /^node:/]
// The browser version of this package needs a page. The main process and the worker have none.
const alias = { 'decode-named-character-reference': resolve('node_modules/decode-named-character-reference/index.js') }
const shared = { configFile: false, logLevel: 'warn', resolve: { alias } }

await build({
  ...shared,
  build: { outDir: 'dist/main', target: 'node24', lib: { entry: 'src/main/main.ts', formats: ['es'], fileName: () => 'main.js' }, rollupOptions: { external } },
})
await build({
  ...shared,
  build: { outDir: 'dist/preload', lib: { entry: 'src/preload/preload.ts', formats: ['cjs'], fileName: () => 'preload.cjs' }, rollupOptions: { external } },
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

// The fake GitLab of the tests, as one file that plain Node can start quickly.
await build({
  ...shared,
  build: { outDir: 'out', emptyOutDir: false, target: 'node22', lib: { entry: 'tests/fake-gitlab.ts', formats: ['es'], fileName: () => 'fake-gitlab.mjs' }, rollupOptions: { external } },
})

// A test build checks the committed skill without overwriting local edits.
if (process.env.CAIRN_CHECK) {
  await build({ ...skill, build: { ...skill.build, outDir: 'out' } })
  if (readFileSync('out/reading-order.mjs', 'utf8') !== readFileSync('skills/reading-order/reading-order.mjs', 'utf8')) {
    throw new Error('The reading-order skill is stale. Run npm run build and review its changes.')
  }
} else await build(skill)
writeFileSync('out/source', source)
