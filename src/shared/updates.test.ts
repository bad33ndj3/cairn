import { describe, expect, test } from 'vitest'
import { every, firstCheck, lineOf, makeFeed, newer, nextCheck, readFeed, sameReleases, type Release } from './updates'

const feed = 'https://github.com/bad33ndj3/cairn/releases/latest/download/cairn-darwin-arm64.json'
const release: Release = {
  version: '0.2.1',
  url: 'https://github.com/bad33ndj3/cairn/releases/download/v0.2.1/cairn-0.2.1-darwin-arm64.zip',
  sha256: 'a'.repeat(64),
  size: 123_456_789,
}

describe('versions', () => {
  test('only goes up, number by number', () => {
    expect(newer('0.2.1', '0.2.0')).toBe(true)
    expect(newer('0.10.0', '0.9.9')).toBe(true)
    expect(newer('1.0.0', '0.99.99')).toBe(true)
    expect(newer('0.2.0', '0.2.0')).toBe(false)
    expect(newer('0.1.9', '0.2.0')).toBe(false)
  })
  test('something that is not a version is never newer', () => {
    for (const odd of ['0.2', '0.2.1-beta', 'v0.2.1', '', '0.2.1 ', '9999999.0.0']) expect(newer(odd, '0.1.0')).toBe(false)
  })
})

describe('Feed missing or broken', () => {
  test('a feed of design decision 4 gives its release, and makeFeed writes that format', () => {
    const json = makeFeed(release, new Date('2026-12-18T12:00:00Z'))
    expect(json).toEqual({
      currentRelease: '0.2.1',
      releases: [{ version: '0.2.1', updateTo: { version: '0.2.1', name: '0.2.1', url: release.url, sha256: release.sha256, size: release.size, pub_date: '2026-12-18T12:00:00.000Z' } }],
    })
    expect(readFeed(JSON.parse(JSON.stringify(json)), feed)).toEqual(release)
  })
  test('anything missing or odd gives no release', () => {
    const good = () => makeFeed(release, new Date()) as any
    const broken: ((f: any) => void)[] = [
      (f) => delete f.currentRelease,
      (f) => (f.currentRelease = 'latest'),
      (f) => (f.releases = {}),
      (f) => (f.releases[0].version = '0.2.0'),
      (f) => (f.releases[0].updateTo.version = '0.2.2'),
      (f) => (f.releases[0].updateTo.sha256 = 'A'.repeat(64)),
      (f) => (f.releases[0].updateTo.sha256 = 'a'.repeat(63)),
      (f) => (f.releases[0].updateTo.size = '123'),
      (f) => (f.releases[0].updateTo.size = 0),
      (f) => (f.releases[0].updateTo.size = 2_000_000_000),
      (f) => delete f.releases[0].updateTo.url,
    ]
    for (const change of broken) {
      const f = good()
      change(f)
      expect(readFeed(f, feed)).toBeUndefined()
    }
    for (const odd of [null, 'text', 42, []]) expect(readFeed(odd, feed)).toBeUndefined()
  })
  test('a zip from elsewhere gives no release', () => {
    for (const url of [
      'https://example.com/bad33ndj3/cairn/releases/download/v0.2.1/cairn.zip',
      'http://github.com/bad33ndj3/cairn/releases/download/v0.2.1/cairn.zip',
      'https://github.com/someone/cairn/releases/download/v0.2.1/cairn.zip',
      'https://github.com/bad33ndj3/cairn/archive/v0.2.1.zip',
      'https://github.com/bad33ndj3/cairn/releases/download/../../../other/x.zip',
      'https://github.com/bad33ndj3/cairn/releases/download/v0.2.1/cairn.zip?x=1',
    ]) {
      expect(sameReleases(feed, url), url).toBe(false)
      expect(readFeed(makeFeed({ ...release, url }, new Date()), feed)).toBeUndefined()
    }
    expect(sameReleases('http://127.0.0.1:4000/bad33ndj3/cairn/releases/latest/download/f.json', 'http://127.0.0.1:4000/bad33ndj3/cairn/releases/download/v1/c.zip')).toBe(true)
  })
})

describe('when to look', () => {
  test('one minute after start, then every six hours, also after being offline', () => {
    expect(nextCheck(0, { kind: 'idle' })).toBe(firstCheck)
    expect(firstCheck).toBe(60_000)
    expect(nextCheck(1, { kind: 'up-to-date', version: '0.2.0' })).toBe(every)
    expect(every).toBe(6 * 60 * 60 * 1000)
    expect(nextCheck(3, { kind: 'failed', when: 'check' })).toBe(every)
  })
  test('no more looking when a version is ready, or for a build without updates', () => {
    expect(nextCheck(1, { kind: 'ready', version: '0.2.1' })).toBeUndefined()
    expect(nextCheck(0, { kind: 'off', why: 'local' })).toBeUndefined()
  })
})

describe('the quiet line', () => {
  test('Version ready shows without asking, with Restart now', () => {
    expect(lineOf({ state: { kind: 'ready', version: '0.2.1' }, asked: false })).toEqual({ text: 'cairn 0.2.1 is ready. It starts the next time you open cairn.', restart: true })
  })
  test('in the background, nothing else shows: not looking, downloading, up to date, offline or off', () => {
    for (const state of [{ kind: 'idle' }, { kind: 'checking' }, { kind: 'downloading', version: '0.2.1' }, { kind: 'up-to-date', version: '0.2.0' }, { kind: 'failed', when: 'check' }, { kind: 'failed', when: 'install' }, { kind: 'off', why: 'local' }] as const) {
      expect(lineOf({ state, asked: false })).toBeUndefined()
    }
  })
  test('a manual check says what happened, with the release page when it went wrong', () => {
    expect(lineOf({ state: { kind: 'up-to-date', version: '0.2.0' }, asked: true })).toEqual({ text: 'cairn 0.2.0 is up to date.', fades: true })
    expect(lineOf({ state: { kind: 'failed', when: 'check' }, asked: true })).toEqual({ text: 'cairn could not look for updates.', link: true })
    expect(lineOf({ state: { kind: 'failed', when: 'install' }, asked: true })).toEqual({ text: 'cairn could not install the update.', link: true })
    expect(lineOf({ state: { kind: 'off', why: 'local' }, asked: true })).toEqual({ text: 'This build of cairn gets no updates.', link: true })
    expect(lineOf({ state: { kind: 'off', why: 'elsewhere' }, asked: true })?.text).toBe('Move cairn to Applications to get updates.')
    expect(lineOf({ state: { kind: 'off', why: 'read-only' }, asked: true })?.link).toBe(true)
    expect(lineOf({ state: { kind: 'downloading', version: '0.2.1' }, asked: true })?.text).toBe('Downloading cairn 0.2.1…')
  })
})
