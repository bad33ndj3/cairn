// Proves on a Mac of GitHub that cairn updates itself from the real releases: an old cairn in /Applications finds the
// newest release, downloads it, and is that version after it quits. The window tests use an invented feed and folder instead.
// Run, only in GitHub Actions: node scripts/real-update.mjs <owner>/<repo>
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

const target = '/Applications/cairn.app'
const [repo] = process.argv.slice(2)
if (!/^[\w.-]+\/[\w.-]+$/.test(repo ?? '')) throw new Error('Usage: node scripts/real-update.mjs <owner>/<repo>')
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
  while (!done()) {
    if (Date.now() > end) throw new Error(`Not within ${minutes} minutes: ${what}`)
    await sleep(1000)
  }
  console.log(`Yes: ${what}`)
}

const feed = `https://github.com/${repo}/releases/latest/download/cairn-darwin-${process.arch}.json`
const answer = await fetch(feed)
if (!answer.ok) throw new Error(`No feed at ${feed}: HTTP ${answer.status}`)
const { version } = await answer.json()
console.log(`The newest release is ${version}`)

// The same app with an old version. It has the real feed, as a release has.
const before = readFileSync('package.json', 'utf8')
try {
  writeFileSync('package.json', JSON.stringify({ ...JSON.parse(before), version: '0.0.1' }, null, 2) + '\n')
  execFileSync('npm', ['run', 'mac'], { stdio: 'inherit', env: { ...process.env, CAIRN_UPDATE_FEED: feed } })
} finally {
  writeFileSync('package.json', before)
}
run('/usr/bin/ditto', 'out/cairn.app', target)

const folder = join(homedir(), 'Library/Application Support/cairn/update')
run('/usr/bin/open', target)
await until('the old cairn runs', 1, running)
// The zip goes away when it is unpacked. The checks of the signature come after that and take seconds.
await until(`cairn downloaded ${version} without a question`, 10, () => existsSync(join(folder, version, 'cairn.app')) && !readdirSync(folder).some((name) => name.endsWith('.zip')))
await sleep(20_000)
if (!existsSync(join(folder, version, 'cairn.app'))) throw new Error('cairn refused the download')
if (plist(target, 'CFBundleShortVersionString') !== '0.0.1') throw new Error('cairn changed before it quit')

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
console.log(`cairn updated itself from 0.0.1 to ${version}`)
