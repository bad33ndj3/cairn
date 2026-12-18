// A release starts from a tag that equals the version in package.json. Run: node scripts/release-tag.mjs v0.2.1
import { readFileSync } from 'node:fs'

const tag = process.argv[2] ?? ''
const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
if (tag !== `v${version}`) {
  console.error(`The tag ${tag || '(none)'} does not match package.json, which says ${version}. Bump the version in a pull request first, or tag v${version}.`)
  process.exit(1)
}
console.log(`Tag ${tag} matches package.json`)
