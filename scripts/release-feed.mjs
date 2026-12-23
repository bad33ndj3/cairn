// Zips a built cairn.app, writes the feed of its release, as in design decision 4 of the change app-updates, and makes a disk image for people.
// Everything is for the processor of this Mac: arm64 (Apple silicon) or x64 (Intel).
// Run: node scripts/release-feed.mjs out/cairn.app <folder> https://github.com/<owner>/<repo>/releases/download/v<version>
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { readFeed } from '../src/shared/updates.ts'

const [app, folder, base] = process.argv.slice(2)
if (!app || !folder || !/^\w+:\/\/[^/]+\/[\w.-]+\/[\w.-]+\/releases\/download\/v[\w.-]+$/.test(base ?? '') || basename(app) !== 'cairn.app') {
  console.error('Usage: node scripts/release-feed.mjs <path>/cairn.app <folder> https://github.com/<owner>/<repo>/releases/download/v<version>')
  process.exit(2)
}
const version = execFileSync('/usr/bin/plutil', ['-extract', 'CFBundleShortVersionString', 'raw', join(app, 'Contents/Info.plist')], { encoding: 'utf8' }).trim()
if (!base.endsWith(`/v${version}`)) throw new Error(`The app is ${version}, but the address is for ${base.split('/').pop()}`)
execFileSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', app])

mkdirSync(folder, { recursive: true })
const arch = process.arch
if (arch !== 'arm64' && arch !== 'x64') throw new Error(`No release for ${arch}`)
const name = `cairn-${version}-darwin-${arch}.zip`
const zip = join(folder, name)
rmSync(zip, { force: true })
// --keepParent: the zip holds cairn.app itself, the way the updater unpacks it.
execFileSync('/usr/bin/ditto', ['-c', '-k', '--keepParent', app, zip])
const bytes = readFileSync(zip)
const release = { version, url: `${base}/${name}`, sha256: createHash('sha256').update(bytes).digest('hex'), size: bytes.length }

// The app reads the feed with this rule. A feed that it would refuse is not published.
const address = base.replace(/\/download\/[^/]+$/, `/latest/download/cairn-darwin-${arch}.json`)
if (JSON.stringify(readFeed(release, address)) !== JSON.stringify(release)) throw new Error('cairn would refuse this feed')
writeFileSync(join(folder, `cairn-darwin-${arch}.json`), JSON.stringify(release, null, 2) + '\n')

// The disk image: cairn.app and a link to Applications, to drag it there. Its name has no version, so a link to the latest one stays the same.
const image = join(folder, `cairn-mac-${arch}.dmg`)
const stage = mkdtempSync(join(tmpdir(), 'cairn-dmg-'))
execFileSync('/usr/bin/ditto', [app, join(stage, 'cairn.app')])
symlinkSync('/Applications', join(stage, 'Applications'))
rmSync(image, { force: true })
execFileSync('/usr/bin/hdiutil', ['create', '-volname', `cairn ${version}`, '-srcfolder', stage, '-format', 'UDZO', '-quiet', image])
rmSync(stage, { recursive: true, force: true })
console.log(`Made ${zip} (${bytes.length} bytes), its feed and ${image}`)
