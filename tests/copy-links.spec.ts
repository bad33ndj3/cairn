import { expect, type Locator, type Page } from '@playwright/test'
import { newFolder, picture, start, test, type Run } from './app'
import { createFake, discussion, link, people, type Fake, type Files } from './fake-gitlab'

// One action to copy a link or a path. A link comes from the numbers that cairn knows, and copying asks GitLab nothing.
const deep = 'services/parcels/delivery/planning/retries/with-a-growing-wait/and-support-for-dead-parcels/src/a-worker-that-sends-failed-parcels-again.ts'
const code = (word: string) => Array.from({ length: 30 }, (_, i) => `  ${i === 9 ? word : 'step'}(${i + 1})`).join('\n') + '\n'
const guide = (n: number) => `# Parcels\n\nA parcel is sent at most ${n} times.\n\nThen it is dead.\n`
const files: Files = {
  'src/worker.ts': { old: code('step'), new: code('retry') },
  'docs/guide.md': { old: guide(3), new: guide(8) },
  [deep]: { old: 'const a = 1\n', new: 'const a = 2\n' },
}

const goTo = async (page: Page, address = link) => {
  await page.getByLabel('Link to a merge request').fill(address)
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  await page.locator('header.top').waitFor()
}
const launch = async (fake: Fake, env: Record<string, string> = {}) => {
  const run = await start(newFolder(), fake, env)
  await goTo(run.page)
  await run.page.getByTestId('conversation').waitFor()
  return run
}
const clipboard = ({ app }: Run) => app.evaluate(({ clipboard }) => clipboard.readText())
const said = (page: Page) => page.locator('.review > .unseen[role="status"]')
const comment = (page: Page, words: string) => page.locator('main .comment', { hasText: words })
const copyComment = (at: Locator) => at.getByRole('button', { name: 'Copy link to this comment' })
const file = (page: Page, path: string) => page.locator(`.file[data-path="${path}"]`).click()
const add = async (page: Page, words: string) => {
  await page.keyboard.type(words)
  await page.keyboard.press('ControlOrMeta+Enter')
  await expect(page.locator('main .pending', { hasText: words })).toBeVisible()
}
/** A thread on a line with answers, and a general comment. The numbers of the comments go along. */
const talk = (fake: Fake, path = 'src/worker.ts', answers = ['Until it is dead.']) => {
  const thread = discussion(people.sam, 'Why again? See https://gitlab.com/other/place/-/merge_requests/9#note_1', fake.position(path, path.endsWith('.md') ? { new_line: 3 } : { new_line: 10 }))
  for (const words of answers) thread.notes.push({ ...discussion(people.robin, words).notes[0], resolvable: true })
  const general = discussion(people.sam, 'Nice work so far.')
  fake.change((s) => s.discussions.push(thread, general))
  return { thread, first: thread.notes[0].id as number, answers: thread.notes.slice(1).map((n) => n.id as number), general: general.notes[0].id as number }
}

