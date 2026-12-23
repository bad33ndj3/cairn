import { expect, type Page } from '@playwright/test'
import { newFolder, picture, start, test, openFile } from './app'
import { createFake, link, other, people, sha } from './fake-gitlab'
import { sample } from './sample'

test('the running app answers the overview: your review and your own merge request', async () => {
  const fake = createFake(sample)
  fake.change((s) => (s.others = [
    other(30, { reviewers: [{ user: people.robin, state: 'unreviewed' }], updated: '2026-01-07T10:00:00Z' }),
    other(31, { author: people.robin }),
  ]))
  const { page } = await start(newFolder(), fake)
  const answer = await page.evaluate(() => (window as any).cairn.overview())
  expect(answer.ok).toBe(true)
  expect(answer.value.items.map((i: any) => [i.ref.iid, i.group, i.next])).toEqual([[30, 'review', 'Start reading'], [31, 'yours', 'Open']])
  expect(fake.writes()).toEqual([])
})

const overview = (page: Page) => page.getByRole('region', { name: 'Merge requests that need you' })
const group = (page: Page, name: string) => overview(page).getByRole('region', { name })
const rows = (page: Page, name: string) => group(page, name).getByRole('listitem')

test.describe('Groups by who has to act', () => {
  test('your review first, then your own merge requests, each with the next step', async () => {
    const order = `Why.\n\n<!-- cairn:v1 head=${sha('x')} -->\n1. **high** \`src/a.ts\`: Look.\n2. **high** \`src/b.ts\`: Look.\n<!-- /cairn -->\n`
    const fake = createFake(sample)
    fake.change((s) => (s.others = [
      other(30, { title: 'Count parcels per day', reviewers: [{ user: people.robin, state: 'unreviewed' }], description: order, updated: '2026-01-07T10:00:00Z' }),
      other(31, { title: 'Show the courier', author: people.robin, mergeable: true }),
      other(32, { title: 'Done already', reviewers: [{ user: people.robin, state: 'approved' }] }),
    ]))
    const { page } = await start(newFolder(), fake)
    await expect(rows(page, 'Waiting for your review')).toHaveCount(1)
    await expect(rows(page, 'Waiting for your review').first()).toContainText('Count parcels per day')
    await expect(rows(page, 'Waiting for your review').first()).toContainText('Start reading')
    await expect(rows(page, 'Waiting for your review').first()).toContainText('2 high')
    await expect(rows(page, 'Your merge requests').first()).toContainText('Merge')
    await expect(overview(page)).not.toContainText('Done already')
    // No reading order: no risk, and not "low".
    await expect(rows(page, 'Your merge requests').first()).not.toContainText(/high|low/)
    await picture(page, 'overview-groups')
  })

  test('Halfway: the review of the sample merge request goes on where it stopped', async () => {
    const fake = createFake(sample)
    fake.change((s) => (s.reviewers = [{ user: people.robin, state: 'unreviewed' }]))
    const { page } = await start(newFolder(), fake)
    await rows(page, 'Waiting for your review').first().click()
    await page.getByTestId('conversation').waitFor()
    await openFile(page, 'retry.ts')
    await page.getByRole('button', { name: /^Viewed/ }).click()
    await page.getByRole('button', { name: 'Merge requests', exact: true }).click()
    await expect(rows(page, 'Waiting for your review').first()).toContainText(/Continue, \d+ files left/)
    await expect(rows(page, 'Waiting for your review').first()).toContainText(/1 of \d+ viewed/)
  })

  test('Nothing waits: it says so, with the time of the check', async () => {
    const { page } = await start(newFolder(), createFake(sample))
    // The empty list has a title where the title of a full list stands, and one line that says what will come here.
    await expect(overview(page).getByRole('heading', { level: 1, name: 'Nothing waits for you' })).toBeVisible()
    await expect(overview(page)).toContainText('A merge request that needs you shows up here.')
    await expect(page.locator('.status-bar .sb-check')).toHaveAttribute('data-check', 'confirmed')
    await expect(page.locator('.status-bar .sb-check')).toHaveAttribute('title', /^Checked at \d\d:\d\d:\d\d\.$/)
    await picture(page, 'overview-nothing')
  })

  test('Part cannot be fetched: the project is named, and the rest shows', async () => {
    const fake = createFake(sample)
    fake.change((s) => {
      s.others = [other(30, { reviewers: [{ user: people.robin, state: 'unreviewed' }] }), other(31, { author: people.robin })]
      s.faults = [{ match: 'projects/5151/merge_requests/30/reviewers', times: 99, act: 500 }]
    })
    const { page } = await start(newFolder(), fake)
    await expect(overview(page)).toContainText('parcels/web did not answer')
    await expect(rows(page, 'Waiting for your review')).toHaveCount(1)
    await picture(page, 'overview-missing')
  })

  test('signed out: no list, and no request for it', async () => {
    const fake = createFake(sample)
    const { page } = await start(newFolder(), fake, {}, { signedOut: true })
    await expect(page.getByRole('button', { name: 'Sign in with GitLab' })).toBeVisible()
    await expect(overview(page)).toHaveCount(0)
    expect(fake.log().filter((l) => l.path.startsWith('merge_requests'))).toEqual([])
  })
})

