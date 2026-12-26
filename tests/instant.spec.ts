import { expect, type Page } from '@playwright/test'
import { close, newFolder, picture, signOut, start, test, toFiles } from './app'
import { createFake, discussion, link, other, people, sha, type Fake, type Files } from './fake-gitlab'

// What this computer has is on the screen before GitLab answers, and the screen says that it is stored.
const code = (n: number, changed: boolean) => `// file ${n}\n${Array.from({ length: 30 }, (_, i) => (changed && i === 9 ? `  now(${n})` : `  step(${i})`)).join('\n')}\n`
const files: Files = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`src/file-${String(i + 1).padStart(2, '0')}.ts`, { old: code(i + 1, false), new: code(i + 1, true) }]))
const name = (n: number) => `src/file-${String(n).padStart(2, '0')}.ts`
const bar = (page: Page) => page.locator('.status-bar')
const talk = (page: Page) => page.getByTestId('conversation')
const stored = /Stored version(, \d+ (min|h|d) behind)?\. Checking GitLab…/
const says = (fake: Fake, words: string) => fake.change((s) => void s.discussions.push(discussion(people.sam, words)))
const open = async (page: Page) => {
  await page.getByLabel('Link to a merge request').fill(link)
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  await talk(page).waitFor()
}
const again = (page: Page) => page.getByRole('button', { name: /Send failed parcels again/ }).last().click()
/** Opened once, and then cairn started again. */
const before = async (fake: Fake, options = {}) => {
  const at = newFolder()
  const { page, app } = await start(at, fake, {}, options)
  await open(page)
  // GitLab confirmed what is on the screen: the bar has no word about the check, and the tooltip of Refresh has its time.
  await expect(bar(page).locator('.sb-check')).toHaveAttribute('data-check', 'confirmed')
  await close(app)
  return at
}

test.describe('Open what this computer has', () => {
  test('Slow GitLab: the stored version is there first, says that it is stored, and the news comes after it', async () => {
    const fake = createFake(files, 'Please read the spec first.')
    const at = await before(fake)
    says(fake, 'Written since')
    fake.change((s) => void (s.hold = 'merge_requests/12'))
    const { page } = await start(at, fake)
    await again(page)
    await expect(talk(page)).toContainText('Please read the spec first.')
    await expect(bar(page)).toContainText(stored)
    await picture(page, 'instant-stored')
    await expect(talk(page)).not.toContainText('Written since')
    fake.change((s) => void (s.hold = undefined))
    await expect(talk(page)).toContainText('Written since')
    await expect(bar(page)).not.toContainText('Stored')
    expect(fake.writes()).toEqual([])
  })
  test('No internet: the stored version stays, and cairn says why', async () => {
    const fake = createFake(files, 'Please read the spec first.')
    const at = await before(fake, { keepLogin: true })
    fake.change((s) => void (s.cut = true))
    const { page } = await start(at, fake, {}, { keepLogin: true })
    await again(page)
    await expect(talk(page)).toContainText('Please read the spec first.')
    await expect(page.getByRole('alert')).toContainText('You read the version of')
  })
  test('A push since: the file that the user reads does not change by itself', async () => {
    const fake = createFake(files)
    const at = await before(fake)
    fake.push('second', { ...files, [name(1)]: { old: code(1, false), new: code(1, true).replace('now(1)', 'later(1)') } })
    fake.change((s) => void (s.hold = 'merge_requests/12'))
    const { page } = await start(at, fake)
    await again(page)
    await page.locator('.files-tab').click()
    fake.change((s) => void (s.hold = undefined))
    await expect(page.getByText('There is a newer version')).toBeVisible()
    await expect(page.locator('[data-line]', { hasText: 'now(1)' }).first()).toBeVisible()
    await expect(page.locator('[data-line]', { hasText: 'later(1)' })).toHaveCount(0)
    await page.getByRole('button', { name: 'Show the newer version' }).click()
    await expect(page.locator('[data-line]', { hasText: 'later(1)' }).first()).toBeVisible()
  })
  test('A push since, and the user did nothing yet: the newest files are there under the same text', async () => {
    const fake = createFake(files, 'Please read the spec first.')
    const at = await before(fake)
    fake.push('second', { ...files, 'src/new.ts': { new: 'x\n' } })
    const { page } = await start(at, fake)
    await again(page)
    await expect(page.locator('.files-tab')).toContainText('13')
    await expect(page.getByText('There is a newer version')).toHaveCount(0)
  })
  test('The access is gone: the stored text goes too', async () => {
    const fake = createFake(files, 'Please read the spec first.')
    const at = await before(fake)
    fake.change((s) => (s.faults = [{ match: 'merge_requests/12', times: 99, act: 404 }]))
    const { page } = await start(at, fake)
    await again(page)
    await expect(page.getByRole('main', { name: 'Cannot open the merge request' })).toContainText('You cannot open !12')
    await expect(talk(page)).toHaveCount(0)
  })
})

