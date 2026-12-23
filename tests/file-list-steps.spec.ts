import { expect, type Page } from '@playwright/test'
import { newFolder, picture, start, test } from './app'
import { createFake, discussion, link, people, sha, type Fake } from './fake-gitlab'
import { large } from './tree-sample'

const block = (lines: string[]) => `<!-- cairn:v2 head=${sha('head')} -->\n${lines.join('\n')}\n<!-- /cairn -->`
const listed = (path: string, reason = '') => `1. **${reason ? 'high' : 'low'}** \`${path}\`${reason && ': ' + reason}`
const first = 'src/delivery/worker.go'
const routes = Object.keys(large).filter((path) => path.startsWith('src/api/'))
const steps = block([
  '### Read first: Check the lock and the delivery limit.',
  listed(first, 'Can a parcel be sent twice?'),
  '### Routes: The same limit applies on every route.',
  ...routes.map((path, i) => listed(path, i === 1 ? 'Check the first refusal.' : '')),
  '### Other files: Check that the tests cover the new limit.',
  ...Object.keys(large).filter((path) => path !== first && !routes.includes(path)).map((path) => listed(path)),
])
const files = (page: Page) => page.locator('.rail .file')
async function launch(fake: Fake) {
  const { page } = await start(newFolder(), fake, { CAIRN_HEIGHT: '900' })
  await page.getByLabel('Link to a merge request').fill(link)
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  await page.getByTestId('conversation').waitFor()
  await page.locator('.tabs').getByRole('button', { name: /^Files/ }).click()
  await expect(page.locator('.rail')).toBeVisible()
  return page
}

test('Eighty-seven files: steps fold, named files first, Show more, Viewed next', async () => {
  const fake = createFake(large, steps)
  const page = await launch(fake)
  const step = page.getByRole('button', { name: /2\. Routes/ })
  await expect(step).toHaveAttribute('aria-expanded', 'false')
  await expect(files(page)).toHaveCount(1)
  await page.getByRole('button', { name: 'Viewed, next' }).click()
  await expect(step).toHaveAttribute('aria-expanded', 'true')
  await expect(step).toContainText('The same limit applies on every route.')
  await expect(files(page)).toHaveCount(1)
  await expect(files(page)).toHaveAttribute('data-path', routes[1])
  await expect(files(page)).toContainText('Check the first refusal.')
  await expect(page.locator('.rail-count')).toContainText('1 of 87 viewed')
  await picture(page, 'file-list-steps-large')
  await page.getByRole('button', { name: 'Show 11 more files in this step' }).click()
  await expect(files(page)).toHaveCount(12)
  await step.click()
  await expect(files(page)).toHaveCount(0)
  await step.click()
  await expect(files(page)).toHaveCount(12)
  expect(fake.writes()).toEqual([])
})

test('Filter across steps: names, comments, high risks and unviewed files', async () => {
  const fake = createFake(large, steps)
  fake.change((s) => s.discussions.push(discussion(people.sam, 'Can the request time out?', fake.position(routes[11], { new_line: 2 }))))
  const page = await launch(fake)
  const filters = page.getByRole('group', { name: 'Filter files' })
  await filters.getByRole('button', { name: 'Comments 1' }).click()
  await expect(files(page)).toHaveAttribute('data-path', routes[11])
  await filters.getByRole('button', { name: 'High risk 2' }).click()
  await expect(files(page)).toHaveCount(2)
  await filters.getByRole('textbox').fill('ROUTE-12')
  await expect(page.getByText('No files match.', { exact: false })).toBeVisible()
  await filters.getByRole('button', { name: 'High risk 2' }).click()
  await expect(files(page)).toHaveAttribute('data-path', routes[11])
  await picture(page, 'file-list-steps-filter')
  await filters.getByRole('textbox').fill('')
  await expect(files(page)).toHaveCount(1)
  await page.getByRole('button', { name: 'Viewed, next' }).click()
  await filters.getByRole('button', { name: 'Unviewed 86' }).click()
  await expect(files(page)).toHaveCount(86)
  await expect(page.locator(`.rail [data-path="${first}"]`)).toHaveCount(0)
  expect(fake.writes()).toEqual([])
})

const few = { 'a.ts': { new: 'a' }, 'b.ts': { new: 'b' }, 'c.ts': { new: 'c' } }
test('A step names a file that is not changed: the step is skipped and reported above the list', async () => {
  const fake = createFake(few, block(['### Old: Obsolete.', listed('a.ts'), listed('gone.ts'), '### New: Read these.', listed('b.ts')]))
  const page = await launch(fake)
  const warning = page.getByRole('status', { name: 'Skipped step' })
  await expect(warning).toContainText('Skipped “Old”')
  await expect(warning).toContainText('gone.ts is not changed')
  await expect(files(page).first()).toHaveAttribute('data-path', 'b.ts')
  await expect(files(page)).toHaveCount(3)
  await picture(page, 'file-list-steps-skipped')
  expect(fake.writes()).toEqual([])
})

test('A file is in no step: the final group keeps it readable', async () => {
  const fake = createFake(few, block(['### Read first: Look at both.', listed('c.ts'), listed('b.ts')]))
  const page = await launch(fake)
  await expect(page.getByRole('group', { name: 'Filter files' })).toHaveCount(0)
  const rest = page.getByRole('region', { name: /^Not in the reading order/ })
  await expect(rest.locator('.file')).toHaveAttribute('data-path', 'a.ts')
  await expect(files(page).last()).toHaveAttribute('data-path', 'a.ts')
  await rest.locator('.file').click()
  await expect(page.locator('.bar-line .path')).toHaveText('a.ts')
  expect(fake.writes()).toEqual([])
})

test('Group by folder: without an author order a large review has folded folders', async () => {
  const fake = createFake(large)
  const page = await launch(fake)
  const api = page.getByRole('button', { name: /src\/api 0\/12/ })
  await expect(api).toHaveAttribute('aria-expanded', 'false')
  await api.click()
  await expect(page.getByRole('region', { name: 'src/api' }).locator('.file')).toHaveCount(4)
  await picture(page, 'file-list-steps-folders')
  expect(fake.writes()).toEqual([])
})
