import { expect, type Page } from '@playwright/test'
import { test, close, holdDiffLibrary, newFolder, outside, start, type Run, openFile } from './app'
import { createFake, discussion, link, people, sha, type Fake, type Files } from './fake-gitlab'
import { pixel } from './sample'

const path = 'src/send.ts'
/** 120 lines. Line 34 and 80 change, the old lines 38 and 39 go away, and the new lines 42 and 43 are added. */
const oldLines = Array.from({ length: 120 }, (_, i) => `  step(${i + 1})`)
oldLines[33] = '  const limit = tries(1, "courier")'
oldLines[35] = `        const long = "${'a parcel that waits for the courier '.repeat(12)}"`
const newLines = [...oldLines]
newLines[33] = '  const limit = tries(8, "courier")'
newLines[79] = '  step(80, "again")'
newLines.splice(37, 2)
newLines.splice(41, 0, '  wait(1)', '  wait(2)')
const before = oldLines.join('\n') + '\n'
const after = newLines.join('\n') + '\n'
const files: Files = { [path]: { old: before, new: after }, 'src/other.ts': { old: 'const a = 1\n', new: 'const a = 2\n' }, 'notes.unknown': { old: 'one\ntwo\n', new: 'one\nthree\n' } }

const launch = async (fake: Fake, at = newFolder(), width = 1440) => {
  const run = await start(at, fake)
  await size(run, width)
  return { ...run, at }
}
const size = async (run: Run, width: number, height = 900) => {
  await run.app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows()[0].setContentSize(w, h), [width, height])
  await run.page.waitForFunction((w) => innerWidth === w, width)
}

const open = async (page: Page, name = 'send.ts') => {
  await page.getByLabel('Link to a merge request').fill(link)
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  await openFile(page, name)
}
const inline = (page: Page) => page.getByRole('button', { name: 'Inline' }).click()
/** One line of code. Side by side, an unchanged line stands in both columns. */
const line = (page: Page, side: 'old' | 'new', n: number) =>
  page.locator(`[data-${side === 'old' ? 'deletions' : 'additions'}] [data-content] > [data-line="${n}"], [data-unified] [data-content] > [data-line="${n}"]${side === 'old' ? '[data-line-type="change-deletion"]' : ':not([data-line-type="change-deletion"])'}`)
const number = (page: Page, side: 'old' | 'new', n: number) =>
  page.locator(`[data-${side === 'old' ? 'deletions' : 'additions'}] [data-column-number="${n}"], [data-unified] [data-column-number="${n}"]${side === 'old' ? '[data-line-type="change-deletion"]' : ':not([data-line-type="change-deletion"])'}`)
const top = (page: Page, side: 'old' | 'new', n: number) => line(page, side, n).evaluate((e) => e.getBoundingClientRect().top)
const field = (page: Page) => page.getByRole('textbox', { name: /Comment on/ })
const send = (page: Page) => page.getByRole('button', { name: 'Send now', exact: true }).click()
const marked = (page: Page) => page.locator('[data-column-number][data-noted]').evaluateAll((all) => all.map((e) => `${e.closest('[data-deletions]') || (e as HTMLElement).dataset.lineType === 'change-deletion' ? 'old' : 'new'} ${(e as HTMLElement).dataset.columnNumber}`))
const range = (from: number, to: number, side = 'new') => Array.from({ length: to - from + 1 }, (_, i) => `${side} ${from + i}`)
/** The last position that went to GitLab, without the parts that never change. */
const sent = (fake: Fake) => {
  const p = fake.writes().at(-1)!.body.position
  const end = (e: any) => e && [e.old_line ?? null, e.new_line ?? null]
  return { old: p.old_line ?? null, new: p.new_line ?? null, range: p.line_range && [end(p.line_range.start), end(p.line_range.end)], type: p.position_type }
}
const drag = async (page: Page, side: 'old' | 'new', from: number, to: number, toSide = side) => {
  // The rows are drawn again when the colors arrive.
  await expect(line(page, side, from).locator('span').first()).toBeVisible()
  const a = (await number(page, side, from).boundingBox())!
  const b = (await number(page, toSide, to).boundingBox())!
  await page.mouse.move(a.x + a.width / 2, a.y + 8)
  await page.mouse.down()
  await page.mouse.move(a.x + a.width / 2, (a.y + b.y) / 2, { steps: 4 })
  await page.mouse.move(b.x + b.width / 2, b.y + 8, { steps: 4 })
}


