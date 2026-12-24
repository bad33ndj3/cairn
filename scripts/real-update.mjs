// Proves on a Mac of GitHub that cairn updates itself from the real releases: an old cairn in /Applications finds the
// newest release, downloads it, and is that version after it quits. The window tests use an invented feed and folder instead.
// Run, only in GitHub Actions: node scripts/real-update.mjs <owner>/<repo> [v<version>]
// With a version, right after its release: the old cairn is the release before it, as users have it.
// Without one, on a branch: the old cairn is this code, with the version 0.0.1.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

const target = '/Applications/cairn.app'
const [repo, tag] = process.argv.slice(2)
if (!/^[\w.-]+\/[\w.-]+$/.test(repo ?? '')) throw new Error('Usage: node scripts/real-update.mjs <owner>/<repo> [v<version>]')
// It installs into /Applications and uses the real data folder, so never on the Mac of a person.
if (process.env.GITHUB_ACTIONS !== 'true' || process.platform !== 'darwin' || existsSync(target)) throw new Error('Only on an empty Mac of GitHub Actions.')

const run = (command, ...args) => execFileSync(command, args, { encoding: 'utf8' }).trim()
const plist = (app, name) => run('/usr/bin/plutil', '-extract', name, 'raw', join(app, 'Contents/Info.plist'))
const running = () => {
  try {
    return Number(run('/usr/bin/pgrep', '-f', '-o', `^${target}/Contents/MacOS/cairn`))
  } catch {
    return 0
  }
}
async function until(what, minutes, done) {
  const end = Date.now() + minutes * 60_000
  const yes = async () => {
    try {
      return await done()
    } catch {
      // During the swap the app is gone for a moment.
      return false
    }
  }
  while (!(await yes())) {
    if (Date.now() > end) throw new Error(`Not within ${minutes} minutes: ${what}`)
    await sleep(1000)
  }
  console.log(`Yes: ${what}`)
}

const feed = `https://github.com/${repo}/releases/latest/download/cairn-darwin-${process.arch}.json`
const latest = async () => {
  const answer = await fetch(feed, { cache: 'no-store' })
  if (answer.ok) return (await answer.json()).version
  if (answer.status !== 404) throw new Error(`The feed answers HTTP ${answer.status}`)
}
let version = await latest()
if (tag) {
  await until(`the feed names ${tag}`, 5, async () => (version = await latest()) === tag.slice(1))
} else if (!version) {
  console.log('::notice::There is no release yet, so there is nothing to update to. This job proved nothing.')
  process.exit(0)
}
console.log(`The newest release is ${version}`)

/** The release before this one, as its users have it. Undefined for the first one. */
async function releaseBefore() {
  const answer = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=20`, { headers: { authorization: `Bearer ${process.env.GH_TOKEN}` } })
  if (!answer.ok) throw new Error(`The list of releases answers HTTP ${answer.status}`)
  const before = (await answer.json()).find((release) => !release.draft && !release.prerelease && release.tag_name !== tag)
  if (!before) return
  const old = before.tag_name.slice(1)
  const zip = before.assets.find((asset) => asset.name === `cairn-${old}-darwin-${process.arch}.zip`)
  if (!zip) throw new Error(`The release ${old} has no zip for ${process.arch}`)
  const file = await fetch(zip.browser_download_url)
  if (!file.ok) throw new Error(`The zip of ${old} answers HTTP ${file.status}`)
  const work = mkdtempSync(join(tmpdir(), 'cairn-before-'))
  writeFileSync(join(work, 'old.zip'), Buffer.from(await file.arrayBuffer()))
  run('/usr/bin/ditto', '-x', '-k', join(work, 'old.zip'), work)
  return join(work, 'cairn.app')
}

/** This code with an old version. It has the real feed, as a release has. */
function buildOld() {
  const before = readFileSync('package.json', 'utf8')
  try {
    writeFileSync('package.json', JSON.stringify({ ...JSON.parse(before), version: '0.0.1' }, null, 2) + '\n')
    execFileSync('npm', ['run', 'mac'], { stdio: 'inherit', env: { ...process.env, CAIRN_UPDATE_FEED: feed } })
  } finally {
    writeFileSync('package.json', before)
  }
  return 'out/cairn.app'
}

run('/usr/bin/ditto', (tag && (await releaseBefore())) || buildOld(), target)
const old = plist(target, 'CFBundleShortVersionString')
if (old === version) throw new Error(`The old cairn is ${version} already`)

const folder = join(homedir(), 'Library/Application Support/cairn/update')
run('/usr/bin/open', target)
await until('the old cairn runs', 1, running)
// The zip goes away when it is unpacked. The checks of the signature come after that and take longer.
await until(`cairn downloaded ${version} without a question`, 10, () => existsSync(join(folder, version, 'cairn.app')) && !readdirSync(folder).some((name) => name.endsWith('.zip')))
await sleep(60_000)
if (!existsSync(join(folder, version, 'cairn.app'))) throw new Error('cairn refused the download')
if (plist(target, 'CFBundleShortVersionString') !== old) throw new Error('cairn changed before it quit')

process.kill(running(), 'SIGTERM')
await until('cairn quit', 1, () => !running())
await until(`${target} is ${version}`, 2, () => existsSync(target) && !existsSync(`${target}.old`) && plist(target, 'CFBundleShortVersionString') === version)
run('/usr/bin/codesign', '--verify', '--deep', '--strict', target)
if (run('/usr/bin/xattr', target).includes('com.apple.quarantine')) throw new Error('The new cairn has the quarantine mark, so macOS would ask')

run('/usr/bin/open', target)
await until('the new cairn runs', 1, running)
await sleep(10_000)
if (!running()) throw new Error('The new cairn stopped')
process.kill(running(), 'SIGTERM')
await until('the new cairn quit', 1, () => !running())
console.log(`cairn updated itself from ${old} to ${version}`)
