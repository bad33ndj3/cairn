// Makes the colors and sizes, then three builds: main (ES module), preload (CommonJS, because the sandbox needs that), renderer.
import { build } from 'vite'
import react from '@vitejs/plugin-react'
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { builtinModules } from 'node:module'
import { resolve } from 'node:path'
import source from './source.mjs'
import { skill } from './skill.mjs'
import { buildOf } from './version.mjs'

/**
 * design/tokens.json is the only source of colors and sizes. `:root` gets the sizes and the colors of the first theme,
 * the default. Each theme then gets its own `[data-theme="<id>"]` block, so setting that attribute is all a theme switch needs.
 */
const tokens = JSON.parse(readFileSync('design/tokens.json', 'utf8'))
const groups = ['spacing', 'radius', 'fontSize', 'lineHeight', 'fontWeight', 'size', 'layer']
const themes = tokens.color.themes.map((theme) => theme.id)
const color = (token, theme) => (typeof token.value === 'string' ? token.value : token.value[theme])
const missing = themes.flatMap((theme) => tokens.color.tokens.filter((t) => typeof color(t, theme) !== 'string').map((t) => `${t.name} in ${theme}`))
if (missing.length) throw new Error(`design/tokens.json: no value for ${missing.join(', ')}`)
const rest = [...tokens.shadow.tokens, ...groups.flatMap((g) => tokens[g].tokens)]
const fonts = Object.entries(tokens.type.families).map(([name, family]) => `  --font-${name}: ${family};`)
const colors = (theme) => tokens.color.tokens.map((t) => `  --${t.name}: ${color(t, theme)};`)
const block = (selector, lines) => `${selector} {\n${lines.join('\n')}\n}\n`
// The text size of the settings page: every text size and the height of a code line grow with it. `[data-text="<id>"]` on <html> picks one.
const sizes = tokens.textSize.sizes
const grows = new Set([...tokens.fontSize.tokens.map((t) => t.name), 'leading-code'])
const value = (t) => (grows.has(t.name) ? `calc(${t.value} * var(--text-scale))` : t.value)
writeFileSync('src/renderer/tokens.css', ['/* Made by scripts/build.mjs from design/tokens.json. */\n',
  block(':root', [...colors(themes[0]), `  --text-scale: ${sizes[0].scale};`, ...rest.map((t) => `  --${t.name}: ${value(t)};`), ...fonts]),
  ...themes.map((theme) => block(`[data-theme="${theme}"]`, colors(theme))),
  ...sizes.map((size) => block(`[data-text="${size.id}"]`, [`  --text-scale: ${size.scale};`]))].join(''))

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
  // The settings page shows which cairn this is.
  define: { __BUILD__: JSON.stringify(buildOf(JSON.parse(readFileSync('package.json', 'utf8')).version)) },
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

// The licenses of the file icons go with the app.
cpSync('src/renderer/file-icons/NOTICE.md', 'dist/renderer/file-icons-NOTICE.md')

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
