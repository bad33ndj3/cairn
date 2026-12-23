import { expect } from '@playwright/test'
import { execFileSync, spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test, newFolder, start, toFiles } from './app'
import { createFake, link, sha } from './fake-gitlab'

const script = join(import.meta.dirname, '../skills/reading-order/reading-order.mjs')
const order = (head: string) => `Why we retry.

<!-- cairn:v2 head=${head} -->
<details>
<summary>Reading order</summary>

### Delivery: Avoid sending the same parcel twice.
1. **high** \`retry.ts:2\`: Check the retry limit.
2. **low** \`test retry.ts\`

</details>
<!-- /cairn -->
`

test('Local reading order check', () => {
  const cwd = newFolder()
  const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=Parcel', '-c', 'user.email=parcel@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8' }).trim()
  git('init', '-q')
  git('commit', '-qm', 'base', '--allow-empty')
  writeFileSync(join(cwd, 'retry.ts'), 'const wait = 1000\nconst limit = 8\n')
  writeFileSync(join(cwd, 'test retry.ts'), 'expect(limit).toBe(8)\n')
  git('add', '.')
  git('commit', '-qm', 'retry')
  const description = join(cwd, 'description.md')
  const check = (text: string) => {
    writeFileSync(description, text)
    const result = spawnSync(process.execPath, [script, 'HEAD^', description], { cwd, encoding: 'utf8' })
    expect(readFileSync(description, 'utf8')).toBe(text)
    return result
  }
  const text = order(git('rev-parse', 'HEAD'))
  expect(check(text)).toMatchObject({ status: 0 })
  expect(check(text.replace('retry.ts:2', 'retry.ts:3'))).toMatchObject({ status: 1, stderr: expect.stringContaining('has 2 lines') })
  expect(check(order(git('rev-parse', 'HEAD^'))).status).toBe(1)
})

test('cairn reads the shared and individual reasons', async () => {
  const fake = createFake({ 'retry.ts': { new: 'const wait = 1000\nconst limit = 8\n' }, 'test retry.ts': { new: 'expect(limit).toBe(8)\n' } }, order(sha('head')))
  const { page } = await start(newFolder(), fake)
  await page.getByLabel('Link to a merge request').fill(link)
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  const conversation = page.getByTestId('conversation')
  await expect(conversation).toContainText('from the description · 0 of 2 viewed · 1 high')
  await toFiles(page)
  await expect(page.locator('.rail')).toContainText('Check the retry limit.')
  await expect(page.locator('.rail')).toContainText('Avoid sending the same parcel twice.')
  await expect(page.locator('.order-problems')).toHaveCount(0)
  expect(fake.writes()).toEqual([])
})