test('A push while cairn opens it: one version, with its own files', async () => {
  const fake = createFake(files)
  const { page } = await start(newFolder(), fake)
  fake.change((s) => void (s.hold = '/diffs'))
  await page.getByLabel('Link to a merge request').fill(link)
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  await expect.poll(() => fake.log().some((l) => l.path.endsWith('/merge_requests/12'))).toBe(true)
  fake.push('second', { 'src/other.ts': { old: 'a\n', new: 'b\n' } })
  fake.change((s) => void (s.hold = undefined))
  await expect(page.locator('.files-tab')).toContainText('1')
  await page.locator('.files-tab').click()
  await expect(page.locator('.sheet-head .path')).toHaveText('src/other.ts')
  await expect(page.locator('[data-line]').first()).toBeVisible()
  expect(fake.log().filter((l) => l.path.includes('/raw?')).every((l) => l.path.includes(sha('second')) || l.path.includes(sha('base')))).toBe(true)
})

test('Fast through the files: the last one is on the screen, all are viewed, and GitLab never gets more than 6 questions at once', async () => {
  const fake = createFake(files)
  fake.change((s) => void (s.wait = 60))
  const { page, oauth } = await start(newFolder(), fake)
  await open(page)
  await page.locator('.files-tab').click()
  await expect(page.locator('.sheet-head .path')).toHaveText(name(1))
  for (let i = 0; i < 9; i++) await page.keyboard.press('v')
  await expect(page.locator('.sheet-head .path')).toHaveText(name(10))
  await expect(page.locator('[data-line]', { hasText: 'now(10)' }).first()).toBeVisible()
  await expect(page.locator('.rail .progress')).toHaveText('9 of 12 viewed')
  // The old and the new text of the next file are on their way already, so a slow GitLab does not matter.
  await expect.poll(() => fake.log().filter((l) => l.path.includes('file-11.ts/raw')).length).toBe(2)
  fake.change((s) => void (s.hold = '/raw'))
  await page.keyboard.press('v')
  await expect(page.locator('[data-line]', { hasText: 'now(11)' }).first()).toBeVisible()
  fake.change((s) => void (s.hold = undefined))
  expect(oauth.most).toBeLessThanOrEqual(6)
  expect(fake.writes()).toEqual([])
})

for (const [kind, path, shown] of [['text', 'docs/guide.md', '.doc .row'], ['code', name(1), '[data-line]']] as const)
  test(`The file comes in while the mouse button is down on Viewed, next: the click counts once (${kind})`, async () => {
    const fake = createFake({ ...files, 'docs/guide.md': { new: '# Guide\n\nRead this first.\n' } })
    fake.change((s) => void (s.hold = 'repository/files'))
    const { page } = await start(newFolder(), fake)
    await open(page)
    await toFiles(page)
    await page.locator(`.file[data-path="${path}"]`).click()
    await expect(page.getByText('The file is loading.')).toBeVisible()
    await page.getByRole('button', { name: 'Viewed, next' }).hover()
    await page.mouse.down()
    fake.change((s) => void (s.hold = undefined))
    await expect(page.locator(shown).first()).toBeVisible()
    await page.mouse.up()
    await expect(page.locator('.file.viewed')).toHaveCount(1)
    await expect(page.locator(`.file.viewed[data-path="${path}"]`)).toBeVisible()
    // One click, so one file further.
    await expect(page.locator('.file[aria-current="page"]')).not.toHaveAttribute('data-path', path)
    await page.waitForTimeout(500)
    await expect(page.locator('.file.viewed')).toHaveCount(1)
  })