test('asks again on focus on the start screen, and never while a review is open', async () => {
  const fake = createFake(sample)
  const { page } = await start(newFolder(), fake)
  const lists = () => fake.log().filter((l) => l.path.startsWith('merge_requests?')).length
  await expect(overview(page)).toContainText('Nothing waits for you')
  // The window can get the focus once while it starts.
  await page.waitForTimeout(500)
  await page.getByLabel('Link to a merge request').fill(link)
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  await page.getByTestId('conversation').waitFor()
  const before = lists()
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await page.waitForTimeout(500)
  expect(lists()).toBe(before)
  await page.getByRole('button', { name: 'Merge requests', exact: true }).click()
  await expect.poll(lists).toBe(before + 2)
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect.poll(lists).toBe(before + 4)
})

test.describe('Search or paste', () => {
  const withList = () => {
    const fake = createFake(sample)
    fake.change((s) => (s.others = [
      other(30, { title: 'Count parcels per day', reviewers: [{ user: people.robin, state: 'unreviewed' }] }),
      other(31, { title: 'Show the courier', author: people.robin }),
    ]))
    return fake
  }
  const field = (page: Page) => page.getByLabel('Search, or paste a GitLab link to a merge request')

  test('Search: only what fits stays', async () => {
    const { page } = await start(newFolder(), withList())
    await expect(rows(page, 'Your merge requests')).toHaveCount(1)
    await field(page).fill('courier')
    await expect(group(page, 'Waiting for your review')).toHaveCount(0)
    await expect(rows(page, 'Your merge requests')).toHaveCount(1)
    await field(page).fill('per day')
    await expect(rows(page, 'Waiting for your review')).toContainText('Count parcels per day')
    await expect(group(page, 'Your merge requests')).toHaveCount(0)
    await picture(page, 'overview-search')
  })

  test('Enter opens the first merge request that fits', async () => {
    const fake = withList()
    fake.change((s) => (s.reviewers = [{ user: people.robin, state: 'unreviewed' }]))
    const { page } = await start(newFolder(), fake)
    await field(page).fill('failed parcels')
    await expect(rows(page, 'Waiting for your review')).toHaveCount(1)
    await field(page).press('Enter')
    await page.getByTestId('conversation').waitFor()
  })

  test('Link: a merge request that is not in the list can be opened', async () => {
    const { page } = await start(newFolder(), withList())
    await expect(rows(page, 'Your merge requests')).toHaveCount(1)
    await field(page).fill(link)
    await expect(overview(page)).toContainText('!12 in parcels/api')
    await expect(overview(page)).toContainText('This merge request is not in your list.')
    await overview(page).getByRole('button', { name: /!12 in parcels\/api/ }).click()
    await page.getByTestId('conversation').waitFor()
  })

  test('Link to another server: the same message as the start screen', async () => {
    const { page } = await start(newFolder(), withList())
    await expect(rows(page, 'Your merge requests')).toHaveCount(1)
    await field(page).fill('https://gitlab.example.com/parcels/api/-/merge_requests/12')
    await expect(overview(page)).toContainText('cairn works with gitlab.com only for now')
    await expect(overview(page).getByRole('listitem')).toHaveCount(0)
  })

  test('Nothing found: it says so, and the search can be cleared', async () => {
    const { page } = await start(newFolder(), withList())
    await expect(rows(page, 'Your merge requests')).toHaveCount(1)
    await field(page).fill('zebra')
    await expect(overview(page)).toContainText('Nothing matches “zebra”.')
    await overview(page).getByRole('button', { name: 'Clear the search' }).click()
    await expect(field(page)).toHaveValue('')
    await expect(rows(page, 'Your merge requests')).toHaveCount(1)
  })
})