test.describe('Copy links', () => {
  test('Copy the link of a merge request: from the header, with the mouse and the keyboard', async () => {
    const fake = createFake(files)
    const run = await launch(fake)
    const { page } = run
    const button = page.locator('header.top').getByRole('button', { name: 'Copy link to this merge request' })
    // The page still asks for what comes with it. Wait until that is over.
    let asked = -1
    await expect.poll(() => asked === (asked = fake.log().length), { intervals: [700] }).toBe(true)
    await button.click()
    await expect.poll(() => clipboard(run)).toBe(link)
    await expect(said(page)).toHaveText('The link to this merge request is copied.')
    await expect(button).toHaveClass(/copied/)
    await picture(page, 'copy-merge-request')
    // Copying asks GitLab nothing.
    expect(fake.log().length).toBe(asked)
    await expect(button).not.toHaveClass(/copied/)
    await run.app.evaluate(({ clipboard }) => clipboard.writeText('something else'))
    await button.focus()
    await page.keyboard.press('Enter')
    await expect.poll(() => clipboard(run)).toBe(link)
    expect(fake.writes()).toEqual([])
  })

  test('Copy the link of a comment: a first comment, an answer and a general comment, each with its own number', async () => {
    const fake = createFake(files)
    const ids = talk(fake)
    const run = await launch(fake)
    const { page } = run
    for (const [words, id] of [['Why again?', ids.first], ['Until it is dead.', ids.answers[0]], ['Nice work so far.', ids.general]] as const) {
      await comment(page, words).hover()
      await expect(copyComment(comment(page, words))).toHaveCSS('opacity', '1')
      await copyComment(comment(page, words)).click()
      await expect.poll(() => clipboard(run)).toBe(`${link}#note_${id}`)
      await expect(said(page)).toHaveText('The link to this comment is copied.')
      if (id === ids.answers[0]) await picture(page, 'copy-comment')
    }
    expect(fake.writes()).toEqual([])
  })

  test('Calm until needed: the button shows on hover and focus, moves nothing, and the keyboard reaches it', async () => {
    const fake = createFake(files)
    const ids = talk(fake)
    const run = await launch(fake)
    const { page } = run
    const answer = comment(page, 'Until it is dead.')
    const button = copyComment(answer)
    const boxes = () => page.locator('main .comment, main .comment > *').evaluateAll((all) => all.map((e) => JSON.stringify(e.getBoundingClientRect())))
    await page.mouse.move(0, 0)
    await expect(button).toHaveCSS('opacity', '0')
    const before = await boxes()
    await answer.hover()
    await expect(button).toHaveCSS('opacity', '1')
    expect(await boxes()).toEqual(before)
    // The button does not make the line with the name higher.
    expect(await answer.locator('header').evaluate((e) => e.getBoundingClientRect().height)).toBe(await answer.locator('.avatar').evaluate((e) => e.getBoundingClientRect().height))
    await page.mouse.move(0, 0)
    // From the first comment, Tab goes on to its link in the text and then to the button of the answer.
    await copyComment(comment(page, 'Why again?')).focus()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    await expect(button).toBeFocused()
    await expect(button).toHaveCSS('opacity', '1')
    expect(await boxes()).toEqual(before)
    await page.keyboard.press('Enter')
    await expect.poll(() => clipboard(run)).toBe(`${link}#note_${ids.answers[0]}`)
    await expect(button).toBeFocused()
  })

  test('Pending comment: no link and no button until it is sent', async () => {
    const fake = createFake(files)
    talk(fake)
    const run = await launch(fake)
    const { page } = run
    await page.getByRole('button', { name: 'Write a comment' }).click()
    await add(page, 'Not sent yet')
    await page.locator('main .thread').first().getByRole('button', { name: 'Answer', exact: true }).click()
    await add(page, 'An answer that waits')
    await expect(copyComment(page.locator('main .pending'))).toHaveCount(0)
    await expect(copyComment(page.locator('main'))).toHaveCount(3)
    await page.getByRole('button', { name: 'Write a comment' }).click()
    await page.keyboard.type('Sent at once')
    await page.keyboard.press('ControlOrMeta+Shift+Enter')
    await copyComment(comment(page, 'Sent at once')).click()
    const id = fake.state.discussions.at(-1)!.notes[0].id
    await expect.poll(() => clipboard(run)).toBe(`${link}#note_${id}`)
  })

  test('Beside code and text: the same button on a comment in a file', async () => {
    const fake = createFake(files)
    const inCode = talk(fake)
    const inText = talk(fake, 'docs/guide.md', ['Eight is enough.'])
    const run = await launch(fake)
    const { page } = run
    await page.locator('.files-tab').click()
    for (const [path, words, id] of [['src/worker.ts', 'Until it is dead.', inCode.answers[0]], ['docs/guide.md', 'Eight is enough.', inText.answers[0]]] as const) {
      await file(page, path)
      await copyComment(comment(page, words)).click()
      await expect.poll(() => clipboard(run)).toBe(`${link}#note_${id}`)
      await picture(page, `copy-comment-${path.endsWith('.md') ? 'text' : 'code'}`)
    }
    expect(fake.writes()).toEqual([])
  })

  test('Copy the path of a file: from the bar, the full path in the repository', async () => {
    const fake = createFake({ ...files, 'src/gone.ts': { old: 'const old = 1\n' }, 'src/new-name.ts': { from: 'src/old-name.ts', old: 'const n = 1\n', new: 'const n = 2\n' } })
    const run = await launch(fake)
    const { page } = run
    await page.locator('.files-tab').click()
    for (const path of ['docs/guide.md', 'src/gone.ts', 'src/new-name.ts', deep]) {
      await file(page, path)
      await expect(page.locator('.sheet-head .path')).toHaveText(path)
      await page.locator('.sheet-head').getByRole('button', { name: 'Copy file path' }).click()
      await expect.poll(() => clipboard(run)).toBe(path)
      await expect(said(page)).toHaveText(`${path} is copied.`)
    }
    await picture(page, 'copy-path')
    expect(fake.writes()).toEqual([])
  })

  for (const theme of ['oled', 'light', 'lavender'])
    test(`Narrow window in ${theme}: a long path, the header and a comment keep their buttons on the screen`, async () => {
      const fake = createFake(files)
      fake.change((s) => (s.mr.author = people.robin))
      talk(fake, deep, [])
      fake.change((s) => (s.discussions[0].notes[0].position = fake.position(deep, { new_line: 1 })))
      const run = await start(newFolder(), fake, { CAIRN_WIDTH: '640', CAIRN_HEIGHT: '800' })
      const { page } = run
      await page.evaluate((t) => (document.documentElement.dataset.theme = t), theme)
      await goTo(page)
      const fits = async (button: Locator) => {
        await expect(button).toBeInViewport({ ratio: 1 })
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
      }
      await fits(page.getByRole('button', { name: 'Copy link to this merge request' }))
      await comment(page, 'Why again?').hover()
      await expect(copyComment(comment(page, 'Why again?'))).toHaveCSS('opacity', '1')
      await fits(copyComment(comment(page, 'Why again?')))
      await picture(page, `copy-narrow-comment-${theme}`)
      await page.locator('.files-tab').click()
      if (await page.locator('.sheet-head .path').textContent() !== deep) {
        await page.locator('.show-files').click()
        await file(page, deep)
        // As a narrow window opens: the text has the room.
        await page.locator('.hide-files').click()
      }
      const button = page.locator('.sheet-head').getByRole('button', { name: 'Copy file path' })
      await fits(button)
      await button.click()
      await expect.poll(() => clipboard(run)).toBe(deep)
      await picture(page, `copy-narrow-path-${theme}`)
    })

  test('The check mark: after the copy and not before, back again, longer after a second click, and nothing moves', async () => {
    const fake = createFake(files)
    talk(fake)
    const run = await launch(fake)
    const { page, app } = run
    const words = comment(page, 'Nice work so far.')
    const button = copyComment(words)
    const [icon, mark] = [button.locator('.copy-shape'), button.locator('.copy-tick')]
    await page.evaluate(() => {
      const seen = ((window as any).__seen = { said: [] as string[], moved: [] as string[] })
      const status = document.querySelector('.review > .unseen[role="status"]')!
      new MutationObserver(() => status.textContent && seen.said.push(status.textContent)).observe(status, { childList: true, characterData: true, subtree: true })
      document.addEventListener('transitionrun', (e) => (e.target as Element).closest('.copy-button') && seen.moved.push(e.propertyName))
    })
    const seen = () => page.evaluate(() => (window as any).__seen as { said: string[]; moved: string[] })
    // The clipboard answers when the test says so.
    await app.evaluate(({ ipcMain, clipboard }) => {
      ipcMain.removeHandler('copy')
      ipcMain.handle('copy', (_, text) => new Promise((done) => ((globalThis as any).__answer = () => (clipboard.writeText(text), done({ ok: true, value: null })))))
    })
    const answer = () => expect.poll(() => app.evaluate(() => {
      const now = (globalThis as any).__answer
      ;(globalThis as any).__answer = undefined
      now?.()
      return !!now
    })).toBe(true)
    await page.clock.install()
    await page.clock.pauseAt(Date.now() + 60_000)
    await words.hover()
    const place = await button.boundingBox()
    await button.click()
    await page.clock.runFor(200)
    await expect(button).not.toHaveClass(/copied/)
    await answer()
    await expect(button).toHaveClass(/copied/)
    await expect(mark).toHaveCSS('opacity', '1')
    await expect(mark).toHaveCSS('stroke-dashoffset', '0px')
    await expect(icon).toHaveCSS('opacity', '0')
    expect(await button.boundingBox()).toEqual(place)
    expect((await seen()).moved).toContain('stroke-dashoffset')
    await picture(page, 'copy-check-mark')

    // A second click starts the time again.
    await page.clock.runFor(1000)
    await button.click()
    await answer()
    await expect.poll(async () => (await seen()).said.length).toBe(2)
    // It stays when the pointer goes away.
    await button.evaluate((e: HTMLElement) => e.blur())
    await page.mouse.move(0, 0)
    await page.clock.runFor(1000)
    await expect(button).toHaveClass(/copied/)
    await expect(button).toHaveCSS('opacity', '1')
    await page.clock.runFor(400)
    await expect(button).not.toHaveClass(/copied/)
    await expect(button).toHaveCSS('opacity', '0')
    await expect(icon).toHaveCSS('opacity', '1')
    await expect(mark).toHaveCSS('opacity', '0')
    expect((await seen()).said).toEqual(Array(2).fill('The link to this comment is copied.'))

    await test.step('Reduced motion: the same change, without movement', async () => {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      const before = (await seen()).moved.length
      await button.click()
      await answer()
      await expect(button).toHaveClass(/copied/)
      expect(await mark.evaluate((e) => [getComputedStyle(e).opacity, getComputedStyle(e).strokeDashoffset])).toEqual(['1', '0px'])
      await page.clock.runFor(1400)
      await expect(button).not.toHaveClass(/copied/)
      expect((await seen()).moved.length).toBe(before)
    })
  })

  test('Copying fails: cairn says so, and not that it is copied', async () => {
    const run = await launch(createFake(files))
    await run.app.evaluate(({ clipboard }) => void (clipboard.writeText = () => { throw new Error('no clipboard') }))
    const button = run.page.getByRole('button', { name: 'Copy link to this merge request' })
    await button.click()
    await expect(said(run.page)).toHaveText('cairn could not copy it.')
    await expect(button).not.toHaveClass(/copied/)
  })
})