test.describe('The last list', () => {
  const list = () => {
    const fake = createFake(files)
    fake.change((s) => {
      s.graphql = true
      s.reviewers = [{ user: people.robin, state: 'unreviewed' }]
      s.others = [other(30, { title: 'Count parcels', reviewers: [{ user: people.robin, state: 'unreviewed' }], pipeline: 'failed' }), other(31, { title: 'Show the courier', author: people.robin, mergeable: true })]
    })
    return fake
  }
  const rows = (page: Page) => page.locator('.mr-row')
  const row = (page: Page, words: string) => rows(page).filter({ hasText: words })

  test('After a restart it is there with its statuses before GitLab answers, and says that it is stored', async () => {
    const fake = list()
    const at = newFolder()
    const first = await start(at, fake, {}, { keepLogin: true })
    await expect(row(first.page, 'Count parcels')).toContainText('Pipeline failed')
    await close(first.app)
    fake.change((s) => {
      s.hold = 'graphql'
      s.others![0].mr.head_pipeline.status = 'success'
    })
    const { page } = await start(at, fake, {}, { keepLogin: true })
    await expect(rows(page)).toHaveCount(3)
    await expect(row(page, 'Count parcels')).toContainText('Pipeline failed')
    await expect(bar(page)).toContainText(stored)
    await picture(page, 'instant-list')
    fake.change((s) => void (s.hold = undefined))
    await expect(row(page, 'Count parcels')).toContainText('Waiting for approval')
    await expect(bar(page)).not.toContainText('Stored')
    await test.step('Signing out takes it away', async () => {
      await signOut(page)
      await expect(page.getByText('You are signed out.')).toBeVisible()
      await page.getByRole('button', { name: 'Merge requests', exact: true }).click()
      await expect(page.getByRole('region', { name: 'Connect to GitLab' })).toBeVisible()
      await expect(rows(page)).toHaveCount(0)
      await page.reload()
      await expect(page.getByRole('button', { name: 'Sign in with GitLab' })).toBeVisible()
      await expect(rows(page)).toHaveCount(0)
    })
  })
  test('Nothing stored: the rows come first, and say what is not known yet', async () => {
    const fake = list()
    fake.change((s) => {
      s.graphql = false
      s.hold = '/reviewers'
    })
    const { page } = await start(newFolder(), fake)
    await expect(rows(page)).toHaveCount(3)
    const waits = page.getByRole('region', { name: 'Your reviews' })
    await expect(waits).toContainText('cairn checks whose turn it is')
    await expect(waits.locator('.mr-next').first()).toHaveText('Checking…')
    await expect(row(page, 'Count parcels').locator('.mr-status')).toHaveText('Checking…')
    await picture(page, 'instant-first-rows')
    fake.change((s) => void (s.hold = undefined))
    await expect(waits).toHaveCount(0)
    await expect(page.getByRole('region', { name: 'Waiting for your review' }).locator('.mr-next').first()).toHaveText('Start reading')
    await expect(row(page, 'Count parcels').locator('.mr-status')).toHaveText('Pipeline failed')
  })
  test('While the user points at the list, new answers change the words and not the rows', async () => {
    const fake = list()
    const { page } = await start(newFolder(), fake)
    await expect(row(page, 'Count parcels')).toContainText('Pipeline failed')
    const order = () => rows(page).evaluateAll((all) => all.map((r) => r.querySelector('.mr-meta')!.textContent!.split(' ')[0]))
    const was = await order()
    await row(page, 'Count parcels').hover()
    fake.change((s) => {
      s.others![0].mr.updated_at = '2025-01-01T10:00:00Z'
      s.others![0].mr.title = 'Count parcels again'
      s.others!.push(other(32, { title: 'New here', reviewers: [{ user: people.robin, state: 'unreviewed' }], updated: '2026-02-01T10:00:00Z' }))
    })
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await expect(row(page, 'Count parcels again')).toHaveCount(1)
    expect(await order()).toEqual(was)
    await page.mouse.move(5, 5)
    await expect(row(page, 'New here')).toHaveCount(1)
    // Two that can be merged, and then the reviews: the failed pipeline comes last.
    expect(await order()).toEqual(['api!12', 'web!31', 'web!32', 'web!30'])
  })
})