test.describe('read code', () => {
  test('Changed line: the changed words stand out, with signs and colors', async () => {
    const run = await launch(createFake(files))
    const { page } = run
    await open(page)
    await expect(line(page, 'old', 34).locator('[data-diff-span]')).toHaveText('1')
    await expect(line(page, 'new', 34).locator('[data-diff-span]')).toHaveText('8')
    const look = (e: Element) => [getComputedStyle(e).backgroundColor, getComputedStyle(e, '::before').content]
    const [word, whole] = [await line(page, 'new', 34).locator('[data-diff-span]').evaluate(look), await line(page, 'new', 34).evaluate(look)]
    expect(word[0]).not.toBe(whole[0])
    for (const side of ['old', 'new'] as const) {
      const marked = line(page, side, 34).locator('[data-diff-span]')
      await expect(marked).toHaveCSS('color', await page.locator('body').evaluate((e) => getComputedStyle(e).color))
    }
    expect(whole[1]).toContain('+')
    expect((await line(page, 'old', 38).evaluate(look))[1]).toContain('-')
    // The colors come from the worker.
    await expect.poll(() => line(page, 'new', 34).evaluate((e) => new Set([...e.querySelectorAll('span')].map((s) => getComputedStyle(s).color)).size)).toBeGreaterThan(3)
    expect(await outside(run.app)).toEqual([])
  })

  test('Unknown language: plain text with the changes', async () => {
    const { page } = await launch(createFake(files))
    await open(page, 'notes.unknown')
    await expect(line(page, 'new', 2)).toHaveText(/three/)
    await expect(line(page, 'old', 2)).toHaveText(/two/)
  })

  test('Long line: goes on at the indentation, without scrolling sideways', async () => {
    const { page } = await launch(createFake(files))
    await open(page)
    for (const name of ['Side by side', 'Inline']) {
      await page.getByRole('button', { name }).click()
      // Wait until the chosen layout has its final spans before measuring the wrap.
      await expect(page.getByRole('list', { name: name === 'Inline' ? 'Changes' : 'New version' })).toBeVisible()
      await expect(line(page, 'new', 36).locator('span').first()).toBeVisible()
      const starts = await line(page, 'new', 36).evaluate((e) => {
        const range = document.createRange()
        range.selectNodeContents(e)
        const left = e.textContent!.search(/\S/)
        const boxes = [...range.getClientRects()].filter((r) => r.width > 4)
        const walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT)
        let seen = 0
        for (let n = walk.nextNode(); n; n = walk.nextNode()) {
          if (seen + n.textContent!.length > left) {
            range.setStart(n, left - seen)
            range.setEnd(n, left - seen + 1)
            break
          }
          seen += n.textContent!.length
        }
        const first = range.getBoundingClientRect()
        return { first: first.left, next: boxes.filter((b) => b.top > first.bottom).map((b) => b.left), over: e.scrollWidth - e.clientWidth }
      })
      expect(starts.next.length).toBeGreaterThan(1)
      expect(Math.min(...starts.next)).toBeCloseTo(starts.first, 0)
      expect(starts.over).toBeLessThanOrEqual(0)
    }
  })

  test('Switch layout: the choice stays for other files and after a restart', async () => {
    const fake = createFake(files)
    const { page, app, at } = await launch(fake)
    await open(page)
    await expect(page.getByRole('button', { name: 'Side by side' })).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByRole('list', { name: 'Old version' })).toBeVisible()
    await inline(page)
    await expect(page.getByRole('list', { name: 'Changes' })).toBeVisible()
    await openFile(page, 'other.ts')
    await expect(page.getByRole('region', { name: 'Changes in src/other.ts' }).getByRole('list', { name: 'Changes' })).toBeVisible()
    await page.waitForTimeout(300)
    await close(app)
    const again = await launch(fake, at)
    await open(again.page)
    await expect(again.page.getByRole('list', { name: 'Changes' })).toBeVisible()
  })

  test('Narrow window: opens inline, and a choice there leaves the wide window alone', async () => {
    const run = await launch(createFake(files), undefined, 1000)
    const { page } = run
    const pressed = (name: string) => expect(page.getByRole('button', { name })).toHaveAttribute('aria-pressed', 'true')
    await open(page)
    await pressed('Inline')
    await size(run, 1440)
    await pressed('Side by side')
    await inline(page)
    await size(run, 1200)
    await pressed('Inline')
    await page.getByRole('button', { name: 'Side by side' }).click()
    await expect(page.getByRole('list', { name: 'Old version' })).toBeVisible()
    await size(run, 1201)
    await pressed('Inline')
    await size(run, 1200)
    await openFile(page, 'other.ts')
    await pressed('Inline')
  })

  for (const layout of ['Side by side', 'Inline'])
    test(`Show lines above, ${layout}: the lines on screen do not move`, async () => {
      const { page } = await launch(createFake(files))
      await open(page)
      await page.getByRole('button', { name: layout }).click()
      await expect(line(page, 'new', 30)).toHaveCount(0)
      const at = await top(page, 'new', 34)
      await page.getByRole('button', { name: 'Show 10 lines above' }).first().click()
      await expect(line(page, 'new', 30)).toBeAttached()
      expect(Math.abs((await top(page, 'new', 34)) - at)).toBeLessThan(1)
      await page.waitForTimeout(300)
      expect(Math.abs((await top(page, 'new', 34)) - at)).toBeLessThan(1)
      await page.mouse.move(600, 500)
      await page.mouse.wheel(0, -1000)
      await expect(line(page, 'new', 21)).toHaveText(/step\(21\)/)
      await expect(line(page, 'new', 20)).toHaveCount(0)
      // In the middle of the file, both ways.
      await line(page, 'new', 31).click()
      await page.keyboard.press('n')
      await page.keyboard.press('n')
      await page.keyboard.press('n')
      await page.keyboard.press('n')
      await expect(line(page, 'new', 80)).toBeInViewport()
      const low = await top(page, 'new', 80)
      await page.locator('.code-notes').getByRole('button', { name: 'Show 10 lines above' }).click()
      await expect(line(page, 'new', 67)).toBeVisible()
      await expect(line(page, 'new', 66)).toHaveCount(0)
      await page.waitForTimeout(200)
      expect(Math.abs((await top(page, 'new', 80)) - low)).toBeLessThan(1)
      const between = page.locator('.code-notes').getByRole('button', { name: 'Show 10 lines below' })
      await between.scrollIntoViewIfNeeded()
      await page.waitForTimeout(600)
      const high = await top(page, 'new', 46)
      await between.click()
      await expect(line(page, 'new', 56)).toBeAttached()
      await page.waitForTimeout(200)
      expect(Math.abs((await top(page, 'new', 46)) - high)).toBeLessThan(1)
      // Up to the whole file.
      for (const left of [2, 1, 0]) {
        const all = page.getByRole('button', { name: /^Show (all )?\d+ unchanged lines$/ })
        await all.first().scrollIntoViewIfNeeded()
        await all.first().click()
        await expect(all).toHaveCount(left)
      }
      await expect(page.getByRole('button', { name: /^Show .*lines/ })).toHaveCount(0)
    })

  for (const layout of ['Side by side', 'Inline'])
    test(`Hidden lines, ${layout}: quiet buttons that line up with the code`, async () => {
      // Hidden: 1 to 26, 34 to 38, 46 to 12336, and 7 at the end. The end has many changes, so the page is longer than the window.
      const old = Array.from({ length: 12400 }, (_, i) => `step(${i + 1})`)
      const changed = old.map((text, i) => ([29, 41].includes(i) || (i >= 12339 && i < 12390) ? `${text} // again` : text))
      const { page } = await launch(createFake({ [path]: { old: old.join('\n') + '\n', new: changed.join('\n') + '\n' } }))
      await open(page)
      await page.getByRole('button', { name: layout }).click()
      const side = layout === 'Inline' ? 'new' : 'old'
      const box = async (at: ReturnType<typeof line>) => (await at.boundingBox())!
      /** Where the letters start, without the padding. */
      const textLeft = (at: ReturnType<typeof line>) => at.evaluate((e) => {
        const range = document.createRange()
        range.selectNodeContents(e)
        return range.getBoundingClientRect().left
      })
      const rows = page.locator('.gap')
      const names = (row: number) => rows.nth(row).getByRole('button').evaluateAll((all) => all.map((e) => e.getAttribute('aria-label') ?? (e as HTMLElement).title))
      const row = (words: string) => rows.filter({ hasText: words })
      await expect(rows).toHaveCount(4)
      // The rows between the code come later in the document than they stand on the page.
      const all = await Promise.all([0, 1, 2, 3].map(names))
      expect(all.sort((a, b) => a.join().localeCompare(b.join()))).toEqual([
        ['Show 10 lines above', 'Show all 26 unchanged lines'],
        ['Show 10 lines below', 'Show 10 lines above', 'Show all 12291 unchanged lines'],
        ['Show 5 unchanged lines'],
        ['Show 7 unchanged lines'],
      ].sort((a, b) => a.join().localeCompare(b.join())))

      const middle = row('12291 unchanged lines')
      await middle.scrollIntoViewIfNeeded()
      await expect(line(page, side, 45).locator('span').first()).toBeVisible()
      const [below, above, whole] = ['Show 10 lines below', 'Show 10 lines above', 'Show all 12291 unchanged lines'].map((name) => middle.getByRole('button', { name }))
      const [down, up, text, last, next, digits] = [await box(below), await box(above), await box(whole), await box(line(page, side, 45)), await box(line(page, side, 12337)), await box(number(page, side, 12337))]
      // Each arrow stands under the line numbers, beside the code that it makes longer.
      for (const step of [down, up]) {
        expect(Math.abs(step.x - digits.x)).toBeLessThan(1)
        expect(Math.abs(step.width - digits.width)).toBeLessThan(1)
      }
      expect(down.y - last.y - last.height).toBeLessThan(2)
      expect(next.y - up.y - up.height).toBeLessThan(2)
      expect(up.y).toBeGreaterThanOrEqual(down.y + down.height)
      for (const button of [down, up, text]) expect(Math.min(button.width, button.height)).toBeGreaterThanOrEqual(28)
      const code = await textLeft(line(page, side, 12337))
      for (const words of ['12291 unchanged lines', '26 unchanged lines', '5 unchanged lines']) {
        const here = row(words).first().locator('.gap-all span')
        await here.scrollIntoViewIfNeeded()
        expect(Math.abs((await textLeft(here)) - code)).toBeLessThan(1)
      }

      // At rest it is only a text. Under the pointer and with the keyboard it is a button.
      await middle.scrollIntoViewIfNeeded()
      const look = (at: typeof whole) => at.evaluate((e) => [getComputedStyle(e).backgroundColor, getComputedStyle(e).borderTopColor, getComputedStyle(e).textDecorationLine])
      await page.mouse.move(2, 2)
      for (const button of [below, whole]) {
        const rest = await look(button)
        expect(rest).toEqual(['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0)', 'none'])
        await button.hover()
        const now = await look(button)
        expect(now[0]).not.toBe(rest[0])
        expect(now[1]).not.toBe(rest[1])
      }

      // A screen reader gets every name once: not again as a description or as text.
      const session = await page.context().newCDPSession(page)
      const { nodes } = await session.send('Accessibility.getFullAXTree')
      const spoken = nodes.filter((n) => !n.ignored && [n.name?.value, n.description?.value].some((v) => /12291/.test(String(v ?? ''))))
      expect(spoken.map((n) => [n.role?.value, n.name?.value, n.description?.value ?? ''])).toEqual([['button', 'Show all 12291 unchanged lines', '']])
      expect(nodes.filter((n) => !n.ignored && /^Show 10 lines/.test(n.name?.value ?? '')).map((n) => n.description?.value ?? '')).toEqual(['', '', ''])

      // With the keyboard: from arrow to arrow to the text. The line beside the arrow stays where it is and gets the focus.
      await below.focus()
      await page.keyboard.press('Tab')
      await expect(above).toBeFocused()
      await page.keyboard.press('Tab')
      await expect(whole).toBeFocused()
      const edge = await top(page, 'new', 12337)
      await above.press('Enter')
      await expect(line(page, 'new', 12337)).toBeFocused()
      await expect(row('12281 unchanged lines')).toHaveCount(1)
      await page.waitForTimeout(300)
      expect(Math.abs((await top(page, 'new', 12337)) - edge)).toBeLessThan(1)
    })

  const thread = async (make: (fake: Fake) => ReturnType<typeof discussion>[], layout = 'Inline') => {
    const fake = createFake(files)
    const all = make(fake)
    fake.change((s) => s.discussions.push(...all))
    const run = await launch(fake)
    await open(run.page)
    await run.page.getByRole('button', { name: layout }).click()
    await expect(line(run.page, 'new', 34)).toBeVisible()
    return { ...run, fake }
  }
  const several = (fake: Fake) => fake.position(path, { old_line: 43, new_line: 41, line_range: { start: { old_line: 36, new_line: 36 }, end: { old_line: 43, new_line: 41 } } })

  test('Thread on several lines: below the last one, and the numbers are marked', async () => {
    const { page } = await thread((fake) => [discussion(people.sam, 'All of these', several(fake))])
    const notes = page.locator('.code-notes[data-at="new:41"]')
    await expect(notes.locator('.thread')).toContainText('Lines 36 to 41')
    expect((await notes.boundingBox())!.y).toBeGreaterThan(await top(page, 'new', 41))
    expect(await marked(page)).toEqual(range(36, 41))
  })

  test('Several threads on the same line: the oldest first', async () => {
    const { page, fake } = await thread((fake) => {
      const first = discussion(people.sam, 'First thought', several(fake))
      return [discussion(people.robin, 'Second thought', fake.position(path, { old_line: 43, new_line: 41 })), first]
    })
    const threads = page.locator('.code-notes[data-at="new:41"] .thread')
    await expect(threads).toHaveCount(2)
    await expect(threads.nth(0)).toContainText('First thought')
    await expect(threads.nth(1)).toContainText('Second thought')
  })

  test('Resolve one of two: the other stays open', async () => {
    const { page, fake } = await thread((fake) => ['First thought', 'Second thought'].map((words) => discussion(people.sam, words, fake.position(path, { new_line: 34 }))))
    const threads = page.locator('.code-notes[data-at="new:34"] .thread')
    await threads.nth(1).getByRole('button', { name: 'Resolve' }).click()
    await expect(threads.nth(1).locator('.one-line')).toBeVisible()
    await expect(threads.nth(0).getByRole('article')).toBeVisible()
    expect(fake.state.discussions.map((d) => d.notes[0].resolved)).toEqual([false, true])
  })

  test('Resolved thread: one line that opens', async () => {
    const { page } = await thread((fake) => [discussion(people.sam, 'This is done', fake.position(path, { old_line: 38 }), { resolved: true, resolved_by: people.sam })])
    const notes = page.locator('.code-notes[data-at="old:38"]')
    await expect(notes.locator('.one-line')).toBeVisible()
    await expect(notes.getByRole('article')).toHaveCount(0)
    expect(await marked(page)).toEqual([])
    await notes.locator('.one-line').click()
    await expect(notes.getByRole('article')).toContainText('This is done')
  })

  test('Line no longer exists: above the diff, with the old line', async () => {
    const { page } = await thread((fake) => {
      fake.change((s) => void (s.texts[sha('earlier')] = { [path]: after.replace('tries(8', 'tries(5') }))
      return [discussion(people.sam, 'About an old text', fake.position(path, { new_line: 34 }, sha('earlier')))]
    })
    const above = page.getByRole('region', { name: 'Comments without a line in this diff' })
    await expect(above).toContainText('Outdated thread')
    await expect(above).toContainText('About an old text')
    await expect(above.locator('pre').first()).toHaveText('  const limit = tries(5, "courier")')
  })

  for (const layout of ['Side by side', 'Inline'])
    test(`a thread far from a change brings its lines along, and the reader goes there, ${layout}`, async () => {
      const { page } = await thread((fake) => [
        discussion(people.sam, 'Far from a change', fake.position(path, { old_line: 60, new_line: 60 })),
        ...[34, 35, 42].map((n) => discussion(people.sam, 'One\n\nTwo\n\nThree\n\nFour', fake.position(path, { new_line: n }))),
      ], layout)
      await page.getByRole('button', { name: 'Conversation' }).click()
      await page.getByTestId('conversation').getByRole('button', { name: 'send.ts', exact: true }).click()
      await expect(page.locator('.code-notes .thread', { hasText: 'Far from a change' })).toBeFocused()
      await expect(line(page, 'new', 60)).toBeInViewport()
      await page.waitForTimeout(500)
      await expect(line(page, 'new', 60)).toBeInViewport()
      await expect(line(page, 'new', 57)).toBeAttached()
    })
})