test.describe('A copied link opens at that comment', () => {
  const answers = Array.from({ length: 30 }, (_, i) => `Answer ${i + 1} of many. ${'Some more words about it. '.repeat(12)}`)
  const roundTrip = async (run: Run, words: string) => {
    const { page } = run
    await copyComment(comment(page, words)).click()
    await expect.poll(() => clipboard(run)).toContain('#note_')
    const copied = await clipboard(run)
    await page.locator('.band').getByRole('button', { name: 'Merge requests' }).click()
    await goTo(page, copied)
    await expect(comment(page, words).locator('header')).toBeInViewport()
    // The comment itself, not only its thread.
    await expect(page.locator('main .thread', { hasText: words })).toBeFocused()
  }
  for (const [kind, path] of [['code', 'src/worker.ts'], ['text', 'docs/guide.md']] as const)
    test(`An answer far down in a thread beside ${kind}`, async () => {
      const fake = createFake(files)
      talk(fake, path, answers)
      const run = await launch(fake)
      await roundTrip(run, 'Answer 28 of many.')
      await picture(run.page, `copy-round-trip-${kind}`)
      expect(fake.writes()).toEqual([])
    })
  test('An answer in a resolved thread: the thread opens', async () => {
    const fake = createFake(files)
    const { thread } = talk(fake, 'src/worker.ts', answers)
    fake.change((s) => s.discussions.find((d) => d.id === thread.id)!.notes.forEach((n: any) => Object.assign(n, { resolved: true, resolved_by: people.sam })))
    const run = await launch(fake)
    await run.page.locator('main .one-line').click()
    await roundTrip(run, 'Answer 28 of many.')
  })
  test('More than 40 threads: a general answer that was drawn late', async () => {
    const fake = createFake(files)
    fake.change((s) => {
      s.discussions = Array.from({ length: 60 }, (_, i) => {
        const d = discussion(people.sam, `Question ${i} about shelf ${i * 7}. ${'Some more words about it. '.repeat(9)}`)
        d.individual_note = false
        for (const words of i === 55 ? answers : []) d.notes.push({ ...discussion(people.robin, words).notes[0] })
        return d
      })
    })
    const run = await launch(fake)
    const card = run.page.locator('main .thread', { hasText: 'Question 55 about' })
    await expect(card).toHaveAttribute('data-later')
    // Not drawn yet: its words are there, and its buttons come with the card.
    await expect(copyComment(card)).toHaveCount(0)
    await card.evaluate((e) => e.scrollIntoView())
    await expect(copyComment(card)).toHaveCount(31)
    await roundTrip(run, 'Answer 28 of many.')
    expect(fake.writes()).toEqual([])
  })
})
