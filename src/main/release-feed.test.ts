import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, readlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { makeApp } from '../../tests/update-app'
import { readFeed } from '../shared/updates'

const base = 'https://github.com/bad33ndj3/cairn/releases/download/v0.2.1'
// The script makes the release for the processor it runs on.
const arch = process.arch
const feedAddress = `https://github.com/bad33ndj3/cairn/releases/latest/download/cairn-darwin-${arch}.json`
const script = (...args: string[]) => execFileSync(process.execPath, ['scripts/release-feed.mjs', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })

// The script needs ditto, codesign and plutil.
describe.skipIf(process.platform !== 'darwin')('scripts/release-feed.mjs', () => {
  test('Tag of a new version: the zip, a feed that cairn accepts, with its size and checksum, and a disk image', () => {
    const work = mkdtempSync(join(tmpdir(), 'cairn-release-'))
    const app = makeApp(join(work, 'build'), '0.2.1')
    script(app, join(work, 'out'), base)
    const zip = join(work, `out/cairn-0.2.1-darwin-${arch}.zip`)
    const feed = JSON.parse(readFileSync(join(work, `out/cairn-darwin-${arch}.json`), 'utf8'))
    const bytes = readFileSync(zip)
    expect(readFeed(feed, feedAddress)).toEqual({ version: '0.2.1', url: `${base}/cairn-0.2.1-darwin-${arch}.zip`, size: bytes.length, sha256: (execFileSync('/usr/bin/shasum', ['-a', '256', zip], { encoding: 'utf8' }).split(' ')[0]) })
    // No certificate: it unpacks into an ad hoc app that passes the strict check.
    execFileSync('/usr/bin/ditto', ['-x', '-k', zip, join(work, 'unpacked')])
    execFileSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', join(work, 'unpacked/cairn.app')])
    expect(execFileSync('/usr/bin/codesign', ['-d', '-r-', join(work, 'unpacked/cairn.app')], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })).toContain('cdhash')
    // The disk image holds the same app and a link to Applications.
    const mounted = join(work, 'mounted')
    execFileSync('/usr/bin/hdiutil', ['attach', '-nobrowse', '-readonly', '-quiet', '-mountpoint', mounted, join(work, `out/cairn-mac-${arch}.dmg`)])
    try {
      expect(readlinkSync(join(mounted, 'Applications'))).toBe('/Applications')
      execFileSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', join(mounted, 'cairn.app')])
    } finally {
      execFileSync('/usr/bin/hdiutil', ['detach', '-quiet', mounted])
    }
  }, 60_000)

  test('refuses an address for another version, and an app that is not cairn.app', () => {
    const work = mkdtempSync(join(tmpdir(), 'cairn-release-'))
    const app = makeApp(join(work, 'build'), '0.2.0')
    expect(() => script(app, join(work, 'out'), base)).toThrow(/The app is 0.2.0/)
    expect(() => script(join(work, 'build'), join(work, 'out'), base)).toThrow(/Usage/)
  })
})