test.describe('A long conversation', () => {
  const words = (i: number) => `Question ${i} about shelf ${i * 7}. ${'Some more words about it. '.repeat(1 + (i % 9))}`
  /** 120 threads in 12 files, written on an older version. */
  const long = (description = 'Please read `src/file-02.ts` first.') => {
    const fake = createFake(files, description)
    fake.push('second', { ...files, [name(12)]: { old: code(12, false), new: code(12, true).replace('now(12)', 'later(12)') } })
    fake.change((s) => {
      s.discussions = Array.from({ length: 120 }, (_, i) => discussion(people.sam, words(i), fake.position(name(1 + Math.floor(i / 10)), { new_line: 3 + (i % 10), old_line: 3 + (i % 10) })))
      s.discussions.push(discussion(people.sam, 'The very last words of all.'))
    })
    return fake
  }
  const cards = (page: Page) => page.locator('main .thread')
  const drawn = (page: Page) => page.locator('main .thread:not([data-later])')
  const card = (page: Page, i: number) => cards(page).filter({ hasText: `Question ${i} about` })

  test('Every thread has its place, name and words, but only the ones near the screen are drawn and ask what happened', async () => {
    const fake = long()
    const { page } = await start(newFolder(), fake)
    await open(page)
    await expect(cards(page)).toHaveCount(121)
    await page.waitForTimeout(500)
    const count = await drawn(page).count()
    expect(count).toBeGreaterThan(5)
    expect(count).toBeLessThan(60)
    // A screen reader gets the name and the words of a card that is not drawn.
    await expect(card(page, 110)).toHaveAttribute('aria-label', 'Thread of Sam, line 3')
    await expect(card(page, 110)).toContainText('Sam: Question 110 about shelf 770.')
    // Texts of the older version, only for the files of the threads near the screen.
    const old = () => new Set(fake.log().filter((l) => l.path.includes('/raw?') && l.path.includes(sha('head'))).map((l) => l.path)).size
    expect(old()).toBeLessThan(10)
    await test.step('Scrolling draws the next ones before they are on the screen', async () => {
      await talk(page).hover()
      for (let i = 0; i < 12; i++) {
        await page.mouse.wheel(0, 700)
        await page.waitForTimeout(60)
        const seen = await cards(page).evaluateAll((all) => all.filter((c) => c.hasAttribute('data-later') && c.getBoundingClientRect().top < innerHeight && c.getBoundingClientRect().bottom > 200).length)
        expect(seen).toBe(0)
      }
    })
  })
  test('Cmd+F finds a comment that is not drawn yet, and goes to it', async () => {
    const { page } = await start(newFolder(), long())
    await open(page)
    await expect(card(page, 97)).toHaveAttribute('data-later')
    await page.keyboard.press('ControlOrMeta+f')
    await page.getByRole('textbox', { name: 'Find on this page' }).fill('about shelf 679')
    await expect(page.locator('.find [role="status"]')).toHaveText('1 of 1')
    await expect(card(page, 97)).not.toHaveAttribute('data-later')
    await expect(card(page, 97)).toBeInViewport()
    await page.getByRole('textbox', { name: 'Find on this page' }).fill('some more words')
    await expect(page.locator('.find [role="status"]')).toHaveText(/of 5\d\d$/)
  })
  test('A link to a comment goes to it, also far down', async () => {
    const fake = long()
    const note = fake.state.discussions.at(-1)!.notes[0].id
    const { page } = await start(newFolder(), fake)
    await page.getByLabel('Link to a merge request').fill(`${link}#note_${note}`)
    await page.getByRole('button', { name: 'Open', exact: true }).click()
    const last = cards(page).filter({ hasText: 'The very last words of all.' })
    await expect(last).toBeFocused()
    await expect(last).toBeInViewport()
  })
  test('Tab goes on through cards that were not drawn, and an answer there keeps the focus', async () => {
    const { page } = await start(newFolder(), long())
    await open(page)
    await card(page, 80).evaluate((e: HTMLElement) => e.focus())
    await expect(card(page, 80)).not.toHaveAttribute('data-later')
    await expect(card(page, 80)).toBeFocused()
    await card(page, 80).getByRole('button', { name: 'Answer', exact: true }).click()
    await page.keyboard.type('Half a sentence')
    await expect(card(page, 80).locator('.composer textarea')).toHaveValue('Half a sentence')
    await expect(card(page, 80).locator('.composer textarea')).toBeFocused()
  })
  test('Go to a file and back: the thread stands at the same height', async () => {
    const fake = long()
    fake.change((s) => (s.discussions[70].notes[0].body = 'See `src/file-05.ts` for this one.'))
    const { page } = await start(newFolder(), fake)
    await open(page)
    const own = cards(page).filter({ hasText: 'for this one' })
    await own.evaluate((e) => e.scrollIntoView({ block: 'center' }))
    const to = own.locator('a.path-link')
    await expect(to).toBeVisible()
    await talk(page).hover()
    await page.mouse.wheel(0, 40)
    await page.waitForTimeout(500)
    const y = async () => (await own.boundingBox())!.y
    const was = await y()
    await to.click()
    await expect(page.locator('.sheet-head .path')).toHaveText('src/file-05.ts')
    await expect(page.locator('[data-line]').first()).toBeVisible()
    await page.keyboard.press('b')
    await expect(own).toBeVisible()
    await page.waitForTimeout(700)
    expect(Math.abs((await y()) - was)).toBeLessThan(2)
  })
  test('A new comment above does not move the thread that the user reads', async () => {
    const fake = long()
    const { page } = await start(newFolder(), fake)
    await page.clock.install()
    await page.reload()
    await open(page)
    await card(page, 60).evaluate((e) => e.scrollIntoView({ block: 'center' }))
    await page.clock.runFor(500)
    await page.waitForTimeout(500)
    const y = async () => (await card(page, 60).boundingBox())!.y
    const was = await y()
    fake.change((s) => void s.discussions.unshift(discussion(people.sam, 'New and long. '.repeat(60), fake.position(name(1), { new_line: 4, old_line: 4 }, sha('second')))))
    await page.clock.runFor(30_000)
    await expect(cards(page)).toHaveCount(122)
    await page.clock.runFor(200)
    await page.waitForTimeout(300)
    expect(Math.abs((await y()) - was)).toBeLessThan(2)
  })
})

