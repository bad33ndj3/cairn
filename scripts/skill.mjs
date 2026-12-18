import { builtinModules } from 'node:module'

/** The script of the skill, as one file without packages. It is in git, because an agent uses it without building cairn. */
export const skill = {
  configFile: false,
  logLevel: 'warn',
  build: {
    outDir: 'skills/reading-order', emptyOutDir: false, copyPublicDir: false, minify: false, target: 'node22',
    lib: { entry: 'src/skill/reading-order.ts', formats: ['es'], fileName: () => 'reading-order.mjs' },
    rollupOptions: { external: [...builtinModules, /^node:/], output: { banner: '// Made by scripts/build.mjs from src/skill/. Do not change this file.' } },
  },
}
