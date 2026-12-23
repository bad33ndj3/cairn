import { expect, type Page } from '@playwright/test'
import { test, close, newFolder, signIn, start } from './app'
import { createFake, discussion, link, people, sha, type Fake, type Files } from './fake-gitlab'

// cairn looks for news by itself. The clock of the window is not real, so no test waits for it.
const part = (n: number) => `Part ${n} tells how a parcel goes from the shelf to the courier, and who looks after it on the way.\n\n`.repeat(3)
const guide = `# Parcels\n\n${part(1)}A parcel is sent 8 times.\n\n${part(2)}Then it waits.\n\n${part(3)}${part(4)}${part(5)}${part(6)}Then it is dead.\n`
const code = (...own: string[]) => Array.from({ length: 120 }, (_, i) => own.findLast((l) => l.startsWith(`${i + 1} `))?.replace(/^\d+ /, '') ?? `  step(${i + 1})`).join('\n') + '\n'
// Long enough to scroll. A page that fits in the window cannot hold its place when something comes above it.
const changed = Array.from({ length: 40 }, (_, i) => `${80 + i}   send(${80 + i})`)
const files: Files = {
  'docs/guide.md': { old: guide.replace('8 times', 'once'), new: guide },
  'src/worker.ts': { old: code(), new: code('20   retry(20)', '60   retry(60)', ...changed) },
}
const second: Files = { ...files, 'src/worker.ts': { old: code(), new: code('20   retry(20)', '60   retry(60)', '61   lock(61)', ...changed) } }

const launch = async (fake: Fake, at = newFolder()) => {
  const run = await start(at, fake)
  await run.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1440, 900))
  await run.page.clock.install()
  await run.page.getByLabel('Link to a merge request').fill(link)
  await run.page.getByRole('button', { name: 'Open', exact: true }).click()
  await run.page.locator('.file').first().waitFor()
  // Everything that a screen reader says by itself.
  await run.page.evaluate(() => {
    const w = window as any
    w.heard = []
    const live = (n: Node | null) => (n instanceof Element ? n : n?.parentElement)?.closest('[role="status"], [role="alert"]')
    new MutationObserver((all) => {
      for (const m of all) {
        const own = live(m.target)
        const found = own ? [own] : [...m.addedNodes].flatMap((n) => (n instanceof Element ? [...(n.matches('[role="status"], [role="alert"]') ? [n] : []), ...n.querySelectorAll('[role="status"], [role="alert"]')] : []))
        for (const e of found) if (e.textContent) w.heard.push(e.textContent)
      }
    }).observe(document.body, { subtree: true, childList: true, characterData: true })
  })
  return { ...run, at }
}
const heard = (page: Page) => page.evaluate(() => (window as any).heard as string[])
const isLook = (l: { path: string }) => l.path.includes('order_by=updated_at')
const looks = (fake: Fake) => fake.log().filter(isLook).length
/** The time of the last check that GitLab answered. */
const read = (page: Page) => page.locator('.status-bar .sb-check').getAttribute('data-checked')
/** Lets the time pass until cairn looked once more, and waits for the answer. */
const nextLook = async (page: Page, fake: Fake, seconds = 30) => {
  const before = looks(fake)
  await page.clock.runFor(seconds * 1000)
  await expect.poll(() => looks(fake)).toBe(before + 1)
}
const seeing = (page: Page, state: 'visible' | 'hidden') => page.evaluate((state) => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state })
  document.dispatchEvent(new Event('visibilitychange'))
}, state)
const file = (page: Page, name: string) => page.locator('.file', { hasText: name }).click()
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true })
const number = (page: Page, n: number) => page.locator(`[data-additions] [data-column-number="${n}"], [data-unified] [data-column-number="${n}"]:not([data-line-type="change-deletion"])`)
const block = (page: Page, words: string) => page.locator('.row > .block', { hasText: words }).first()
const thread = (page: Page, words: string) => page.locator('main .thread', { hasText: words })
const y = async (at: ReturnType<Page['locator']>) => (await at.boundingBox())!.y
const scroll = async (page: Page, by: number) => {
  // The page can be replaced while a file opens: ask again until it stands.
  const reader = page.locator('.reader, .page').last()
  let box = await reader.boundingBox()
  await expect.poll(async () => (box = await reader.boundingBox())).not.toBeNull()
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2)
  await page.mouse.wheel(0, by)
  await page.clock.runFor(700)
  await page.waitForTimeout(300)
}
const says = (fake: Fake, words: string, path?: string, line?: number, head = sha('head')) => fake.change((s) => s.discussions.push(discussion(people.sam, words, path ? fake.position(path, { new_line: line }, head) : undefined)))