test('A very large diff: the lines on the screen have colors, also far down and inside a comment, and the line keeps the focus', async () => {
  const line = (i: number, now: boolean) => i % 500 === 250 ? '/* a long comment' : i % 500 > 250 && i % 500 < 300 ? `const not_code_${i} = 'text'` : i % 500 === 300 ? '*/' : `const ${now ? 'after' : 'before'}_${i} = 'parcel ${i}' // note`
  const text = (now: boolean) => Array.from({ length: 4000 }, (_, i) => line(i, now)).join('\n') + '\n'
  const { page } = await start(newFolder(), createFake({ 'src/large.ts': { old: text(false), new: text(true) } }))
  await open(page)
  await page.locator('.files-tab').click()
  await page.getByRole('button', { name: 'Compare both versions' }).click()
  const at = (n: number) => page.locator(`[data-additions] [data-content] > [data-line="${n}"]`)
  const colors = (n: number) => at(n).evaluate((e) => [...e.querySelectorAll<HTMLElement>('[data-code-color]')].map((s) => `${s.dataset.codeColor}: ${s.textContent!.trim()}`).filter((s) => !s.endsWith(': ')))
  await expect.poll(() => colors(3)).toEqual(expect.arrayContaining(['string: parcel 2', 'comment: // note']))
  await expect(at(3)).toHaveText("const after_2 = 'parcel 2' // note")
  await at(3).click()
  await page.keyboard.press('j')
  await expect(at(4)).toBeFocused()
  await page.keyboard.press('ControlOrMeta+f')
  await page.getByRole('textbox', { name: 'Find on this page' }).fill('not_code_3270')
  await expect(at(3271)).toBeInViewport()
  await expect.poll(() => colors(3271)).toEqual(["comment: const not_code_3270 = 'text'"])
  // Below the comment, in the next group of lines. How many lines the library draws below the screen differs, so go there.
  await page.getByRole('textbox', { name: 'Find on this page' }).fill('parcel 3304')
  await expect(at(3305)).toBeInViewport()
  await expect.poll(() => colors(3305)).toEqual(expect.arrayContaining(['string: parcel 3304']))
  await picture(page, 'instant-large-colors')
})
