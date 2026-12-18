import { expect } from '@playwright/test'
import { spawnSync } from 'node:child_process'
import { readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test, newFolder, start } from './app'
import { createFake, link as appLink, sha, type Fake } from './fake-gitlab'
import { sample } from './sample'

// The script as an agent runs it, on the fake GitLab. It still uses glab, so it keeps a host of its own.
const link = appLink.replace('https://gitlab.com/', 'https://gitlab.example.com/')
const script = join(import.meta.dirname, '../skills/reading-order/reading-order.mjs')
let bin: string
test.beforeAll(() => {
  bin = newFolder()
  symlinkSync(join(import.meta.dirname, 'fake-glab.mjs'), join(bin, 'glab'))
})
const run = (fake: Fake, ...args: string[]) => {
  const { stdout, stderr, status } = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, CAIRN_FAKE: fake.folder } })
  return { text: stdout + stderr, ok: status === 0 }
}
const write = (text: string) => {
  const file = join(newFolder(), 'order.md')
  writeFileSync(file, text)
  return file
}
/** An order for every file, with the first line and the paths that `show` gives. */
const orderFrom = (shown: string) => {
  const paths = [...shown.matchAll(/^- `([^`]+)`/gm)].map((m) => m[1])
  return `${/^<!-- cairn:v1 .*$/m.exec(shown)![0]}\n${paths.map((p, i) => `${i + 1}. **${p.endsWith('spec.md') ? 'high' : 'low'}** \`${p}${p.endsWith('spec.md') ? ':5' : ''}\`: Check this.`).join('\n')}\n<!-- /cairn -->\n`
}

test('show, check and save, and cairn skips no step', async () => {
  const fake = createFake(sample, 'Why we do this.\n\n```diff\n- one\n+ two\n```')
  const shown = run(fake, 'show', link)
  expect(shown.text).toContain('8 changed files')
  expect(shown.text).toContain('`src/retry.ts` (changed; 1)')
  expect(shown.text).toContain('no reading order yet')
  const file = write(orderFrom(shown.text))
  expect(run(fake, 'check', link, file).text).toContain('cairn can read every step')
  expect(fake.writes()).toEqual([])
  expect(run(fake, 'save', link, file)).toMatchObject({ ok: true })
  expect(fake.state.mr.description).toBe(`Why we do this.\n\n\`\`\`diff\n- one\n+ two\n\`\`\`\n\n${readFileSync(file, 'utf8')}`)
  expect(fake.writes()).toMatchObject([{ method: 'PUT', path: 'projects/4242/merge_requests/12' }])
  expect(Object.keys(fake.writes()[0].body)).toEqual(['description'])
  // The same order again is no new write.
  expect(run(fake, 'save', link, file).text).toContain('already has this order')
  expect(fake.writes()).toHaveLength(1)

  const { page } = await start(newFolder(), fake)
  await page.getByLabel('Link to a merge request').fill(appLink)
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  await expect(page.getByTestId('conversation')).toContainText('from the description · 0 of 8 viewed · 1 high')
  await expect(page.locator('.order-problems')).toHaveCount(0)
})

test('Update after a new commit, and Description changed in the meantime', () => {
  const fake = createFake(sample, 'Why.')
  const file = write(orderFrom(run(fake, 'show', link).text))
  expect(run(fake, 'save', link, file).ok).toBe(true)
  fake.push('second', sample)
  const old = run(fake, 'save', link, file)
  expect([old.ok, old.text]).toEqual([false, expect.stringContaining('but the latest is')])
  fake.change((s) => (s.mr.description = s.mr.description.replace('Why.', 'Why, better.') + '\nAdded by Sam.\n'))
  const shown = run(fake, 'show', link).text
  expect(shown).toContain(`for the older commit ${sha('head')}`)
  expect(run(fake, 'save', link, write(orderFrom(shown.split('The description has')[0]))).ok).toBe(true)
  const { description } = fake.state.mr
  expect(description).toMatch(/^Why, better\.\n\n<!-- cairn:v1/)
  expect(description).toMatch(/<!-- \/cairn -->\n\nAdded by Sam\.\n$/)
  expect(description.match(/cairn:v1 head=(\w+)/g)).toEqual([`cairn:v1 head=${sha('second')}`])
})

test('nothing is saved when something is wrong', () => {
  const fake = createFake(sample, 'Why.')
  const good = orderFrom(run(fake, 'show', link).text)
  for (const [args, words] of [
    [['save', link, write(good.replace('src/retry.ts', 'src/other.ts'))], '`src/other.ts` is not changed'],
    [['save', link, write(good.replace('spec.md:5', 'spec.md:500'))], 'names a line after that'],
    [['save', link, '/nowhere.md'], 'Cannot read'],
    [['save', 'hello', write(good)], 'not a link to a merge request'],
    [['save', link.replace('/12', '/99'), write(good)], 'GitLab answered 404'],
    [[], 'Use:'],
  ] as const) expect(run(fake, ...args)).toEqual({ ok: false, text: expect.stringContaining(words) })
  expect(fake.writes()).toEqual([])
})
