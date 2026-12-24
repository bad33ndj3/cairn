import { app, session } from 'electron'
import { execFile, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { accessSync, constants, createWriteStream, lstatSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve, sep } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { promisify } from 'node:util'
import { firstCheck, gaveUp, newer, nextCheck, readFeed, type Release, type Tried, type UpdateState, type Updates } from '../shared/updates'

/** The own updater of the change `app-updates`: look, download, check, and swap the app when cairn quits. Only on a Mac. */

const run = promisify(execFile)
const releaseFeed = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/releases\/latest\/download\/cairn-darwin-(arm64|x64)\.json$/
const loopback = /^http:\/\/127\.0\.0\.1:\d+\//

type Where = { feed?: string; target?: string; test: boolean; first: number }

/** Where the feed is, and which app to replace. A test may name both, only on this computer and with its own user data. */
export function updateSettings(env: NodeJS.ProcessEnv, appPath = app.getAppPath()): Where {
  // Only a release build has the address of its feed. `npm start` and `npm run mac` have none.
  const own = JSON.parse(readFileSync(join(appPath, 'package.json'), 'utf8')).updateFeed
  // A release build never takes a feed, a target or a time from a test: every CAIRN_TEST_* is ignored there.
  if (typeof own === 'string' && releaseFeed.test(own)) return { feed: own, target: installed(), test: false, first: firstCheck }
  const feed = env.CAIRN_TEST_FEED
  if (feed === undefined) {
    if (env.CAIRN_TEST_TARGET || env.CAIRN_TEST_FIRST_CHECK) throw new Error('CAIRN_TEST_TARGET and CAIRN_TEST_FIRST_CHECK need CAIRN_TEST_FEED')
    return { target: installed(), test: false, first: firstCheck }
  }
  if (!env.CAIRN_USER_DATA || !loopback.test(feed)) throw new Error('CAIRN_TEST_FEED is only for tests on this computer')
  const first = Number(env.CAIRN_TEST_FIRST_CHECK ?? firstCheck)
  if (!Number.isSafeInteger(first) || first < 0) throw new Error('CAIRN_TEST_FIRST_CHECK is a number of milliseconds')
  const target = env.CAIRN_TEST_TARGET
  if (target === undefined) return { feed, target: installed(), test: true, first }
  // Never an app outside the temporary folder, so a test cannot replace a real one.
  const under = realpathSync(tmpdir()) + sep
  if (basename(target) !== 'cairn.app' || !realpathSync(dirname(target)).startsWith(under)) throw new Error('CAIRN_TEST_TARGET is a cairn.app in the temporary folder')
  return { feed, target, test: true, first }
}

/** The running app, only when it is /Applications/<name>.app. A copy that runs from Downloads runs from a hidden copy that macOS made. */
function installed() {
  const bundle = resolve(process.execPath, '../../..')
  return dirname(bundle) === '/Applications' && bundle.endsWith('.app') ? bundle : undefined
}

function first(where: Where): UpdateState {
  if (process.platform !== 'darwin' || !where.feed) return { kind: 'off', why: 'local' }
  if (!where.target) return { kind: 'off', why: 'elsewhere' }
  try {
    // The swap renames the app in its folder, so both must be writable for this account.
    accessSync(dirname(where.target), constants.W_OK)
    accessSync(where.target, constants.W_OK)
  } catch {
    return { kind: 'off', why: 'read-only' }
  }
  return { kind: 'idle' }
}

function readTried(file: string): Tried | undefined {
  try {
    const { version, times } = JSON.parse(readFileSync(file, 'utf8')) as Partial<Tried>
    if (typeof version === 'string' && typeof times === 'number') return { version, times }
  } catch {
    // No file, or a broken one: nothing was tried.
  }
}

export type Updater = { updates(): Updates; check(asked: boolean): void; restartNow(): void }

/**
 * `folder` holds the download. It is emptied at the start: a swap moved the last version away, and a half download is useless.
 * `send` tells the window about every change.
 */
export function createUpdater(where: Where, folder: string, send: (updates: Updates) => void): Updater {
  let state = first(where)
  let asked = false
  let checks = 0
  let busy = false
  let ready: string | undefined
  let readyVersion = ''
  let restart = false
  let timer: NodeJS.Timeout | undefined
  /** Every address the updater asked for. The tests read this. */
  const asks: string[] = []
  ;(globalThis as any).__updateRequests = asks
  rmSync(folder, { recursive: true, force: true })
  // The last swap worked when the version of it runs now. If not, the file stays and counts.
  const triedFile = `${folder}-tried`
  const tried = readTried(triedFile)
  if (tried && !newer(tried.version, app.getVersion())) rmSync(triedFile, { force: true })

  // Its own session in memory: no cookies on disk, no login, and the filter of the window that blocks every address stays as it is.
  const ses = session.fromPartition('cairn-updates')
  ses.setUserAgent('cairn')
  ses.setPermissionRequestHandler((_, __, done) => done(false))
  const get = (url: string, wait: number) => {
    asks.push(url)
    return ses.fetch(url, { cache: 'no-store', credentials: 'omit', redirect: 'follow', signal: AbortSignal.timeout(wait) })
  }

  const tell = () => send({ state, asked })
  const set = (next: UpdateState) => {
    state = next
    tell()
  }
  const plan = () => {
    clearTimeout(timer)
    const wait = nextCheck(checks, state)
    if (wait !== undefined) timer = setTimeout(() => check(false), checks === 0 ? where.first : wait)
  }

  async function find(): Promise<Release | undefined> {
    const response = await get(where.feed!, 30_000)
    if (!response.ok) throw new Error(`feed: HTTP ${response.status}`)
    const release = readFeed(await response.json(), where.feed!)
    if (!release) throw new Error('feed: not a feed of cairn')
    return newer(release.version, app.getVersion()) ? release : undefined
  }

  async function download(release: Release) {
    try {
      rmSync(folder, { recursive: true, force: true })
      mkdirSync(folder, { recursive: true, mode: 0o700 })
      const zip = join(folder, `cairn-${release.version}.zip`)
      const response = await get(release.url, 30 * 60_000)
      if (!response.ok || !response.body) throw new Error(`zip: HTTP ${response.status}`)
      const hash = createHash('sha256')
      let size = 0
      const count = new Transform({
        transform(chunk: Buffer, _, next) {
          size += chunk.length
          if (size > release.size) return next(new Error('zip: bigger than the feed says'))
          hash.update(chunk)
          next(null, chunk)
        },
      })
      await pipeline(Readable.fromWeb(response.body as any), count, createWriteStream(zip, { mode: 0o600 }))
      if (size !== release.size || hash.digest('hex') !== release.sha256) throw new Error('zip: another size or checksum than the feed')
      const into = join(folder, release.version)
      await run('/usr/bin/ditto', ['-x', '-k', zip, into])
      rmSync(zip)
      const unpacked = join(into, 'cairn.app')
      if (!lstatSync(unpacked).isDirectory()) throw new Error('zip: no cairn.app inside')
      await run('/usr/bin/codesign', ['--verify', '--deep', '--strict', unpacked])
      const plist = join(unpacked, 'Contents/Info.plist')
      const key = async (name: string) => (await run('/usr/bin/plutil', ['-extract', name, 'raw', plist])).stdout.trim()
      if ((await key('CFBundleIdentifier')) !== 'app.cairn') throw new Error('app: another identifier')
      if ((await key('CFBundleShortVersionString')) !== release.version) throw new Error('app: another version than the feed')
      return unpacked
    } catch (error) {
      rmSync(folder, { recursive: true, force: true })
      throw error
    }
  }

  function check(ask: boolean) {
    // One check at a time. "Check for Updates…" during a check only shows the state, and a timer does not hide it.
    if (busy || state.kind === 'off' || state.kind === 'ready') {
      asked ||= ask
      return tell()
    }
    asked = ask
    busy = true
    set({ kind: 'checking' })
    let when: 'check' | 'install' = 'check'
    void (async () => {
      try {
        const release = await find()
        if (!release) return set({ kind: 'up-to-date', version: app.getVersion() })
        // The user can still try it once more with "Check for Updates…".
        if (!ask && gaveUp(tried, release.version)) return set({ kind: 'stuck', version: release.version })
        set({ kind: 'downloading', version: release.version })
        readyVersion = release.version
        when = 'install'
        ready = await download(release)
        set({ kind: 'ready', version: release.version })
      } catch {
        // Never a dialog. Only the kind of the failure goes to the log: the error holds commands and the home folder.
        console.error(`cairn: could not ${when === 'check' ? 'look for updates' : 'install the update'}`)
        set({ kind: 'failed', when })
      } finally {
        busy = false
        checks++
        plan()
      }
    })()
  }

  // A detached script waits until cairn has ended, swaps the app, and puts the old one back when a step fails.
  // The arguments are never part of the script text. In a test it writes what happened and the open command into the user data.
  const swap = `
pid=$1 target=$2 new=$3 again=$4 log=$5
i=0
while kill -0 "$pid" 2>/dev/null; do
  i=$((i + 1))
  if [ "$i" -gt 600 ]; then [ -n "$log" ] && echo "cairn did not end" > "$log"; exit 0; fi
  sleep 0.1
done
result=failed
rm -rf "$target.old"
if [ ! -e "$target.old" ] && mv "$target" "$target.old"; then
  if mv "$new" "$target"; then result=swapped; rm -rf "$target.old"; else rm -rf "$target"; mv "$target.old" "$target"; fi
fi
if [ -n "$again" ]; then
  if [ -n "$log" ]; then echo "/usr/bin/open $target" > "$log.open"; else /usr/bin/open "$target"; fi
fi
[ -n "$log" ] && echo "$result" > "$log"
exit 0
`
  app.on('will-quit', () => {
    clearTimeout(timer)
    if (!ready || !where.target) return
    writeFileSync(triedFile, JSON.stringify({ version: readyVersion, times: tried?.version === readyVersion ? tried.times + 1 : 1 } satisfies Tried), { mode: 0o600 })
    const log = where.test ? join(dirname(folder), 'update-swap') : ''
    spawn('/bin/sh', ['-c', swap, 'cairn-update', String(process.pid), where.target, ready, restart ? '1' : '', log], { detached: true, stdio: 'ignore' }).unref()
  })

  plan()
  return {
    updates: () => ({ state, asked }),
    check,
    restartNow() {
      if (state.kind !== 'ready') return
      restart = true
      app.quit()
    },
  }
}
