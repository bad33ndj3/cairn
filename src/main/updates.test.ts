import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { firstCheck } from '../shared/updates'
import { updateSettings } from './updates'

const release = 'https://github.com/bad33ndj3/cairn/releases/latest/download/cairn-darwin-arm64.json'
const testing = { CAIRN_USER_DATA: tmpdir(), CAIRN_TEST_FEED: 'http://127.0.0.1:9/invented/cairn/releases/latest/download/cairn-darwin-arm64.json', CAIRN_TEST_FIRST_CHECK: '0' }
const appWith = (json: object) => {
  const at = mkdtempSync(join(tmpdir(), 'cairn-settings-'))
  writeFileSync(join(at, 'package.json'), JSON.stringify(json))
  return at
}

test('a release build ignores every CAIRN_TEST_*: its own feed, the running app, one minute', () => {
  const settings = updateSettings({ ...testing, CAIRN_TEST_TARGET: '/Applications/cairn.app' }, appWith({ updateFeed: release }))
  expect(settings).toEqual({ feed: release, target: undefined, test: false, first: firstCheck })
  // Only 0.3.1 was made for Intel, with its own feed. Another file name is no feed of cairn.
  const intel = release.replace('arm64', 'x64')
  expect(updateSettings({}, appWith({ updateFeed: intel }))).toMatchObject({ feed: intel, test: false })
  expect(updateSettings({}, appWith({ updateFeed: release.replace('arm64', 'universal') }))).not.toHaveProperty('feed')
})

test('a build without a feed takes a test feed only on 127.0.0.1 with its own user data', () => {
  const at = appWith({})
  expect(updateSettings(testing, at)).toMatchObject({ feed: testing.CAIRN_TEST_FEED, test: true, first: 0 })
  expect(() => updateSettings({ ...testing, CAIRN_USER_DATA: '' }, at)).toThrow(/only for tests/)
  expect(() => updateSettings({ ...testing, CAIRN_TEST_FEED: 'https://example.com/feed.json' }, at)).toThrow(/only for tests/)
  expect(updateSettings({}, at)).toEqual({ target: undefined, test: false, first: firstCheck })
})