test('Drafts wait closed at the bottom, and Refresh asks GitLab again', async () => {
  const fake = createFake(sample)
  fake.change((s) => (s.others = [
    other(30, { title: 'Show the courier', author: people.robin, mergeable: true }),
    { ...other(31, { title: 'Half a plan', author: people.robin }), mr: { ...other(31, { title: 'Half a plan', author: people.robin }).mr, draft: true } },
  ]))
  const { page } = await start(newFolder(), fake)
  await expect(rows(page, 'Your merge requests')).toHaveCount(1)
  // The list says "unchecked". The merge request on its own says it can be merged.
  await expect(rows(page, 'Your merge requests').first()).toContainText('Merge')
  await expect(rows(page, 'Your merge requests').first()).toContainText('web!30 · Sam'.replace('Sam', 'Robin'))
  const drafts = overview(page).getByRole('group', { name: 'Drafts' })
  await expect(drafts.locator('summary')).toHaveText('1 draft')
  await expect(drafts.getByText('Half a plan')).toBeHidden()
  await picture(page, 'overview-lessons')
  await drafts.locator('summary').click()
  await expect(drafts.getByText('Half a plan')).toBeVisible()
  const lists = () => fake.log().filter((l) => l.path.startsWith('merge_requests?')).length
  const before = lists()
  await page.locator('.status-bar').getByRole('button', { name: 'Refresh' }).click()
  await expect.poll(lists).toBe(before + 2)
})

test('Come back: the last list is there at once, while cairn checks again', async () => {
  const fake = createFake(sample)
  fake.change((s) => {
    s.reviewers = [{ user: people.robin, state: 'unreviewed' }]
    s.others = [other(31, { title: 'Show the courier', author: people.robin })]
  })
  const { page } = await start(newFolder(), fake)
  await rows(page, 'Waiting for your review').first().click()
  await page.getByTestId('conversation').waitFor()
  // GitLab is slow now: the lists wait until the test lets them go.
  fake.change((s) => void (s.hold = 'merge_requests?'))
  await page.getByRole('button', { name: 'Merge requests', exact: true }).click()
  await expect(rows(page, 'Your merge requests')).toContainText('Show the courier')
  // A check by itself: the bar says it in the tooltip of Refresh and with the turning icon, not in words.
  const check = page.locator('.status-bar .sb-check')
  await expect(check).not.toHaveAttribute('data-check', 'confirmed')
  await expect(check).toHaveAttribute('title', /Checking GitLab…$/)
  await expect(check.getByRole('button', { name: 'Refresh', exact: true })).toHaveClass(/turning/)
  await expect(page.locator('.status-bar')).not.toContainText('Checking GitLab')
  fake.change((s) => void (s.hold = undefined))
  await expect(check).toHaveAttribute('data-check', 'confirmed')
  await expect(check.getByRole('button', { name: 'Refresh', exact: true })).not.toHaveClass(/turning/)
})
