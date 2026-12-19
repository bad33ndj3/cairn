import { execFileSync } from 'node:child_process'
import { globSync, readFileSync, readlinkSync, realpathSync } from 'node:fs'
import { dirname, resolve, sep } from 'node:path'

const skill = '.agents/skills/verify-cairn'
const index = skill + '/features/README.md'
const link = '.claude/skills/verify-cairn'
const read = (file) => readFileSync(file, 'utf8')
function check(ok, message) {
  if (!ok) throw new Error(message)
}
check(read('CLAUDE.md').trim() === '@AGENTS.md', 'CLAUDE.md must import @AGENTS.md')
check(readlinkSync(link) === '../../' + skill && realpathSync(link) === realpathSync(skill), link)
check(read('AGENTS.md').includes(`(${skill}/SKILL.md)`), 'Missing verify-cairn link in AGENTS.md')
check(/^---\nname: verify-cairn\ndescription: .+\n---/.test(read(skill + '/SKILL.md')), 'Check verify-cairn skill name and description')

const root = realpathSync('.') + sep
function local(from, target) {
  const path = resolve(dirname(from), target)
  check(realpathSync(path).startsWith(root), `${from}: outside this worktree: ${target}`)
}
for (const file of ['AGENTS.md', skill + '/SKILL.md', ...globSync(skill + '/features/*.md')]) {
  local('AGENTS.md', file)
  for (const [, target] of read(file).matchAll(/\]\(([^)#]+)/g)) {
    if (!target.startsWith('https://')) local(file, target)
  }
  if (file.includes('/features/') && file !== index) check(read(index).includes('(' + file.split('/').pop() + ')'), `Unlisted feature: ${file}`)
}

const scenarios = new Set()
for (const spec of globSync(['openspec/changes/*/specs/*/spec.md', 'openspec/specs/*/spec.md'])) {
  const capability = spec.split('/').at(-2)
  for (const [, title] of read(spec).matchAll(/^#### Scenario: (.+)$/gm)) scenarios.add(capability + '/' + title.trim())
}
// Ask Playwright for real titles, including tests generated from a table. No window opens.
const tests = execFileSync('node_modules/.bin/playwright', ['test', '--list', '--reporter=list'], { encoding: 'utf8' }).split('\n')
const rows = read(index).split('\n').filter((s) => s.startsWith('| ['))
check(rows.length, `No journeys in ${index}`)
for (const row of rows) {
  const [feature, capability, title, source, command] = row.slice(1, -1).split('|').map((s) => s.trim())
  check(feature.includes('](') && source.includes('](../../../../src/'), `Missing link: ${row}`)
  check(scenarios.has(capability + '/' + title), `Missing scenario: ${capability} / ${title}`)
  const match = /^`npm run test:app -- tests\/([\w-]+\.spec\.ts) -g '([^']+)'`$/.exec(command)
  check(match, `Expected a focused test: ${command}`)
  local('AGENTS.md', 'tests/' + match[1])
  const names = tests.filter((name) => name.trim().startsWith(match[1] + ':') && new RegExp(match[2], 'i').test(name))
  check(names.length === 1, `Expected one test, found ${names.length}: ${command}`)
}
