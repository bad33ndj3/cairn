/** The rules of the updater: versions, the feed, what the quiet line says, and when to look. See the change `app-updates`. */

export const firstCheck = 60_000
export const every = 6 * 60 * 60_000
export const releasePage = 'https://github.com/bad33ndj3/cairn/releases'
/** No release of cairn comes near this. A feed that says more is not ours. */
export const maxSize = 1_000_000_000

export type Release = { version: string; url: string; sha256: string; size: number }

export type UpdateState =
  /** local: a build without a feed. elsewhere: not in /Applications. read-only: the account may not change it there. */
  | { kind: 'off'; why: 'local' | 'elsewhere' | 'read-only' }
  | { kind: 'idle' }
  | { kind: 'checking' }
  | { kind: 'downloading'; version: string }
  | { kind: 'ready'; version: string }
  | { kind: 'up-to-date'; version: string }
  | { kind: 'failed'; when: 'check' | 'install' }
  /** This version was ready more than once, and the old one still runs: macOS or something else stops the swap. */
  | { kind: 'stuck'; version: string }

/** The state, and whether the user asked with "Check for Updates…". */
export type Updates = { state: UpdateState; asked: boolean }

const parts = (text: unknown) => (typeof text === 'string' && /^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(text) ? text.split('.').map(Number) : undefined)

/** True when `next` is a higher version than `running`. Never down, and never for something that is not a version. */
export function newer(next: string, running: string) {
  const [a, b] = [parts(next), parts(running)]
  if (!a || !b) return false
  const at = a.findIndex((n, i) => n !== b[i])
  return at >= 0 && a[at] > b[at]
}

/** The zip must sit in the releases of the same repository, on the same host, as the feed. */
export function sameReleases(feed: string, zip: string) {
  const [f, z] = [URL.parse(feed), URL.parse(zip)]
  if (!f || !z || f.origin !== z.origin || f.search || z.search || z.hash) return false
  const repo = /^(\/[\w.-]+\/[\w.-]+\/releases\/)/.exec(f.pathname)?.[1]
  return !!repo && z.pathname.startsWith(`${repo}download/`) && !z.pathname.includes('/../')
}

/** The release in a feed, in the format of design decision 4: `{ version, url, sha256, size }`. Undefined when anything is missing or odd. */
export function readFeed(json: unknown, feed: string): Release | undefined {
  if (!json || typeof json !== 'object') return
  const { version, url, sha256, size } = json as Record<string, any>
  if (!parts(version)) return
  if (typeof url !== 'string' || !sameReleases(feed, url)) return
  if (typeof sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(sha256)) return
  if (!Number.isSafeInteger(size) || size <= 0 || size > maxSize) return
  return { version, url, sha256, size }
}

/** How often a version was put in place when cairn quit. It is stored, because only the next start can see that it did not work. */
export type Tried = { version: string; times: number }

/** Two swaps failed: a third download of the same version would end the same way. A newer version gets a new chance. */
export const gaveUp = (tried: Tried | undefined, version: string) => tried?.version === version && tried.times >= 2

/** How long until the next check in the background. Undefined: no more checks, because a version is ready or updates are off. */
export function nextCheck(done: number, state: UpdateState) {
  if (state.kind === 'off' || state.kind === 'ready') return
  return done === 0 ? firstCheck : every
}

export type Line = { text: string; restart?: boolean; link?: boolean; fades?: boolean }

/** What the quiet line says. Only a ready version shows without asking. Everything else waits for "Check for Updates…". */
export function lineOf({ state, asked }: Updates): Line | undefined {
  if (state.kind === 'ready') return { text: `cairn ${state.version} is ready. It starts the next time you open cairn.`, restart: true }
  // The only way left is by hand, so the user must know it without asking.
  if (state.kind === 'stuck') return { text: `cairn ${state.version} could not be installed. Download it from the release page.`, link: true }
  if (!asked) return
  switch (state.kind) {
    case 'checking':
      return { text: 'Looking for a new version of cairn…' }
    case 'downloading':
      return { text: `Downloading cairn ${state.version}…` }
    case 'up-to-date':
      return { text: `cairn ${state.version} is up to date.`, fades: true }
    case 'failed':
      return { text: state.when === 'install' ? 'cairn could not install the update.' : 'cairn could not look for updates.', link: true }
    case 'off':
      if (state.why === 'local') return { text: 'This build of cairn gets no updates.', link: true }
      if (state.why === 'elsewhere') return { text: 'Move cairn to Applications to get updates.', link: true }
      return { text: 'cairn cannot update itself in Applications.', link: true }
  }
}