test.describe('write on code', () => {
  test('Start a thread with the mouse', async () => {
    const fake = createFake(files)
    const { page } = await launch(fake)
    await open(page)
    await inline(page)
    await number(page, 'new', 34).click()
    await expect(field(page)).toBeFocused()
    await expect(page.locator('.code-notes[data-at="new:34"]')).toContainText('New thread on line 34')
    await page.keyboard.type('Why eight?')
    await send(page)
    await expect(page.locator('.code-notes[data-at="new:34"] .thread')).toContainText('Why eight?')
    expect(sent(fake)).toEqual({ old: null, new: 34, range: undefined, type: 'text' })
    expect(fake.writes().length).toBe(1)
  })

  test('Empty text: there is nothing to add or send', async () => {
    const fake = createFake(files)
    const { page } = await launch(fake)
    await open(page)
    await number(page, 'new', 34).click()
    const buttons = ['Add to review', 'Send now'].map((name) => page.getByRole('button', { name, exact: true }))
    for (const button of buttons) await expect(button).toBeDisabled()
    await page.keyboard.type('   ')
    for (const button of buttons) await expect(button).toBeDisabled()
    await page.keyboard.press('Meta+Enter')
    await page.keyboard.press('Meta+Shift+Enter')
    await page.waitForTimeout(300)
    expect(fake.writes()).toEqual([])
  })

  test('Removed line: the comment is on the old version', async () => {
    const fake = createFake(files)
    const { page } = await launch(fake)
    await open(page)
    await inline(page)
    await line(page, 'old', 38).click()
    await page.keyboard.press('c')
    await expect(page.getByText('New thread on old line 38')).toBeVisible()
    await page.keyboard.type('Why is this gone?')
    await page.keyboard.press('Meta+Shift+Enter')
    await expect(page.locator('.code-notes[data-at="old:38"] .thread')).toContainText('Why is this gone?')
    expect(sent(fake)).toMatchObject({ old: 38, new: null })
  })

  test('Start a thread with c on an unchanged line: GitLab gets both numbers', async () => {
    const fake = createFake(files)
    const { page } = await launch(fake)
    await open(page)
    await inline(page)
    await line(page, 'new', 45).click()
    await page.keyboard.press('c')
    await page.keyboard.type('And this one?')
    await send(page)
    await expect(page.locator('.code-notes[data-at="new:45"] .thread')).toContainText('And this one?')
    expect(sent(fake)).toMatchObject({ old: 45, new: 45 })
  })

  test('Drag over the numbers 36 to 44', async () => {
    const fake = createFake(files)
    const { page } = await launch(fake)
    await open(page)
    await inline(page)
    await drag(page, 'new', 36, 44)
    await expect(page.locator('[data-column-number][data-chosen]')).toHaveCount(9)
    await page.mouse.up()
    await expect(page.getByText('New thread on lines 36 to 44')).toBeVisible()
    expect(await marked(page)).toEqual(range(36, 44))
    await expect(field(page)).toBeFocused()
    await page.keyboard.type('All of this')
    await send(page)
    await expect(page.locator('.code-notes[data-at="new:44"] .thread')).toContainText('Lines 36 to 44')
    expect(sent(fake)).toEqual({ old: 44, new: 44, range: [[36, 36], [44, 44]], type: 'text' })
  })

  test('drag from a removed line to an added one: the comment is on the new version', async () => {
    const fake = createFake(files)
    const { page } = await launch(fake)
    await open(page)
    await inline(page)
    await drag(page, 'old', 38, 42, 'new')
    await page.mouse.up()
    await expect(page.getByText('New thread on lines 38 to 42')).toBeVisible()
    expect(await marked(page)).toEqual(range(38, 42))
    await drag(page, 'old', 38, 39)
    await page.mouse.up()
    await expect(page.getByText('New thread on old lines 38 to 39')).toBeVisible()
    await page.keyboard.type('Both gone')
    await send(page)
    await expect(page.locator('.code-notes[data-at="old:39"] .thread')).toContainText('Old lines 38 to 39')
    expect(sent(fake)).toMatchObject({ old: 39, new: null, range: [[38, null], [39, null]] })
  })

  test('Extend with Shift: the text stays, and the user goes on writing', async () => {
    const { page } = await launch(createFake(files))
    await open(page)
    await inline(page)
    await number(page, 'new', 36).click()
    await page.keyboard.type('Already typed')
    await number(page, 'new', 44).click({ modifiers: ['Shift'] })
    await expect(page.getByText('New thread on lines 36 to 44')).toBeVisible()
    await expect(field(page)).toHaveCount(1)
    await expect(field(page)).toHaveValue('Already typed')
    await expect(field(page)).toBeFocused()
    await page.keyboard.type(', and more')
    await expect(field(page)).toHaveValue('Already typed, and more')
    expect(await marked(page)).toEqual(range(36, 44))
    await number(page, 'new', 40).click({ modifiers: ['Shift'] })
    await expect(page.getByText('New thread on lines 36 to 40')).toBeVisible()
    // The field is wherever the layout puts it, with the same words.
    await page.getByRole('button', { name: 'Side by side' }).click()
    await expect(field(page)).toHaveValue('Already typed, and more')
    await field(page).focus()
    await page.keyboard.press('Escape')
    await expect(line(page, 'new', 40)).toBeFocused()
    await expect(page.locator('.composer .one-line')).toContainText('Already typed')
  })

  test('Keyboard: arrows, Shift and c', async () => {
    const fake = createFake(files)
    const { page } = await launch(fake)
    await open(page)
    await inline(page)
    await line(page, 'new', 40).click()
    await expect(line(page, 'new', 40)).toBeFocused()
    await expect(line(page, 'new', 40)).toHaveAccessibleName('Line 40: step(42)')
    await page.keyboard.press('ArrowDown')
    await expect(line(page, 'new', 41)).toBeFocused()
    await page.keyboard.press('k')
    for (const _ of [1, 2, 3]) await page.keyboard.press('Shift+ArrowDown')
    await expect(page.locator('[data-column-number][data-chosen]')).toHaveCount(4)
    await page.keyboard.press('c')
    await expect(page.getByText('New thread on lines 40 to 43')).toBeVisible()
    await page.keyboard.type('From the keyboard')
    await page.keyboard.press('Control+Shift+Enter')
    await expect(page.locator('.code-notes[data-at="new:43"] .thread')).toContainText('Lines 40 to 43')
    expect(sent(fake)).toEqual({ old: null, new: 43, range: [[42, 40], [null, 43]], type: 'text' })
    // An empty field goes away with Escape, and the line has the focus again.
    await line(page, 'new', 45).click()
    await page.keyboard.press('c')
    await page.keyboard.press('Escape')
    await expect(field(page)).toHaveCount(0)
    await expect(line(page, 'new', 45)).toBeFocused()
    await page.keyboard.press('n')
    await expect(line(page, 'old', 80)).toBeFocused()
  })

  test('Side by side: the choice stays in its own column', async () => {
    const fake = createFake(files)
    const { page } = await launch(fake)
    await open(page)
    await drag(page, 'old', 37, 40, 'old')
    const other = (await number(page, 'new', 38).boundingBox())!
    await page.mouse.move(other.x + 100, other.y + 8, { steps: 3 })
    await expect(page.locator('[data-additions] [data-chosen]')).toHaveCount(0)
    await page.mouse.up()
    await expect(page.locator('[data-at="old:40"]').getByText('New thread on old lines 37 to 40')).toBeVisible()
    expect(await marked(page)).toEqual(range(37, 40, 'old'))
    await page.keyboard.type('In the old version')
    await send(page)
    await expect(page.locator('.code-notes[data-at="old:40"] .thread')).toContainText('In the old version')
    expect(sent(fake)).toMatchObject({ old: 40, new: 38, range: [[37, 37], [40, 38]] })
    // The keys change column with left and right.
    await line(page, 'new', 37).click()
    await page.keyboard.press('ArrowLeft')
    await expect(line(page, 'old', 37)).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(line(page, 'old', 38)).toBeFocused()
    await page.keyboard.press('ArrowRight')
    await expect(line(page, 'old', 38)).toBeFocused()
  })

  test('New thread beside an old one: below it, with its own text', async () => {
    const fake = createFake(files)
    fake.change((s) => s.discussions.push(discussion(people.sam, 'An old thread', fake.position(path, { new_line: 34 }))))
    const { page } = await launch(fake)
    await open(page)
    const notes = page.locator('.code-notes[data-at="new:34"]')
    await notes.getByRole('button', { name: 'New thread' }).click()
    await expect(field(page)).toBeFocused()
    expect((await field(page).boundingBox())!.y).toBeGreaterThan((await notes.locator('.thread').boundingBox())!.y)
    await page.keyboard.type('Another thread')
    await send(page)
    await expect(notes.locator('.thread')).toHaveCount(2)
    await expect(notes.locator('.thread').nth(0)).toContainText('An old thread')
    await expect(notes.locator('.thread').nth(1)).toContainText('Another thread')
    expect(fake.state.discussions.map((d) => d.notes.length)).toEqual([1, 1])
  })

  test('Click on a line with a thread: a new field below the thread', async () => {
    const fake = createFake(files)
    fake.change((s) => s.discussions.push(discussion(people.sam, 'An old thread', fake.position(path, { new_line: 34 }))))
    const { page } = await launch(fake)
    await open(page)
    const notes = page.locator('.code-notes[data-at="new:34"]')
    await number(page, 'new', 34).click()
    await expect(field(page)).toBeFocused()
    expect((await field(page).boundingBox())!.y).toBeGreaterThan((await notes.locator('.thread').boundingBox())!.y)
  })

  test('answer in the diff, and resolve', async () => {
    const fake = createFake(files)
    fake.change((s) => s.discussions.push(discussion(people.sam, 'An old thread', fake.position(path, { new_line: 34 }))))
    const { page } = await launch(fake)
    await open(page)
    const notes = page.locator('.code-notes[data-at="new:34"]')
    await notes.locator('.thread').nth(0).getByRole('button', { name: 'Answer' }).click()
    await page.keyboard.type('An answer')
    await send(page)
    await expect(notes.locator('.thread').nth(0)).toContainText('An answer')
    await expect(notes.getByRole('textbox')).toHaveCount(0)
    expect(fake.state.discussions.map((d) => d.notes.length)).toEqual([2])
    await notes.locator('.thread').nth(0).getByRole('button', { name: 'Resolve' }).click()
    await expect(notes.locator('.thread').nth(0).locator('.one-line')).toBeVisible()
  })

  test('a comment on lines that came with "Show more" has the right numbers', async () => {
    const fake = createFake(files)
    const { page } = await launch(fake)
    await open(page)
    await inline(page)
    await page.getByRole('button', { name: 'Show 10 lines above' }).first().click()
    await page.mouse.move(600, 500)
    await page.mouse.wheel(0, -1000)
    await line(page, 'new', 22).click()
    await page.keyboard.press('c')
    await page.keyboard.type('Far away')
    await send(page)
    await expect(page.locator('.code-notes[data-at="new:22"] .thread')).toContainText('Far away')
    expect(sent(fake)).toMatchObject({ old: 22, new: 22 })
    expect(fake.writes().length).toBe(1)
  })

  test('text that is not sent is still there after another file and a restart', async () => {
    const fake = createFake(files)
    const { page, app, at } = await launch(fake)
    await open(page)
    await number(page, 'new', 43).click()
    await page.keyboard.type('Not ready yet')
    await openFile(page, 'other.ts')
    await expect(page.locator('.file', { hasText: 'send.ts' })).toContainText('Not sent')
    await openFile(page, 'send.ts')
    await expect(field(page)).toHaveValue('Not ready yet')
    await close(app)
    const again = await launch(fake, at)
    await open(again.page)
    await expect(again.page.locator('.code-notes[data-at="new:43"]').getByRole('textbox')).toHaveValue('Not ready yet')
    expect(fake.writes()).toEqual([])
  })

  test('"Not sent" comes with the first word and goes with the last one, when nothing else happens', async () => {
    const { page } = await launch(createFake(files))
    await page.clock.install()
    await open(page)
    await number(page, 'new', 43).click()
    await expect(field(page)).toBeFocused()
    // Time stands still, so no timer of cairn draws the list again.
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000))
    const row = page.locator('.file', { hasText: 'send.ts' })
    await expect(row).not.toContainText('Not sent')
    await page.keyboard.type('Why')
    await expect(row).toContainText('Not sent')
    await field(page).fill('')
    await expect(row).not.toContainText('Not sent')
  })
})