test.describe('cairn stays up to date by itself', () => {
  test('Something new: a comment, an answer, a resolved thread, an approval and the pipeline', async () => {
    const fake = createFake(files)
    says(fake, 'Why so often?', 'docs/guide.md', 1)
    const { page } = await launch(fake)
    says(fake, 'Hello there')
    await nextLook(page, fake)
    await expect(thread(page, 'Hello there')).toBeVisible()
    fake.change((s) => s.discussions[0].notes.push(discussion(people.robin, 'Because the courier fails.').notes[0]))
    await nextLook(page, fake)
    await expect(thread(page, 'Why so often?')).toContainText('Because the courier fails.')
    fake.change((s) => s.discussions[0].notes.forEach((n: any) => Object.assign(n, { resolvable: true, resolved: true, resolved_by: people.sam })))
    await nextLook(page, fake)
    // The user may be reading it, so it does not close.
    await expect(thread(page, 'Why so often?')).toContainText('Resolved by Sam')
    await expect(thread(page, 'Why so often?')).toContainText('Because the courier fails.')
    fake.change((s) => (s.approvals.by.push(people.robin), (s.mr.head_pipeline = { status: 'failed' })))
    fake.decide('approved this merge request')
    await nextLook(page, fake)
    await expect(page.locator('.turn')).toHaveText('You approved this')
    await button(page, /^Finish review/).click()
    await expect(page.locator('#finish')).toContainText('Pipeline failed')
    expect(fake.writes()).toEqual([])
  })

  test('Nothing new: the time is right, nothing is said, and Refresh does not change', async () => {
    const fake = createFake(files)
    const { page } = await launch(fake)
    await file(page, 'worker.ts')
    await expect(number(page, 20)).toBeVisible()
    await page.evaluate(() => {
      const w = window as any
      ;[w.heard, w.refresh] = [[], []]
      const b = [...document.querySelectorAll('button')].find((b) => b.textContent === 'Refresh')!
      new MutationObserver((all) => w.refresh.push(...all.map((m) => m.type))).observe(b, { attributes: true, childList: true, subtree: true, characterData: true })
    })
    const before = (await read(page))!
    const asked = fake.log().length
    for (let i = 0; i < 4; i++) await nextLook(page, fake)
    await expect.poll(() => read(page).then((now) => now! > before)).toBe(true)
    expect(fake.log().slice(asked)).toHaveLength(8)
    expect(await heard(page)).toEqual([])
    expect(await page.evaluate(() => (window as any).refresh)).toEqual([])
  })

  test('Hidden window: it does not look, and looks at once when it comes back', async () => {
    const fake = createFake(files)
    const { page } = await launch(fake)
    await seeing(page, 'hidden')
    says(fake, 'While you were away')
    await page.clock.runFor(600_000)
    await page.waitForTimeout(300)
    expect(looks(fake)).toBe(0)
    await seeing(page, 'visible')
    await page.clock.runFor(1)
    await expect(thread(page, 'While you were away')).toBeVisible()
    expect(looks(fake)).toBe(1)
  })

  test('While the user types: the words, the caret, the place and the dotted lines stay', async () => {
    const fake = createFake(files)
    says(fake, 'An earlier question', 'docs/guide.md', 9)
    const { page } = await launch(fake)
    await file(page, 'guide.md')
    await block(page, 'Then it waits.').click()
    await page.keyboard.press('c')
    await page.keyboard.type('Half a sentence')
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowLeft')
    await page.clock.runFor(1000)
    const field = page.locator('.composer textarea')
    const before = await y(field)
    // A long answer above makes that card longer, and a new card comes between.
    fake.change((s) => s.discussions[0].notes.push(discussion(people.sam, 'A long answer. '.repeat(120)).notes[0]))
    says(fake, 'A new question', 'docs/guide.md', 11)
    await nextLook(page, fake)
    await expect(thread(page, 'A new question')).toBeVisible()
    await page.clock.runFor(200)
    await expect(field).toBeFocused()
    await expect(field).toHaveValue('Half a sentence')
    expect(await field.evaluate((f: HTMLTextAreaElement) => f.selectionStart)).toBe(11)
    expect(Math.abs((await y(field)) - before)).toBeLessThan(2)
    // Every card has a dotted line, and each one starts and ends where its block and card are now.
    const wrong = await page.evaluate(() => {
      const lines = document.querySelector('.connectors path')!.getAttribute('d')!.split('M').filter(Boolean).length
      return [lines, document.querySelectorAll('.row > .notes > *').length]
    })
    expect(wrong[0]).toBe(wrong[1])
    await page.keyboard.type('!')
    await expect(field).toHaveValue('Half a sent!ence')
  })

  test('While the user reads: chosen text and its height stay, in a document, in code and in the conversation', async () => {
    const fake = createFake(files)
    for (let i = 0; i < 12; i++) says(fake, `Old comment ${i}. ${'It has some more words. '.repeat(12)}`)
    const { page } = await launch(fake)
    const choose = (at: ReturnType<Page['locator']>) => at.evaluate((e) => getSelection()!.selectAllChildren(e))
    const chosen = () => page.evaluate(() => getSelection()!.toString().trim())
    await scroll(page, 900)
    const old = thread(page, 'Old comment 7').locator('p').last()
    await choose(old)
    const words = await chosen()
    let before = await y(old)
    says(fake, 'In a file, so above', 'docs/guide.md', 1)
    await nextLook(page, fake)
    await expect(thread(page, 'In a file, so above')).toHaveCount(1)
    await page.waitForTimeout(200)
    expect(Math.abs((await y(old)) - before)).toBeLessThan(2)
    expect(await chosen()).toBe(words)
    // The message about a newer version comes above the whole page.
    fake.push('newer', files)
    await nextLook(page, fake)
    await expect(page.getByText('There is a newer version')).toBeVisible()
    await page.waitForTimeout(200)
    expect(Math.abs((await y(old)) - before)).toBeLessThan(2)
    await button(page, 'Show the newer version').click()

    await file(page, 'guide.md')
    await block(page, 'Then it waits.').waitFor()
    await scroll(page, 300)
    await choose(block(page, 'Then it waits.'))
    before = await y(block(page, 'Then it waits.'))
    says(fake, 'Also above', 'docs/guide.md', 9, sha('newer'))
    await nextLook(page, fake)
    await expect(thread(page, 'Also above')).toHaveCount(1)
    expect(Math.abs((await y(block(page, 'Then it waits.'))) - before)).toBeLessThan(2)
    expect(await chosen()).toBe('Then it waits.')

    await file(page, 'worker.ts')
    const line = page.locator('[data-additions] [data-line="61"]')
    await line.click()
    before = await y(number(page, 61))
    says(fake, 'In the code above', 'src/worker.ts', 60, sha('newer'))
    await nextLook(page, fake)
    await expect(thread(page, 'In the code above')).toHaveCount(1)
    await page.clock.runFor(300)
    await page.waitForTimeout(200)
    expect(Math.abs((await y(number(page, 61))) - before)).toBeLessThan(2)
  })

  test('While the user types in code', async () => {
    const fake = createFake(files)
    const { page } = await launch(fake)
    await file(page, 'worker.ts')
    await number(page, 61).click()
    await page.keyboard.type('Half a sentence')
    await page.clock.runFor(1000)
    const field = page.locator('.composer textarea')
    const before = await y(field)
    says(fake, 'On another line', 'src/worker.ts', 59)
    says(fake, 'On the same line', 'src/worker.ts', 61)
    await nextLook(page, fake)
    await expect(thread(page, 'On the same line')).toBeVisible()
    await page.clock.runFor(500)
    await page.waitForTimeout(200)
    await expect(field).toBeFocused()
    await page.keyboard.type(' more')
    await expect(field).toHaveValue('Half a sentence more')
    expect(Math.abs((await y(field)) - before)).toBeLessThan(2)
  })

  test('New commit: the open file stays, the user hears it once, and goes on with what is new', async () => {
    const fake = createFake(files)
    fake.decide('requested changes')
    const { page } = await launch(fake)
    await file(page, 'worker.ts')
    await expect(number(page, 61)).toBeVisible()
    await page.locator('[data-additions] [data-line="61"]').click()
    const before = await y(number(page, 61))
    fake.push('lock', second, { title: 'Lock the worker' })
    says(fake, 'On the old version', 'src/worker.ts', 60)
    await nextLook(page, fake)
    await expect(page.getByText('There is a newer version')).toBeVisible()
    await expect(thread(page, 'On the old version')).toBeVisible()
    await expect(page.getByText('lock(61)')).toHaveCount(0)
    await page.clock.runFor(300)
    expect(Math.abs((await y(number(page, 61))) - before)).toBeLessThan(2)
    for (let i = 0; i < 5; i++) await nextLook(page, fake)
    says(fake, 'Another comment')
    await nextLook(page, fake)
    expect((await heard(page)).filter((t) => t.includes('newer version'))).toHaveLength(1)
    await button(page, 'Show what is new since your review').click()
    // The header says it too, in its sentence of whose turn it is.
    await expect(page.getByRole('region', { name: 'Since your review' }).getByText('1 new commit since your review')).toBeVisible()
    await expect(button(page, 'Since your review')).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByText('lock(61)').first()).toBeVisible()
    await expect(page.locator('[data-line][data-line-type^="change"]')).not.toContainText(['retry(20)'])
  })

  test('While a comment is sent: it is there once', async () => {
    const fake = createFake(files)
    const { page } = await launch(fake)
    await button(page, 'Write a comment').click()
    await page.keyboard.type('Only once')
    says(fake, 'At the same time')
    await page.clock.runFor(29_900)
    await Promise.all([page.keyboard.press('Meta+Shift+Enter'), page.clock.runFor(200)])
    await expect(thread(page, 'Only once')).toHaveCount(1)
    await nextLook(page, fake, 31)
    await expect(thread(page, 'At the same time')).toBeVisible()
    await expect(thread(page, 'Only once')).toHaveCount(1)
    await expect(page.locator('.composer textarea')).toHaveCount(0)
    expect(fake.writes()).toHaveLength(1)
  })

  test('Only reading: a pending comment that GitLab does not have, waits for the user', async () => {
    const fake = createFake(files)
    const { page } = await launch(fake)
    fake.change((s) => (s.faults = [{ method: 'POST', match: 'draft_notes', times: 1, act: 'drop' }]))
    await button(page, 'Write a comment').click()
    await page.keyboard.type('Mine')
    await page.keyboard.press('Meta+Enter')
    await expect(page.locator('main .pending')).toContainText('Only on this computer')
    const writes = fake.writes().length
    says(fake, 'News')
    await nextLook(page, fake)
    await expect(thread(page, 'News')).toBeVisible()
    await expect(page.locator('main .pending')).toContainText('Only on this computer')
    expect(fake.writes()).toHaveLength(writes)
    await button(page, 'Refresh').click()
    await expect(page.locator('main .pending')).not.toContainText('Only on this computer')
    expect(fake.state.drafts.map((d) => d.note)).toEqual(['Mine'])
  })

  test('Offline: a few words, longer waits, and it goes on by itself', async () => {
    const fake = createFake(files)
    const { page } = await launch(fake)
    await page.evaluate(() => ((window as any).heard = []))
    fake.change((s) => (s.cut = true))
    await nextLook(page, fake)
    await expect(page.getByText('GitLab does not answer. cairn keeps trying.')).toBeVisible()
    await page.clock.runFor(31_000)
    await page.waitForTimeout(200)
    expect(looks(fake)).toBe(1)
    await nextLook(page, fake, 30)
    await nextLook(page, fake, 121)
    expect(await heard(page)).toEqual(['GitLab does not answer. cairn keeps trying.'])
    await expect(page.locator('.banner')).toHaveCount(0)
    fake.change((s) => (s.cut = false))
    says(fake, 'Back again')
    await nextLook(page, fake, 241)
    await expect(thread(page, 'Back again')).toBeVisible()
    await expect(page.getByText('GitLab does not answer')).toHaveCount(0)
    await nextLook(page, fake)
  })

  test('Too many requests: it waits as long as GitLab asks', async () => {
    const fake = createFake(files)
    const { page } = await launch(fake)
    fake.change((s) => (s.faults = [{ match: 'merge_requests/12', times: 2, act: 429, wait: 600 }]))
    await nextLook(page, fake)
    await expect(page.getByText('GitLab asks cairn to wait.')).toBeVisible()
    await seeing(page, 'hidden')
    await seeing(page, 'visible')
    await page.clock.runFor(590_000)
    await page.waitForTimeout(200)
    expect(looks(fake)).toBe(1)
    await nextLook(page, fake, 15)
    await expect(page.getByText('GitLab asks cairn to wait.')).toHaveCount(0)
  })

  test('Login expired: it asks once, and goes on after that', async () => {
    const fake = createFake(files)
    const run = await launch(fake)
    const { page } = run
    await page.evaluate(() => ((window as any).heard = []))
    // GitLab ended the login. A refresh no longer works.
    run.oauth.end()
    const banner = page.locator('.banner')
    await page.clock.runFor(30_000)
    await expect(banner).toContainText('has ended')
    for (const seconds of [61, 121]) await page.clock.runFor(seconds * 1000)
    await page.waitForTimeout(200)
    expect(await heard(page)).toHaveLength(1)
    says(fake, 'After signing in')
    const again = banner.getByRole('button', { name: 'Sign in with GitLab' })
    await expect(again).toBeVisible()
    await signIn(run, again)
    await expect(thread(page, 'After signing in')).toBeVisible()
    await expect(banner).toHaveCount(0)
    await nextLook(page, fake, 241)
  })
})
