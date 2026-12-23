// Writes the picture of the band, so the app does not have to compute it at every start.
// Run it after a change to the land: node scripts/height-map.mjs. A rule test fails while the file is not the newest.
import { writeFileSync } from 'node:fs'
import { heightMap, round, tile } from '../src/shared/height-map.ts'

const lines = Object.entries({ tile, round, ...heightMap() }).map(([name, value]) => `export const ${name} = ${JSON.stringify(value)}`)
writeFileSync('src/shared/height-map.made.ts', `// Made by scripts/height-map.mjs from src/shared/height-map.ts. Do not change it by hand.\n${lines.join('\n')}\n`)
