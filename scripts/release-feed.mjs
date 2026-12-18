// Zips a built cairn.app and writes the feed of its release, as in design decision 4 of the change app-updates.
// Run: node scripts/release-feed.mjs out/cairn.app <folder> https://github.com/<owner>/<repo>/releases/download/v<version>
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { makeFeed, readFeed } from '../src/shared/updates.ts'

const [app, folder, base] = process.argv.slice(2)
if (!app || !folder || !/^\w+:\/\/[^/]+\/[\w.-]+\/[\w.-]+\/releases\/download\/v[\w.-]+$/.test(base ?? '') || basename(app) !== 'cairn.app') {
  console.error('Usage: node scripts/release-feed.mjs <path>/cairn.app <folder> https://github.com/<owner>/<repo>/releases/download/v<version>')
  process.exit(2)
}
const version = execFileSync('/usr/bin/plutil', ['-extract', 'CFBundleShortVersionString', 'raw', join(app, 'Contents/Info.plist')], { encoding: 'utf8' }).trim()
if (!base.endsWith(`/v${version}`)) throw new Error(`The app is ${version}, but the address is for ${base.split('/').pop()}`)
execFileSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', app])

mkdirSync(folder, { recursive: true })
const name = `cairn-${version}-darwin-arm64.zip`
const zip = join(folder, name)
rmSync(zip, { force: true })
// --keepParent: the zip holds cairn.app itself, the way the updater unpacks it.
execFileSync('/usr/bin/ditto', ['-c', '-k', '--keepParent', app, zip])
const bytes = readFileSync(zip)
const release = { version, url: `${base}/${name}`, sha256: createHash('sha256').update(bytes).digest('hex'), size: bytes.length }
const feed = makeFeed(release, new Date())

// The app reads the feed with this rule. A feed that it would refuse is not published.
const address = base.replace(/\/download\/[^/]+$/, '/latest/download/cairn-darwin-arm64.json')
if (JSON.stringify(readFeed(feed, address)) !== JSON.stringify(release)) throw new Error('cairn would refuse this feed')
writeFileSync(join(folder, 'cairn-darwin-arm64.json'), JSON.stringify(feed, null, 2) + '\n')
console.log(`Made ${zip} (${bytes.length} bytes) and its feed`)