test.describe('files without a useful diff', () => {
  const big = Array.from({ length: 9000 }, (_, i) => `row ${i} of a very large table`).join('\n') + '\n'
  const all: Files = {
    'logo.png': { old: pixel, new: pixel.replace('QmCC', 'QmCCAAAA') },
    'label.bin': { old: 'base64:AAECAwQ=', new: 'base64:AAECAwQFBgc=' },
    'table.txt': { old: big.replace('row 8000 of', 'line 8000 of'), new: big.replace(/row (\d*5) /g, 'this is row $1 ') },
    'go.sum': { old: 'a\nb\nc\n', new: 'a\nb2\nc\nd\n' },
    'made/api.ts': { old: 'const a = 1\n', new: 'const a = 2\n', generated: true },
    'src/new-name.ts': { from: 'src/old-name.ts', old: 'const a = 1\n', new: 'const a = 1\n' },
    'run.sh': { old: 'echo hi\n', new: 'echo hi\n', modes: ['100644', '100755'] },
    'gone.ts': { old: 'const a = 1\n' },
    'fresh.ts': { new: 'const a = 1\nconst b = 2\n' },
  }
  const go = (page: Page, name: string) => openFile(page, name)

  test('Binary file: both sizes, and both versions of a picture', async () => {
    const { page } = await launch(createFake(all))
    await open(page, 'label.bin')
    await expect(page.locator('figure').nth(0)).toContainText('Old version 5 bytes')
    await expect(page.locator('figure').nth(1)).toContainText('New version 8 bytes')
    await go(page, 'logo.png')
    for (const name of ['Old version', 'New version']) await expect(page.getByAltText(name)).toBeVisible()
    expect(await page.getByAltText('New version').evaluate((e: HTMLImageElement) => e.naturalWidth)).toBe(10)
  })
  test('Too large: cairn compares both versions on this computer', async () => {
    const fake = createFake(all)
    const { page } = await launch(fake)
    await open(page, 'table.txt')
    await expect(page.getByText('GitLab does not show this diff, because it is too large.')).toHaveCount(1)
    await page.getByRole('button', { name: 'Compare both versions' }).click()
    await inline(page)
    await expect(line(page, 'new', 6)).toHaveText(/this is row 5 of/)
    await number(page, 'new', 6).click()
    await expect(page.getByText('GitLab cannot place a comment on the lines of this file.')).toBeVisible()
    await page.keyboard.type('Why this?')
    await send(page)
    await expect(page.locator('.code-notes[data-at="new:6"] .thread')).toContainText('Why this?')
    expect(sent(fake).type).toBe('file')
    expect(fake.writes().at(-1)!.body.body).toContain('<!-- cairn:lines 6 -->')
    await number(page, 'old', 6).click()
    await page.keyboard.type('Was this better?')
    await send(page)
    await expect(page.locator('.code-notes[data-at="old:6"] .thread')).toContainText('Was this better?')
  })
  test('Generated file: closed, with the number of changed lines', async () => {
    const { page } = await launch(createFake(all))
    await open(page, 'go.sum')
    await expect(page.getByText('2 lines added, 1 line removed.')).toBeVisible()
    await expect(page.getByTestId('diff')).toHaveCount(0)
    await page.getByRole('button', { name: 'Show the changes' }).click()
    await expect(line(page, 'new', 2)).toHaveText(/b2/)
    await go(page, 'api.ts')
    await expect(page.getByText('1 line added, 1 line removed.')).toBeVisible()
  })
  test('Only moved: the old and the new path', async () => {
    const { page } = await launch(createFake(all))
    await open(page, 'new-name.ts')
    await expect(page.locator('.facts')).toHaveText('Old pathsrc/old-name.tsNew pathsrc/new-name.ts')
  })
  test('only another mode: the old and the new mode', async () => {
    const { page } = await launch(createFake(all))
    await open(page, 'run.sh')
    await expect(page.getByText('from 100644 to 100755')).toBeVisible()
  })
  test('a new and a deleted file have one column', async () => {
    const fake = createFake(all)
    const { page } = await launch(fake)
    await open(page, 'fresh.ts')
    await expect(page.getByText('New file.')).toBeVisible()
    await expect(line(page, 'new', 2)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Side by side' })).toHaveCount(0)
    await go(page, 'gone.ts')
    await expect(page.getByText('Deleted file.')).toBeVisible()
    await number(page, 'old', 1).click()
    await page.keyboard.type('Good')
    await send(page)
    await expect(page.locator('.code-notes[data-at="old:1"] .thread')).toContainText('Good')
    expect(sent(fake)).toMatchObject({ old: 1, new: null })
  })
})

test('the same line at the same height: another layout, another width, another file and a restart', async () => {
  const fake = createFake(files)
  const run = await launch(fake)
  const { page } = run
  await open(page)
  await page.getByRole('button', { name: 'Show all 30 unchanged lines' }).nth(1).click()
  await expect(line(page, 'new', 60)).toBeAttached()
  // Stop in the middle of a wrapped line.
  const box = (await line(page, 'new', 36).boundingBox())!
  await page.mouse.click(box.x + 200, box.y + 50)
  await expect(line(page, 'new', 36)).toBeFocused()
  const word = () => line(page, 'new', 36).evaluate((e) => e.getBoundingClientRect())
  await page.mouse.move(box.x + 200, box.y + 50)
  const before = await word()
  await inline(page)
  await page.waitForTimeout(400)
  const after = await word()
  expect(after.top).toBeGreaterThan(before.top - 1)
  expect(after.top).toBeLessThan(before.top + 100)
  await page.mouse.move(box.x + 200, box.y + 100)
  await page.mouse.wheel(0, 500)
  await page.waitForTimeout(800)
  expect(await page.locator('.reader').evaluate((e) => e.scrollTop)).toBeGreaterThan(300)
  const seen = await page.evaluate(() => {
    const root = document.querySelector('diffs-container')!.shadowRoot!
    const top = document.querySelector('.reader')!.getBoundingClientRect()
    const el = [...root.querySelectorAll<HTMLElement>('[data-content] > [data-line]')].find((e) => e.getBoundingClientRect().top >= top.top + top.height / 4)!
    return { line: Number(el.dataset.line), top: el.getBoundingClientRect().top }
  })
  await openFile(page, 'other.ts')
  await expect(page.getByRole('region', { name: 'Changes in src/other.ts' })).toBeVisible()
  await openFile(page, 'send.ts')
  await expect(line(page, 'new', seen.line)).toBeVisible()
  await expect.poll(async () => Math.abs((await top(page, 'new', seen.line)) - seen.top)).toBeLessThan(2)
  await page.waitForTimeout(400)
  await close(run.app)
  // After a restart, the extra lines are gone, so the page can be shorter. The line is there.
  const again = await launch(fake, run.at)
  await again.page.getByRole('button', { name: /Send failed parcels again/ }).click()
  await expect(line(again.page, 'new', seen.line)).toBeInViewport()
})

test('after a restart: the same line at the same height, also with a thread above it', async () => {
  const fake = createFake(files)
  fake.change((s) => s.discussions.push(discussion(people.sam, 'Why eight?', fake.position(path, { new_line: 34 }))))
  const run = await launch(fake)
  await open(run.page)
  // A wrapped line and the thread can put line 43 behind the status bar.
  await expect(line(run.page, 'new', 43)).toBeAttached()
  await run.page.locator('.reader').hover()
  await run.page.mouse.wheel(0, 170)
  await expect.poll(() => run.page.locator('.reader').evaluate((e) => e.scrollTop)).toBeGreaterThan(100)
  await run.page.waitForTimeout(800)
  expect(await run.page.locator('.reader').evaluate((e) => e.scrollTop)).toBeGreaterThan(100)
  await expect(line(run.page, 'new', 43)).toBeInViewport()
  const height = await top(run.page, 'new', 43)
  await close(run.app)
  const again = await launch(fake, run.at)
  await again.page.getByRole('button', { name: /Send failed parcels again/ }).click()
  await expect(line(again.page, 'new', 43)).toBeVisible()
  await expect.poll(async () => Math.abs((await top(again.page, 'new', 43)) - height)).toBeLessThan(2)
})

test('a page of text does not wait for the diff library', async () => {
  const { app, page } = await launch(createFake({ 'readme.md': { new: '# Parcels\n\nHello.\n' }, ...files }))
  const library = await holdDiffLibrary(app)
  await open(page, 'readme.md')
  await expect(page.getByRole('heading', { name: 'Parcels' })).toBeVisible()
  await expect.poll(library.asked).toBe(true)
  await openFile(page, 'send.ts')
  await expect(page.locator('.sheet-head .path')).toHaveText(/send\.ts/)
  await expect(line(page, 'new', 34)).toHaveCount(0)
  await library.release()
  await expect(line(page, 'new', 34)).toBeVisible()
})
