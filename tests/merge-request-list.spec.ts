import { expect, type Page } from '@playwright/test'
import { close, newFolder, oauthOf, picture, start, test } from './app'
import { facePath, facePng, faceUrl } from './faces'
import { createFake, fifty, inOneProject, other, people, sha } from './fake-gitlab'
import { sample } from './sample'

// The list of merge requests on the start screen: rows of 48 px, filters with counts, a project picker and the keyboard. Invented data only.
const wide = { CAIRN_WIDTH: '1440', CAIRN_HEIGHT: '1000' }
const overview = (page: Page) => page.getByRole('region', { name: 'Merge requests that need you' })
const group = (page: Page, name: string) => overview(page).getByRole('region', { name })
const rows = (page: Page) => overview(page).locator('.mr-row')
const head = (page: Page, name: string) => group(page, name).locator('summary')
const scroller = (page: Page) => page.locator('main.start')
const filter = (page: Page, name: string) => overview(page).getByRole('group', { name: 'Status' }).getByRole('button', { name: new RegExp(`^${name} \\d+$`) })
const scope = (page: Page, name: string) => overview(page).getByRole('group', { name: 'Whose merge requests' }).getByRole('button', { name, exact: true })
const top = async (page: Page, selector: ReturnType<typeof head>) => (await selector.boundingBox())!.y
const fiftyAnd12 = () => {
  const fake = createFake(sample)
  // The sample merge request !12 is the only one cairn can open. It is the oldest in "Waiting for your review".
  fake.change((s) => {
    s.others = fifty({ width: 120 })
    s.reviewers = [{ user: people.robin, state: 'unreviewed' }]
  })
  return fake
}

test('Overlapping refreshes: the newest list stays when the first reply arrives last', async () => {
  const fake = createFake(sample)
  const hold = '/merge_requests/30/reviewers'
  fake.change((s) => {
    s.others = inOneProject()
    s.hold = hold
  })
  const { page, oauth } = await start(newFolder(), fake, wide)
  await expect.poll(() => oauth.api.some((a) => a.path.includes(hold))).toBe(true)
  fake.change((s) => (s.others = inOneProject().slice(1)))
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect(rows(page)).toHaveCount(2)
  fake.change((s) => delete s.hold)
  await expect.poll(() => fake.log().some((a) => a.path.includes(hold))).toBe(true)
  // Allow the older reply to reach the window.
  await page.waitForTimeout(300)
  await expect(rows(page)).toHaveCount(2)
  await expect(overview(page)).not.toContainText('Count parcels per day')
  expect(fake.writes()).toEqual([])
})

