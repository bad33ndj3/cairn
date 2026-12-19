import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
const tag = (name: string) => spawnSync(process.execPath, ['scripts/release-tag.mjs', name], { encoding: 'utf8' })

test('Tag and version differ: the release stops with a clear message', () => {
  const [major, minor, patch] = version.split('.').map(Number)
  const other = `v${major}.${minor}.${patch + 1}`
  const answer = tag(other)
  expect(answer.status).toBe(1)
  expect(answer.stderr).toContain(`The tag ${other} does not match package.json, which says ${version}.`)
  expect(tag(version).status).toBe(1) // without the v
})

test('Tag of a new version: the matching tag goes on', () => {
  const answer = tag(`v${version}`)
  expect(answer.status).toBe(0)
  expect(answer.stdout).toContain('matches')
})

test('No certificate: the release workflow names no secret and only it may write', () => {
  // The comments may say that there is no certificate.
  const release = readFileSync('.github/workflows/release.yml', 'utf8').replace(/^\s*#.*$/gm, '')
  expect(release).not.toMatch(/secrets\.|CSC_|APPLE_|certificate|p12/i)
  expect(release).toMatch(/permissions:\n\s+contents: write/)
  // The job that may write runs no code of the repository.
  const publish = release.slice(release.indexOf('  publish:'))
  expect(publish).toContain('contents: write')
  expect(publish).not.toMatch(/checkout|npm|\.\/|node /)
  expect(release.slice(0, release.indexOf('  publish:'))).not.toContain('contents: write')
  expect(release).toContain('git merge-base --is-ancestor "$GITHUB_SHA" origin/main')
  expect(readFileSync('.github/workflows/check.yml', 'utf8')).not.toContain('contents: write')
})
