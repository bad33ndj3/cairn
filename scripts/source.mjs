import { createHash } from 'node:crypto'
import { globSync, readFileSync } from 'node:fs'

// Include local edits, even new files that are not in Git yet.
const hash = createHash('sha256')
for (const path of globSync(['src/**/*.*', 'scripts/*.mjs', 'tests/fake-gitlab.ts', 'design/tokens.json', 'package*.json']).sort()) {
  if (path !== 'src/renderer/tokens.css') hash.update(path).update(readFileSync(path))
}
export default hash.digest('hex')
