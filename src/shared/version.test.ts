import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { buildOf } from '../../scripts/version.mjs'
import { versionText } from './version'

test('a clean build of its tag shows the tag, and every other build shows its commit', () => {
  const folder = mkdtempSync(join(tmpdir(), 'cairn-version-'))
  const git = (...args: string[]) => execFileSync('git', ['-C', folder, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', ...args], { encoding: 'utf8' }).trim()
  const shown = (version: string) => versionText(buildOf(version, folder))
  git('init', '-q')
  writeFileSync(join(folder, 'a.txt'), 'one\n')
  git('add', '.')
  git('commit', '-qm', 'one')
  const commit = `Commit ${git('rev-parse', '--short=8', 'HEAD')}`
  expect(shown('0.3.1')).toEqual({ name: commit, note: 'Not a release. Made from the code of 0.3.1.' })
  git('tag', 'v0.3.1')
  expect(shown('0.3.1')).toEqual({ name: 'v0.3.1', note: 'A release of cairn.' })
  // The tag of another version says nothing about this one.
  expect(shown('0.3.2').name).toBe(commit)
  // A new file that git does not know, such as a note, changes nothing. An edit does.
  writeFileSync(join(folder, 'note.txt'), 'x\n')
  expect(shown('0.3.1').name).toBe('v0.3.1')
  writeFileSync(join(folder, 'a.txt'), 'two\n')
  expect(shown('0.3.1')).toEqual({ name: commit, note: 'Not a release. Made from the code of 0.3.1, with changes that are not in a commit.' })
  git('commit', '-qam', 'two')
  expect(shown('0.3.1').name).toMatch(/^Commit [0-9a-f]{8}$/)
  expect(shown('0.3.1').name).not.toBe(commit)
})

test('a folder without git never says that it is a release', () => {
  expect(versionText(buildOf('0.3.1', mkdtempSync(join(tmpdir(), 'cairn-version-')))).name).toBe('Unknown commit')
})