test.describe('Rows on two lines', () => {
  test('50 rows scroll with the group heads in place, and each row is 48 px high', async () => {
    const { page } = await start(newFolder(), fiftyAnd12(), wide)
    await expect(rows(page)).toHaveCount(51)
    await expect(overview(page).getByRole('heading', { level: 1 })).toHaveText('41 merge requests need you')
    for (const box of await rows(page).evaluateAll((all) => all.slice(0, 5).map((r) => r.getBoundingClientRect().height))) expect(box).toBe(48)
    const view = (await scroller(page).boundingBox())!
    // The fifth row of a group at the top of the window, under the head.
    const toFifth = async (name: string) => {
      const fifth = (await group(page, name).locator('.mr-row').nth(4).boundingBox())!
      await scroller(page).evaluate((el, by) => void (el.scrollTop += by), fifth.y - view.y)
      expect(Math.abs((await top(page, head(page, name))) - view.y)).toBeLessThanOrEqual(1)
      await expect(head(page, name)).toBeInViewport()
    }
    await test.step('scrolled into a group: its head stays on top', async () => {
      await toFifth('Yours to fix')
      await expect(rows(page).first()).not.toBeInViewport()
    })
    await test.step('scrolled into the next group: that head takes the place', async () => {
      await toFifth('Waiting for your review')
      await expect(head(page, 'Yours to fix')).not.toBeInViewport()
    })
    await picture(page, 'list-fifty-scrolled')
  })

  test('Same width for a short and a long list: 1200 pixels in a window of 1800, with 5 rows and with 51', async () => {
    const widths: number[] = []
    for (const most of [4, 50]) {
      const fake = fiftyAnd12()
      fake.change((s) => { s.others = s.others!.slice(0, most) })
      const { page, app } = await start(newFolder(), fake, { CAIRN_WIDTH: '1800', CAIRN_HEIGHT: '1000' })
      await expect(rows(page).first()).toBeVisible()
      expect(await rows(page).count()).toBeGreaterThanOrEqual(Math.min(most, 11))
      widths.push((await overview(page).boundingBox())!.width)
      await picture(page, `list-width-${most}`)
      await app.close()
    }
    expect(widths).toEqual([1200, 1200])
  })

  test('a title of 120 characters does not push the status off the row', async () => {
    const { page } = await start(newFolder(), fiftyAnd12(), wide)
    const first = rows(page).filter({ hasText: 'api!100 ' })
    const title = first.locator('.mr-title')
    await expect(title).toHaveText(/^.{120}$/)
    const [row, name, facts, status, age] = await Promise.all([first, title, first.locator('.mr-facts'), first.locator('.mr-status'), first.locator('.mr-age')].map(async (l) => (await l.boundingBox())!))
    expect(row.height).toBe(48)
    // The title has a line of its own, and the quiet facts stand below it.
    expect(facts.x).toBe(name.x)
    expect(facts.y).toBeGreaterThanOrEqual(name.y + name.height)
    expect(facts.y + facts.height).toBeLessThanOrEqual(row.y + row.height)
    expect(name.x + name.width).toBeLessThanOrEqual(status.x)
    expect(status.x + status.width).toBeLessThanOrEqual(age.x)
    expect(age.x + age.width).toBeLessThanOrEqual(row.x + row.width)
    // The usual step is said, and stands in the tooltip.
    await expect(first.locator('.mr-next')).toHaveText('Start reading')
    await expect(first).toHaveAttribute('title', 'Start reading')
    await expect(first.locator('.mr-status')).toHaveText('Pipeline failed')
    // Cut, with the full title in the tooltip.
    expect(await title.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true)
    await expect(title).toHaveAttribute('title', /^.{120}$/)
    await expect(first).toContainText('api!100 · Sam')
    await picture(page, 'list-long-title')
  })

  test('Narrow window: at 700 pixels the title keeps its room, the number stays whole and the name of the author gives way', async () => {
    const { page } = await start(newFolder(), fiftyAnd12(), { CAIRN_WIDTH: '700', CAIRN_HEIGHT: '900' })
    const first = rows(page).filter({ hasText: 'api!100 ' })
    await expect(first.locator('.mr-title')).toHaveText(/^.{120}$/)
    const [row, title, ref, status, age] = await Promise.all([first, first.locator('.mr-title'), first.locator('.mr-ref'), first.locator('.mr-status'), first.locator('.mr-age')].map(async (l) => (await l.boundingBox())!))
    expect(row.height).toBe(48)
    expect(title.width).toBeGreaterThanOrEqual(300)
    // The number of the merge request is whole. The author is cut, and the tooltip has both.
    expect(await first.locator('.mr-ref').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    expect(ref.y).toBeGreaterThanOrEqual(title.y + title.height)
    await expect(first.locator('.mr-meta')).toHaveAttribute('title', 'api!100 · Sam')
    await expect(first).toContainText('api!100 · Sam')
    // Status and age stay on the row.
    expect(status.x).toBeGreaterThanOrEqual(title.x + title.width)
    expect(age.x).toBeGreaterThanOrEqual(status.x + status.width)
    expect(age.x + age.width).toBeLessThanOrEqual(row.x + row.width)
    await expect(first.locator('.mr-next')).toHaveText('Start reading')
    await expect(first.locator('.mr-status')).toHaveText('Pipeline failed')
    await picture(page, 'list-narrow')
  })
})

test.describe('Scope and status filters', () => {
  test('Counts per filter, zero stays visible, and one status per row', async () => {
    const { page } = await start(newFolder(), fiftyAnd12(), wide)
    await expect(rows(page)).toHaveCount(51)
    // !12 has no pipeline and GitLab says "unchecked" for it in the fake: no status, so it is in no filter.
    await expect(filter(page, 'Blocked')).toHaveText('Blocked 20')
    await expect(filter(page, 'Ready to merge')).toHaveText('Ready to merge 2')
    await expect(filter(page, 'Waiting for approval')).toHaveText('Waiting for approval 10')
    await expect(filter(page, 'Open threads')).toHaveText('Open threads 9')
    await test.step('Blocked: a failed pipeline or a conflict', async () => {
      await filter(page, 'Blocked').click()
      await expect(filter(page, 'Blocked')).toHaveAttribute('aria-pressed', 'true')
      await expect(rows(page)).toHaveCount(20)
      for (const words of await overview(page).locator('.mr-status').allTextContents()) expect(['Pipeline failed', 'Conflict']).toContain(words)
      await filter(page, 'Blocked').click()
      await expect(rows(page)).toHaveCount(51)
    })
    await test.step('Mine: only your own, and the counts follow', async () => {
      await scope(page, 'Mine').click()
      await expect(rows(page)).toHaveCount(15)
      await expect(group(page, 'Waiting for your review')).toHaveCount(0)
      await expect(filter(page, 'Ready to merge')).toHaveText('Ready to merge 2')
      await expect(filter(page, 'Blocked')).toHaveText('Blocked 6')
      await expect(filter(page, 'Open threads')).toHaveText('Open threads 2')
      await scope(page, 'To review').click()
      await expect(rows(page)).toHaveCount(36)
      await expect(filter(page, 'Ready to merge')).toHaveText('Ready to merge 0')
      await expect(filter(page, 'Ready to merge')).toBeVisible()
    })
    await picture(page, 'list-filters')
  })
})

test.describe('Projects', () => {
  test('One project hides the picker', async () => {
    const fake = createFake(sample)
    fake.change((s) => (s.others = inOneProject()))
    const { page } = await start(newFolder(), fake, wide)
    await expect(rows(page)).toHaveCount(3)
    await expect(overview(page).getByRole('button', { name: /^Projects:/ })).toHaveCount(0)
    await expect(filter(page, 'Open threads')).toHaveText('Open threads 0')
    await expect(rows(page).filter({ hasText: 'Count parcels per day' }).locator('.mr-status')).toHaveText('Pipeline failed')
    await picture(page, 'list-one-project')
  })

  test('Many projects: the picker finds and chooses one, with how many need you', async () => {
    const { page } = await start(newFolder(), fiftyAnd12(), wide)
    const picker = overview(page).getByRole('button', { name: /^Projects:/ })
    await expect(picker).toHaveText('Projects: All 14')
    await picker.click()
    await page.getByRole('searchbox', { name: 'Find a project' }).fill('maps')
    const menu = overview(page).getByRole('group', { name: 'Projects' })
    await expect(menu.getByRole('button')).toHaveCount(1)
    await expect(menu.getByRole('button', { name: /parcels\/maps/ })).toHaveText('parcels/maps3')
    await picture(page, 'list-picker')
    await menu.getByRole('button', { name: /parcels\/maps/ }).click()
    await expect(picker).toHaveText('Projects: parcels/maps')
    await expect(rows(page)).toHaveCount(3)
    for (const text of await rows(page).allTextContents()) expect(text).toContain('maps!')
    await expect(overview(page).getByRole('heading', { level: 1 })).toHaveText('3 merge requests need you')
  })
})

test.describe('Come back', () => {
  test('scroll position and folds survive opening a merge request and coming back', async () => {
    const { page } = await start(newFolder(), fiftyAnd12(), wide)
    await expect(rows(page)).toHaveCount(51)
    await head(page, 'Waiting for others').click()
    await expect(group(page, 'Waiting for others').locator('.mr-row').first()).toBeHidden()
    const twelve = rows(page).filter({ hasText: 'Send failed parcels again' })
    await twelve.scrollIntoViewIfNeeded()
    const scrolled = await scroller(page).evaluate((el) => el.scrollTop)
    expect(scrolled).toBeGreaterThan(200)
    await twelve.click()
    await page.getByTestId('conversation').waitFor()
    await page.getByRole('button', { name: 'Merge requests', exact: true }).click()
    await expect(rows(page).first()).toBeVisible()
    expect(await scroller(page).evaluate((el) => el.scrollTop)).toBe(scrolled)
    await expect(group(page, 'Waiting for others').locator('.mr-row').first()).toBeHidden()
    await expect(group(page, 'Waiting for others').locator('details')).not.toHaveAttribute('open')
  })
})

/** Every section with its rows, from top to bottom, as `Ready to merge: 31`. */
const stand = (page: Page) => overview(page).locator('.mr-group').evaluateAll((all) => all.map((g) => `${g.getAttribute('aria-label')}: ${[...g.querySelectorAll('.mr-ref')].map((r) => r.textContent!.split('!')[1]).join(' ')}`))
const mine = [{ user: people.robin, state: 'unreviewed' }]
const bot = { id: 9, name: 'update-bot', username: 'update-bot' }
const at = (hour: number) => `2026-01-05T${String(hour).padStart(2, '0')}:00:00Z`
const everyGroup = () => {
  const fake = createFake(sample)
  fake.change((s) => {
    s.graphql = true
    s.others = [
      other(30, { reviewers: mine, updated: at(12) }),
      other(31, { reviewers: mine, updated: at(9) }),
      other(32, { reviewers: mine, updated: at(1), pipeline: 'failed' }),
      other(33, { reviewers: mine, updated: at(2), conflict: true, merge: 'conflict' }),
      other(34, { reviewers: mine, updated: at(8), mergeable: true }),
      other(40, { author: people.robin, updated: at(9), mergeable: true }),
      other(41, { author: people.robin, updated: at(9), threads: true, merge: 'discussions_not_resolved' }),
      other(42, { author: people.robin, updated: at(10), pipeline: 'failed', merge: 'ci_must_pass' }),
      other(43, { author: people.robin, updated: at(9) }),
      other(50, { reviewers: [{ user: people.robin, state: 'requested_changes' }], updated: at(8) }),
      other(60, { title: 'chore(deps): Update the router', author: bot, reviewers: mine, updated: at(3) }),
      other(61, { title: 'chore(deps): Update the map', author: bot, reviewers: mine, updated: at(2), pipeline: 'failed' }),
      other(70, { author: people.robin, draft: true, merge: 'draft_status', updated: at(9) }),
    ]
  })
  return fake
}
const bots = (page: Page) => group(page, 'Updates from bots')

test.describe('Sections by status and by turn', () => {
  test('Every section: what can be merged, what to fix, reviews with the stuck ones last, others, bots and drafts', async () => {
    const { page } = await start(newFolder(), everyGroup(), wide)
    await expect(rows(page).first()).toBeVisible()
    expect(await stand(page)).toEqual([
      'Ready to merge: 34 40', 'Yours to fix: 42 41', 'Waiting for your review: 31 30 32 33', 'Waiting for others: 50 43', 'Updates from bots: 60 61', 'Drafts: 70',
    ])
    // A failed pipeline or a conflict still waits for the user, so it counts. What waits for others and the draft do not.
    await expect(overview(page).getByRole('heading', { level: 1 })).toHaveText('10 merge requests need you')
    await expect(group(page, 'Waiting for your review').locator('.mr-status')).toHaveText(['Waiting for approval', 'Waiting for approval', 'Pipeline failed', 'Conflict'])
    await picture(page, 'list-sections')
  })

  test('Updates from bots: one closed line that says what is in it, opened by a filter, and the fold of the user stays', async () => {
    const fake = everyGroup()
    fake.change((s) => (s.reviewers = mine))
    const { page } = await start(newFolder(), fake, wide)
    const line = head(page, 'Updates from bots')
    await expect(line).toHaveText('Updates from bots 21 pipeline failed1 waiting for approval')
    await expect(bots(page).locator('.mr-row').first()).toBeHidden()
    await test.step('A filter shows the rows it counts, and the fold comes back after it', async () => {
      await filter(page, 'Blocked').click()
      await expect(bots(page).locator('.mr-row')).toHaveCount(1)
      await expect(bots(page).locator('.mr-row')).toBeVisible()
      await filter(page, 'Blocked').click()
      await expect(bots(page).locator('.mr-row').first()).toBeHidden()
    })
    await test.step('Opened by the user: open after a new list, and after a review', async () => {
      await line.click()
      await head(page, 'Drafts').click()
      await expect(bots(page).locator('.mr-row').first()).toBeVisible()
      // What is in it can be seen now.
      await expect(line.locator('.mr-inside')).toBeHidden()
      fake.change((s) => (s.others = s.others!.filter((x) => x.mr.iid !== 60)))
      await page.locator('.status-bar').getByRole('button', { name: 'Refresh' }).click()
      await expect(bots(page).locator('.mr-row')).toHaveCount(1)
      await expect(bots(page).locator('.mr-row')).toBeVisible()
      await rows(page).filter({ hasText: 'Send failed parcels again' }).click()
      await page.getByTestId('conversation').waitFor()
      await page.getByRole('button', { name: 'Merge requests', exact: true }).click()
      await expect(bots(page).locator('.mr-row')).toBeVisible()
      await expect(group(page, 'Drafts').locator('.mr-row')).toBeVisible()
    })
  })

  test('A new status does not move a row under the pointer, or take the focus from it', async () => {
    const fake = everyGroup()
    const { page } = await start(newFolder(), fake, wide)
    const row = (iid: number) => rows(page).filter({ hasText: `web!${iid} ` })
    const change = (iid: number, merge: string) => fake.change((s) => (s.others!.find((x) => x.mr.iid === iid)!.mr.detailed_merge_status = merge))
    const refresh = () => page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await expect(row(43)).toBeVisible()
    await test.step('Under the pointer, also with a filter that it does not fit anymore', async () => {
      await filter(page, 'Waiting for approval').click()
      await row(43).hover()
      const [before, was] = [await stand(page), await row(43).boundingBox()]
      change(43, 'mergeable')
      await refresh()
      await expect(row(43).locator('.mr-status')).toHaveText('Ready to merge')
      expect(await stand(page)).toEqual(before)
      expect(await row(43).boundingBox()).toEqual(was)
      await page.mouse.move(2, 500)
      await expect(row(43)).toHaveCount(0)
      await filter(page, 'Waiting for approval').click()
      await expect(group(page, 'Ready to merge').locator('.mr-row')).toHaveCount(3)
    })
    await test.step('With the focus of the keyboard', async () => {
      await row(30).focus()
      const before = await stand(page)
      change(30, 'mergeable')
      await refresh()
      await expect(row(30).locator('.mr-status')).toHaveText('Ready to merge')
      await expect(row(30)).toBeFocused()
      expect(await stand(page)).toEqual(before)
      await page.keyboard.press('ArrowDown')
      await expect(row(32)).toBeFocused()
      expect(await stand(page)).toEqual(before)
    })
    await page.getByRole('searchbox').first().focus()
    await expect(group(page, 'Ready to merge').locator('.mr-row')).toHaveCount(4)
  })

  test('With a reading order: a quiet mark after the author, that never contradicts the risk, and stays after a restart', async () => {
    const fake = createFake(sample)
    const order = (level: string, name = 'now') => `Why.\n\n<!-- cairn:v2 head=${sha(name)} -->\n### Before: Why.\n1. **${level}** \`src/a.ts\`\n<!-- /cairn -->\n`
    fake.change((s) => {
      s.graphql = true
      s.others = [
        other(30, { reviewers: mine, updated: at(1), head: sha('now'), description: order('high') }),
        other(31, { reviewers: mine, updated: at(2), head: sha('now'), description: order('low') }),
        other(32, { reviewers: mine, updated: at(3), head: sha('now'), description: order('low', 'before') }),
        other(33, { reviewers: mine, updated: at(4), head: sha('now'), description: order('high').replace('<!-- /cairn -->', '') }),
        other(34, { reviewers: mine, updated: at(5), head: sha('now') }),
      ]
    })
    const folder = newFolder()
    const see = async (page: Page) => {
      const found = await rows(page).evaluateAll((all) => all.map((r) => {
        const mark = r.querySelector('.mr-order')
        return [r.querySelector('.mr-ref')!.textContent, mark?.getAttribute('title') ?? '', mark?.textContent ?? '', r.querySelector('.mr-risk')?.textContent ?? '']
      }))
      expect(found).toEqual([
        ['web!30', 'With a reading order', 'With a reading order', '1 high'],
        ['web!31', 'With a reading order', 'With a reading order', ''],
        ['web!32', 'With a reading order, written for an older commit', 'With a reading order', ''],
        ['web!33', '', '', ''],
        ['web!34', '', '', ''],
      ])
      // As quiet as the author beside it, and not a status.
      const color = (selector: string) => rows(page).first().locator(selector).evaluate((e) => getComputedStyle(e).color)
      expect(await color('.mr-order')).toBe(await color('.mr-by'))
    }
    const first = await start(folder, fake, wide, { keepLogin: true })
    await expect(rows(first.page)).toHaveCount(5)
    await see(first.page)
    await picture(first.page, 'list-reading-order')
    await close(first.app)
    fake.change((s) => (s.hold = 'graphql'))
    const { page } = await start(folder, fake, wide, { keepLogin: true })
    await expect(rows(page)).toHaveCount(5)
    await see(page)
    fake.change((s) => delete s.hold)
  })

  test('Faces: letters first, then the pictures in the same place, and no question to GitLab for them', async () => {
    const [robin, sam] = [1, 2].map((id) => ({ ...(id === 1 ? people.robin : people.sam), avatar_url: faceUrl(id) }))
    for (const graphql of [true, false]) {
      const fake = createFake(sample)
      fake.change((s) => {
        Object.assign(s, { graphql, me: robin })
        s.others = [other(30, { author: sam, reviewers: mine, updated: at(9) }), other(31, { author: robin, updated: at(9) }), other(32, { author: { ...bot, avatar_url: null }, reviewers: mine, updated: at(9) })]
      })
      const oauth = await oauthOf(fake)
      oauth.faces = { [facePath(1)]: { body: facePng([38, 92, 140], [244, 208, 178]) }, [facePath(2)]: { body: facePng([222, 178, 70], [92, 58, 44]) } }
      let go!: () => void
      oauth.holdFaces = new Promise<void>((done) => (go = done))
      const { app, page } = await start(newFolder(), fake, wide)
      await expect(rows(page)).toHaveCount(3)
      await expect.poll(() => new Set(oauth.faceLog.map((r) => r.path)).size).toBe(2)
      await expect(rows(page).locator('.avatar').first()).toHaveText('S')
      const places = () => rows(page).locator('.avatar, .mr-title, .mr-status').evaluateAll((all) => all.map((e) => JSON.stringify(e.getBoundingClientRect())))
      const before = await places()
      go()
      await expect(rows(page).locator('.avatar img')).toHaveCount(2)
      expect(await places()).toEqual(before)
      expect(fake.log().filter((l) => /^users|^avatar/.test(l.path))).toEqual([])
      if (graphql) await picture(page, 'list-faces')
      await app.close()
    }
  })
})

test('Keyboard: down from the field goes into the list, up and down move, Enter opens', async () => {
  const fake = createFake(sample)
  fake.change((s) => {
    s.others = inOneProject()
    s.reviewers = [{ user: people.robin, state: 'unreviewed' }]
  })
  const { page } = await start(newFolder(), fake, wide)
  await expect(rows(page)).toHaveCount(4)
  const focused = () => page.evaluate(() => document.activeElement?.textContent ?? '')
  await page.getByLabel('Search, or paste a GitLab link to a merge request').focus()
  await page.keyboard.press('ArrowDown')
  await expect.poll(focused).toContain('Show the courier')
  await page.keyboard.press('ArrowDown')
  // The group head is on the way: Enter there folds the group.
  await expect.poll(focused).toMatch(/^Waiting for your review/)
  await page.keyboard.press('ArrowUp')
  await expect.poll(focused).toContain('Show the courier')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await expect.poll(focused).toContain('Send failed parcels again')
  await page.keyboard.press('Enter')
  await page.getByTestId('conversation').waitFor()
})

test('GitLab does not answer: a line above the list, the last list stays, and it goes when GitLab is back', async () => {
  const fake = createFake(sample)
  fake.change((s) => (s.others = inOneProject()))
  const { page } = await start(newFolder(), fake, wide)
  await expect(rows(page)).toHaveCount(3)
  fake.change((s) => (s.cut = true))
  await page.locator('.status-bar').getByRole('button', { name: 'Refresh' }).click()
  const line = overview(page).locator('.list-line')
  await expect(line).toHaveText(/^GitLab does not answer\. The list is from \d+ s ago\. cairn tries again by itself\.$/)
  // Above the list, and the rows stay.
  expect((await line.boundingBox())!.y).toBeLessThan((await rows(page).first().boundingBox())!.y)
  await expect(rows(page)).toHaveCount(3)
  await picture(page, 'list-no-answer')
  fake.change((s) => (s.cut = false))
  await page.locator('.status-bar').getByRole('button', { name: 'Refresh' }).click()
  await expect(line).toHaveCount(0)
})

test('Progress of a large merge request: the bar stays inside its own small track', async () => {
  const paths = Array.from({ length: 12 }, (_, i) => `docs/route-${10 + i}.md`)
  const fake = createFake(Object.fromEntries(paths.map((path, i) => [path, { new: `# Route ${i}\n` }])))
  fake.change((s) => {
    s.reviewers = [{ user: people.robin, state: 'unreviewed' }]
    s.others = inOneProject()
  })
  const { page } = await start(newFolder(), fake, wide)
  const row = rows(page).filter({ hasText: 'Send failed parcels again' })
  await row.click()
  await page.locator('.files-tab').click()
  await expect(page.locator('.bar-line .path')).toHaveText(paths[0])
  await page.getByRole('button', { name: 'Viewed, next' }).click()
  await expect(page.locator('.bar-line .path')).toHaveText(paths[1])
  await page.locator('.band').getByRole('button', { name: 'Merge requests' }).click()
  await expect(row.locator('.mr-viewed')).toContainText('1 of 12 viewed')
  await picture(page, 'home-large-progress')
  const track = (await row.locator('.track').boundingBox())!
  const fill = (await row.locator('.track > span').boundingBox())!
  expect(fill).toMatchObject({ x: track.x, y: track.y, height: track.height })
  expect(Math.abs(fill.width - track.width * 0.08)).toBeLessThan(1)
})

for (const theme of ['Black', 'Light', 'Lavender']) {
  test(`Progress after reading in ${theme}: the home row has 3 of 9 viewed and risk from the order`, async () => {
    const paths = Array.from({ length: 9 }, (_, i) => `docs/route-${i}.md`)
    const order = paths.map((path, i) => `${i + 1}. **${i < 2 ? 'high' : 'low'}** \`${path}\`: Check the retry limit.`)
    const fake = createFake(Object.fromEntries(paths.map((path, i) => [path, { new: `# Route ${i}\n` }])), [`<!-- cairn:v2 head=${sha('head')} -->`, '### Delivery: Read the routes.', ...order, '<!-- /cairn -->'].join('\n'))
    fake.change((s) => {
      s.reviewers = [{ user: people.robin, state: 'unreviewed' }]
      s.others = inOneProject()
    })
    const { page } = await start(newFolder(), fake, { CAIRN_HEIGHT: '900' })
    const band = page.locator('.band')
    if (theme !== 'Black') {
      await band.getByRole('button', { name: 'Settings' }).click()
      await page.getByRole('region', { name: 'Theme', exact: true }).getByRole('button', { name: new RegExp(`^${theme}`) }).click()
      await band.getByRole('button', { name: 'Merge requests' }).click()
    }
    await expect(band.getByRole('searchbox')).toBeEditable()
    await expect(page.locator('main.start form')).toHaveCount(0)
    const row = rows(page).filter({ hasText: 'Send failed parcels again' })
    await expect(row.locator('.mr-risk')).toHaveText('2 high')
    await expect(rows(page).filter({ hasText: 'Show the courier' }).locator('.mr-risk')).toHaveCount(0)
    await row.click()
    await page.locator('.files-tab').click()
    for (let i = 0; i < 3; i++) {
      await expect(page.locator('.bar-line .path')).toHaveText(paths[i])
      await page.getByRole('button', { name: 'Viewed, next' }).click()
    }
    await expect(page.locator('.bar-line .path')).toHaveText(paths[3])
    await band.getByRole('button', { name: 'Merge requests' }).click()
    await expect(row.locator('.mr-viewed')).toContainText('3 of 9 viewed')
    await expect(row.locator('.dots .on')).toHaveCount(3)
    await expect(row.locator('.mr-risk')).toHaveText('2 high')
    await picture(page, `home-${theme === 'Black' ? 'oled' : theme.toLowerCase()}`)
    expect(fake.writes()).toEqual([])
  })
}