test('No certificate: the release workflow names no secret, and only its publish job may write, without code of the repository', () => {
  // The comments may say that there is no certificate.
  const release = readFileSync('.github/workflows/release.yml', 'utf8').replace(/^\s*#.*$/gm, '')
  expect(release).not.toMatch(/secrets\.|CSC_|APPLE_|certificate|p12/i)
  const publish = release.slice(release.indexOf('  publish:'), release.indexOf('  update:'))
  expect(publish).toContain('contents: write')
  expect(publish).not.toMatch(/checkout|npm|\.\/|node /)
  expect(release.slice(0, release.indexOf('  publish:'))).not.toContain('contents: write')
  expect(release).toContain('Tag and version differ')
  expect(release).toContain('git merge-base --is-ancestor "$GITHUB_SHA" origin/main')
})

test('Release page: it starts with the install steps, and its links and macOS version are those of the README', () => {
  const publish = job(readFileSync('.github/workflows/release.yml', 'utf8'), 'publish')
  // gh puts --notes above the notes that GitHub makes.
  expect(publish).toMatch(/- run: gh release create .* --notes "\$INSTALL" --generate-notes\n/)
  const notes = /^ {10}INSTALL: \|\n((?: {12}.*\n|\n)+)/m.exec(publish)?.[1].replace(/^ {12}/gm, '') ?? ''
  expect(notes).toMatch(/^## Install on macOS\n/)
  // The text is fixed: nothing of GitHub, such as the title of a pull request, is filled in.
  expect(notes).not.toContain('${{')
  const readme = readFileSync('README.md', 'utf8')
  const install = /^## Install on macOS\n[^]*?(?=^## )/m.exec(readme)?.[0] ?? ''
  // The README of Electron names the oldest macOS. A new Electron can raise it.
  const oldest = /^\* macOS \((.+) and up\)/m.exec(readFileSync('node_modules/electron/README.md', 'utf8'))?.[1]
  expect(oldest).toBeTruthy()
  // The disk images get these names from the script.
  expect(readFileSync('scripts/release-feed.mjs', 'utf8')).toContain('`cairn-mac-${arch}.dmg`')
  for (const text of [notes, install]) {
    expect(text).toContain('[cairn for Apple silicon](https://github.com/bad33ndj3/cairn/releases/latest/download/cairn-mac-arm64.dmg)')
    expect(text).toContain('no cairn for a Mac with Intel')
    expect(text, 'Name the oldest macOS of this Electron, with its number').toMatch(new RegExp(`macOS \\d+ ${oldest} or later`))
    for (const words of ['**Applications**', '**Done**', '**System Settings → Privacy & Security**', '**Open Anyway**']) expect(text).toContain(words)
  }
  expect(notes).toContain('(https://github.com/bad33ndj3/cairn#install-on-macos)')
})

test('Install with an agent: the README, the instructions and the script name files that exist, and a Mac runs the script', () => {
  const instructions = readFileSync('docs/install-for-agents.md', 'utf8')
  const raw = 'https://raw.githubusercontent.com/bad33ndj3/cairn/main/'
  const named = [...(readFileSync('README.md', 'utf8') + instructions).matchAll(/raw\.githubusercontent\.com\/bad33ndj3\/cairn\/main\/([\w./-]+)/g)].map((match) => match[1])
  expect(named).toEqual(expect.arrayContaining(['docs/install-for-agents.md', 'install.sh', 'skills/reading-order/SKILL.md']))
  for (const file of named) expect(readFileSync(file, 'utf8'), raw + file).not.toBe('')
  // The feed that the script reads has the name that the release gives it.
  expect(readFileSync('install.sh', 'utf8')).toContain('/latest/download/cairn-darwin-arm64.json')
  for (const name of ['release.yml', 'dmg.yml']) expect(readFileSync(join('.github/workflows', name), 'utf8')).toMatch(/real-update\.mjs[^]*- run: sh install\.sh && /)
})

test('Download the script: in a new folder that only this user can write in', () => {
  const guide = readFileSync('docs/install-for-agents.md', 'utf8')
  const commands = [...guide.matchAll(/```sh\n([^]*?)```/g)].map((m) => m[1]).join('')
  expect(commands).toMatch(/^dir=\$\(mktemp -d\) && curl .* -o "\$dir\/install-cairn\.sh"/m)
  expect(commands).not.toContain('/tmp/')
})

test('New versions come once a week and wait first, the diff viewer moves by hand, and no package runs a script at install', () => {
  const [npm, actions, ...more] = readFileSync('.github/dependabot.yml', 'utf8').split('  - package-ecosystem: ').slice(1)
  expect(more).toEqual([])
  expect(npm).toMatch(/^npm\n/)
  expect(actions).toMatch(/^github-actions\n/)
  for (const part of [npm, actions]) {
    expect(part).toContain('interval: weekly')
    expect(part).toMatch(/cooldown:\n\s+default-days: 7\n/)
  }
  // Electron alone, and without the week of waiting: it brings the security fixes of Chrome.
  expect(npm).toMatch(/exclude:\n\s+- electron\n/)
  expect(npm).toMatch(/groups:[^]*\n      electron:\n\s+patterns:\n\s+- electron\n/)
  // Until its windows can get another size on a second screen of a Mac.
  expect(npm).toMatch(/ignore:[^]*dependency-name: electron\n\s+versions: \['>=45'\]\n/)
  expect(npm).toMatch(/ignore:[^]*dependency-name: '@pierre\/diffs'\n[^]*dependency-name: shiki\n/)
  // An exact version changes only in a pull request, never at an install.
  const { devDependencies, dependencies } = JSON.parse(readFileSync('package.json', 'utf8'))
  expect(dependencies).toBeUndefined()
  for (const version of Object.values(devDependencies)) expect(version).toMatch(/^\d+\.\d+\.\d+$/)
  expect(readFileSync('.npmrc', 'utf8')).toBe('ignore-scripts=true\n')
})

test('No release without the tests that need a Mac: the Mac runs them on the app it built, and publishing waits for it', () => {
  const release = readFileSync('.github/workflows/release.yml', 'utf8')
  const job = (name: string) => release.slice(release.indexOf(`\n  ${name}:\n`) + 1).split(/\n(?=  \S)/)[0]
  expect(job('build')).toContain('needs: tag')
  expect(job('publish')).toContain('needs: build')
  // The real update needs a published release, so it comes last.
  expect(job('update')).toMatch(/needs: publish\n[^]*real-update\.mjs/)
  expect(release).not.toMatch(/always\(\)|continue-on-error/)
  // The disk image of a branch is the rehearsal of a release: the same tests, before the same packing.
  for (const text of [job('build'), readFileSync('.github/workflows/dmg.yml', 'utf8')]) {
    expect(text).toMatch(/runs-on: macos-latest[^]*- run: npm run test:release\n[^]*- run: node scripts\/release-feed\.mjs/)
  }
  const { scripts } = JSON.parse(readFileSync('package.json', 'utf8'))
  expect(scripts['test:release']).toMatch(/test:rules && npm run mac && CAIRN_PACKAGED=1 /)
  // Every window test that is skipped away from a Mac, or without the packaged app, is in there.
  const needsMac = readdirSync('tests').filter((name) => name.endsWith('.spec.ts') && /test\.skip\((process\.platform !== 'darwin'|!process\.env\.CAIRN_PACKAGED)/.test(readFileSync(join('tests', name), 'utf8')))
  expect(needsMac.length).toBeGreaterThan(2)
  for (const name of needsMac) expect(scripts['test:release']).toContain(`tests/${name}`)
})

const workflows = readdirSync('.github/workflows').map((name) => ({ name, text: readFileSync(join('.github/workflows', name), 'utf8') }))
const job = (text: string, name: string) => text.slice(text.indexOf(`\n  ${name}:\n`) + 1).split(/\n(?=  \S)/)[0]

test('Every action is one of GitHub itself, at a full commit hash with its version beside it', () => {
  const uses = workflows.flatMap(({ text }) => [...text.matchAll(/^\s*(?:- )?uses: (.+)$/gm)].map((match) => match[1]))
  expect(uses.length).toBeGreaterThan(8)
  // A tag can move to other code. A full hash cannot.
  for (const use of uses) expect(use).toMatch(/^(actions\/[\w-]+@[0-9a-f]{40} # v\d+\.\d+\.\d+|\.\/\.github\/workflows\/[\w-]+\.yml)$/)
  // The token of the job does not stay behind in the folder that the tests and the build can read.
  for (const { text } of workflows) expect(text.split('persist-credentials: false').length).toBe(text.split('actions/checkout@').length)
})

test('Every workflow starts with read rights, and none runs for a pull request with the rights of main', () => {
  expect(workflows.map((workflow) => workflow.name).sort()).toEqual(['check.yml', 'dmg.yml', 'release.yml'])
  for (const { name, text } of workflows) {
    expect(text, name).toContain('\npermissions:\n  contents: read\n\n')
    expect(text, name).not.toMatch(/pull_request_target|workflow_run|issue_comment|write-all/)
    expect(text.match(/: write\b/g) ?? [], name).toHaveLength(name === 'release.yml' ? 1 : 0)
    expect(text, name).not.toMatch(/secrets\./)
  }
})

test('No text from GitHub is pasted into a shell line: a run step reads it from its environment', () => {
  for (const { name, text } of workflows) {
    const lines = text.split('\n')
    lines.forEach((line, at) => {
      const run = /^(\s*(?:- )?)run:(.*)$/.exec(line)
      if (!run) return
      // A step of more lines goes on while the lines are indented deeper than the word `run`.
      const rest = lines.slice(at + 1)
      const end = rest.findIndex((next) => next.trim() !== '' && next.search(/\S/) <= run[1].length)
      const script = [run[2], ...rest.slice(0, end < 0 ? rest.length : end)].join('\n')
      expect(script, `${name}:${at + 1}`).not.toContain('${{')
    })
  }
})

test('What is published is built without a cache: every package comes from npm and is checked against the lock file', () => {
  const build = job(readFileSync('.github/workflows/release.yml', 'utf8'), 'build')
  expect(build).toContain('package-manager-cache: false')
  expect(build).not.toMatch(/^\s*cache: /m)
})

test('A forgotten test.only fails on GitHub instead of passing with one test', () => {
  expect(readFileSync('playwright.config.ts', 'utf8')).toContain('forbidOnly: !!process.env.CI')
})
