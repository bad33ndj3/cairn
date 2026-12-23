import { expect, type Page } from '@playwright/test'
import { test, newFolder, outside, start } from './app'
import { createFake, discussion, link, people, sha, type Fake, type Files } from './fake-gitlab'
import { folder, pixel, sample } from './sample'
import { current as currentSpec, currentSpec as currentText, delta, deltaSpec } from './spec-sample'

/** 400 lines. Line 10 and 390 change. The lines between them are not shown, or not drawn. */
const path = 'src/send.ts'
const oldLines = Array.from({ length: 400 }, (_, i) => `  step(${i + 1})`)
oldLines[9] = '  const limit = tries(1, "Courier")'
oldLines[199] = '  // the hidden harbour'
const newLines = [...oldLines]
newLines[9] = '  const limit = tries(8, "courier")'
newLines[389] = '  step(390, "again for the courier")'
const code: Files = { [path]: { old: oldLines.join('\n') + '\n', new: newLines.join('\n') + '\n' }, 'src/other.ts': { old: 'const a = 1\n', new: 'const courier = 2\n' } }
/** A new file draws only the lines near the screen. */
const long: Files = { 'src/long.ts': { new: Array.from({ length: 3000 }, (_, i) => (i === 2500 ? '  // the far harbour' : `  step(${i + 1})`)).join('\n') + '\n' } }

const launch = async (fake: Fake) => {
  const run = await start(newFolder(), fake)
  await run.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1440, 900))
  await run.page.waitForFunction(() => innerWidth === 1440)
  return run
}
const open = async (page: Page, name?: string) => {
  await page.getByLabel('Link to a merge request').fill(link)
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  if (!name) return page.getByTestId('conversation').waitFor()
  await page.locator('.file', { hasText: name }).first().click()
  await page.getByTestId('page').waitFor()
}

const field = (page: Page) => page.getByRole('textbox', { name: 'Find on this page' })
const count = (page: Page) => page.locator('.find [role="status"]')
const find = async (page: Page, words: string) => {
  await page.keyboard.press('ControlOrMeta+f')
  await field(page).fill(words)
}
/** The current match: its words, all words of its line or block, and whether it is on the screen. */
const now = (page: Page) =>
  page.evaluate(() => {
    const lineOf = (r: StaticRange) => r.startContainer.parentElement!.closest('[data-line], p, li, h1, h2, h3, h4, pre, header > strong, button')!
    const all = [...((CSS.highlights.get('cairn-find-now') as unknown as Set<StaticRange>) ?? [])]
    if (!all.length) return
    // Side by side, an unchanged line stands there twice.
    const ranges = all.filter((r) => lineOf(r) === lineOf(all[0]))
    const range = document.createRange()
    range.setStart(ranges[0].startContainer, ranges[0].startOffset)
    range.setEnd(ranges[0].endContainer, ranges[0].endOffset)
    const box = range.getBoundingClientRect()
    const frame = document.querySelector('.reader, .page, .start')!.getBoundingClientRect()
    return {
      words: ranges.map((r) => (r.startContainer as Text).data.slice(r.startOffset, r.endOffset)).join(''),
      line: lineOf(ranges[0]).textContent!.trim(),
      visible: box.height > 0 && box.top >= frame.top && box.bottom <= frame.bottom,
    }
  })
const at = async (page: Page, words: string, line: string | RegExp) => {
  await expect.poll(async () => (await now(page))?.line).toMatch(line)
  await expect.poll(() => now(page)).toMatchObject({ words, visible: true })
  await expect(field(page)).toBeFocused()
}
const marks = (page: Page) => page.evaluate(() => [CSS.highlights.get('cairn-find')?.size ?? 0, CSS.highlights.get('cairn-find-now')?.size ?? 0, document.querySelectorAll('[data-found]').length])
const withThread = (body: string, line: number, more: object = {}) => {
  const fake = createFake(code)
  fake.change((s) => void s.discussions.push(discussion(people.sam, body, fake.position(path, { old_line: line === 10 ? undefined : line, new_line: line }), more)))
  return fake
}

test.describe('Search bar', () => {
  test('Open the bar: the focus is in the field, and the page is searched', async () => {
    const run = await launch(createFake(sample))
    const { page } = run
    await open(page, 'proposal.md')
    await page.keyboard.press('ControlOrMeta+f')
    await expect(field(page)).toBeFocused()
    await page.keyboard.type('parcel')
    await expect(count(page)).toHaveText(/^1 of \d+$/)
    expect(await outside(run.app)).toEqual([])
  })

  test('Open it again: the words are selected, also after the bar was closed', async () => {
    const { page } = await launch(createFake(sample))
    await open(page, 'proposal.md')
    await find(page, 'parcel')
    await page.locator('.find').getByRole('button', { name: 'Next match' }).focus()
    await page.keyboard.press('ControlOrMeta+f')
    await expect(field(page)).toBeFocused()
    expect(await page.evaluate(() => getSelection()!.toString())).toBe('parcel')
    await page.keyboard.press('Escape')
    await page.keyboard.press('ControlOrMeta+f')
    await expect(field(page)).toHaveValue('parcel')
    expect(await page.evaluate(() => getSelection()!.toString())).toBe('parcel')
  })

  test('Close the bar: no highlights, and the focus goes back', async () => {
    const { page } = await launch(createFake(sample))
    await open(page, 'proposal.md')
    await page.keyboard.press('j')
    const block = await page.evaluate(() => (document.activeElement as HTMLElement).dataset.row)
    expect(block).toBeTruthy()
    await find(page, 'parcel')
    await expect(count(page)).toHaveText(/^1 of \d+$/)
    expect((await marks(page))[0]).toBeGreaterThan(2)
    await page.keyboard.press('Escape')
    await expect(page.locator('.find')).toHaveCount(0)
    expect(await marks(page)).toEqual([0, 0, 0])
    expect(await page.evaluate(() => (document.activeElement as HTMLElement).dataset.row)).toBe(block)
  })

  test('Open the bar from a line of a diff, and from a comment field', async () => {
    const { page } = await launch(createFake(code))
    await open(page, 'send.ts')
    await page.keyboard.press('n')
    await page.keyboard.press('ControlOrMeta+f')
    await expect(field(page)).toBeFocused()
    await expect(page.getByRole('search')).toHaveCount(1)
    await page.keyboard.press('Escape')
    expect(await page.evaluate(() => !!document.activeElement?.shadowRoot?.activeElement)).toBe(true)
    await page.keyboard.press('c')
    const comment = page.getByRole('textbox', { name: /Comment on/ })
    await comment.fill('A courier?')
    await page.keyboard.press('ControlOrMeta+f')
    await expect(field(page)).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(comment).toBeFocused()
    await expect(comment).toHaveValue('A courier?')
  })

  test('Another page: the words stay, and the page does not scroll by itself', async () => {
    const { page } = await launch(createFake({ ...code, ...sample }))
    await open(page, 'send.ts')
    await find(page, 'courier')
    await expect(count(page)).toHaveText('1 of 3')
    await page.locator('.file', { hasText: 'other.ts' }).click()
    await expect(count(page)).toHaveText('1 match')
    await page.locator('.file', { hasText: 'proposal.md' }).first().click()
    await expect(count(page)).toHaveText('2 matches')
    expect(await page.getByTestId('page').evaluate((e) => e.scrollTop)).toBe(0)
    await page.keyboard.press('ControlOrMeta+g')
    await expect(count(page)).toHaveText('1 of 2')
  })
})

test.describe('What is searched', () => {
  test('Text of a document: another case, and a line that ends between the words', async () => {
    const { page } = await launch(createFake({ 'docs/a.md': { new: '# Title\n\nThe parcel waits for the last\ncourier of **the day**.\n' } }))
    await open(page, 'a.md')
    await find(page, 'LAST COURIER OF THE')
    await expect(count(page)).toHaveText('1 of 1')
    await expect.poll(async () => (await now(page))?.words).toBe('last\ncourier of the')
  })

  test('Code: old, new and unchanged lines, and an unchanged line counts once', async () => {
    const { page } = await launch(createFake(code))
    await open(page, 'send.ts')
    await find(page, 'tries(1')
    await expect(count(page)).toHaveText('1 of 1')
    await at(page, 'tries(1', /"Courier"/)
    await field(page).fill('tries(8')
    await at(page, 'tries(8', /"courier"/)
    // Line 9 stands on both sides.
    await field(page).fill('step(9)')
    await expect(count(page)).toHaveText('1 of 1')
    await expect.poll(() => page.evaluate(() => new Set([...(CSS.highlights.get('cairn-find-now') as unknown as Set<StaticRange>)].map((r) => r.startContainer.parentElement!.closest('[data-line]'))).size)).toBe(2)
  })

  test('Comments: a thread, its author, a pending comment and text that is not sent', async () => {
    const { page } = await launch(withThread('Why not a **bicycle**?', 10))
    await open(page, 'send.ts')
    await find(page, 'BICYCLE')
    await at(page, 'bicycle', /Why not a bicycle/)
    await field(page).fill('sam')
    await at(page, 'Sam', 'Sam')
    await page.keyboard.press('Escape')
    await page.locator('[data-additions] [data-content] > [data-line="12"]').click()
    await page.keyboard.press('c')
    await page.getByRole('textbox', { name: /Comment on/ }).fill('A purple umbrella')
    await find(page, 'umbrella')
    await expect(count(page)).toHaveText('1 of 1')
    await expect(page.locator('textarea[data-found="now"]')).toBeVisible()
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Add to review' }).click()
    await expect(page.locator('main .pending')).toBeVisible()
    await find(page, 'umbrella')
    await at(page, 'umbrella', 'A purple umbrella')
  })

  test('Comments: a thread far from the screen, whose line is not drawn', async () => {
    const fake = createFake(long)
    fake.change((s) => void s.discussions.push(discussion(people.sam, 'Is the lighthouse closed?', fake.position('src/long.ts', { new_line: 2800 }))))
    const { page } = await launch(fake)
    await open(page, 'long.ts')
    await expect(page.getByText('Is the lighthouse closed?')).toBeHidden()
    await find(page, 'lighthouse')
    await at(page, 'lighthouse', /Is the lighthouse closed/)
  })

  test('Conversation: the description and all threads', async () => {
    const fake = withThread('The courier is late.', 10)
    fake.change((s) => {
      s.mr.description = 'Parcels go to the courier again.'
      s.discussions.push(discussion(people.sam, 'Which courier?'))
    })
    const { page } = await launch(fake)
    await open(page)
    await find(page, 'courier')
    await expect(count(page)).toHaveText('1 of 3')
    await at(page, 'courier', /Parcels go/)
    await page.keyboard.press('Enter')
    await at(page, 'courier', /is late/)
    await page.keyboard.press('Enter')
    await at(page, 'courier', /Which courier/)
  })

  test('List of merge requests', async () => {
    const { page } = await launch(createFake(code))
    await open(page)
    await page.getByRole('button', { name: 'Merge requests', exact: true }).click()
    await expect(page.locator('.recent li')).toHaveCount(1)
    await find(page, 'failed parcels')
    await at(page, 'failed parcels', /Send failed parcels again/)
    await field(page).fill('parcels/API')
    await expect(count(page)).toHaveText('1 of 1')
    await field(page).fill('!12')
    await expect(count(page)).toHaveText('1 of 1')
  })
})

test.describe('Going through the matches', () => {
  test('Next and previous, with both keys and around the end', async () => {
    const { page } = await launch(createFake(code))
    await open(page, 'send.ts')
    await find(page, 'courier')
    await at(page, 'Courier', /tries\(1/)
    await expect(count(page)).toHaveText('1 of 3')
    expect(await marks(page)).toEqual([2, 1, 0])
    await page.keyboard.press('Enter')
    await at(page, 'courier', /tries\(8/)
    await page.keyboard.press('ControlOrMeta+g')
    await at(page, 'courier', /step\(390/)
    await expect(count(page)).toHaveText('3 of 3')
    await page.keyboard.press('Enter')
    await expect(count(page)).toHaveText('1 of 3')
    await at(page, 'Courier', /tries\(1/)
    await page.keyboard.press('Shift+Enter')
    await expect(count(page)).toHaveText('3 of 3')
    await page.keyboard.press('ControlOrMeta+Shift+g')
    await expect(count(page)).toHaveText('2 of 3')
    await at(page, 'courier', /tries\(8/)
  })

  test('First match: from the place the user reads, and more letters stay at the same match', async () => {
    const text = Array.from({ length: 80 }, (_, i) => `Paragraph ${i + 1} about a parcel.`).join('\n\n')
    const { page } = await launch(createFake({ 'docs/a.md': { new: text } }))
    await open(page, 'a.md')
    await page.getByText('Paragraph 40 about').evaluate((e) => {
      e.closest('.page')!.dispatchEvent(new WheelEvent('wheel'))
      e.scrollIntoView({ block: 'start' })
    })
    await page.keyboard.press('ControlOrMeta+f')
    await page.keyboard.type('par')
    await expect(count(page)).toHaveText(/^\d+ of 160$/)
    const first = (await now(page))!.line
    const number = Number(/\d+/.exec(first)![0])
    expect(number).toBeGreaterThan(35)
    expect(number).toBeLessThan(46)
    await page.keyboard.type('agraph')
    await expect(count(page)).toHaveText(`${number} of 80`)
    expect((await now(page))!.line).toBe(first)
  })

  test('Highlight: all matches, the current one looks different, and the bar does not cover it', async () => {
    const lines = [...oldLines]
    lines[0] = lines[399] = '  harbour(1)'
    const { page } = await launch(createFake({ [path]: { old: oldLines.join('\n') + '\n', new: lines.join('\n') + '\n' } }))
    await open(page, 'send.ts')
    await page.locator('[data-line="1"]').first().waitFor()
    const covered = () =>
      page.evaluate(() => {
        const [match] = CSS.highlights.get('cairn-find-now') as unknown as Set<StaticRange>
        const range = document.createRange()
        range.setStart(match.startContainer, match.startOffset)
        range.setEnd(match.endContainer, match.endOffset)
        const [a, b] = [range.getBoundingClientRect(), document.querySelector('.find')!.getBoundingClientRect()]
        return a.top < b.bottom && a.bottom > b.top && a.right > b.left && a.left < b.right
      })
    // The first and the last line: the page cannot scroll further there.
    await find(page, 'harbour(')
    for (const number of [1, 2, 1]) {
      await expect(count(page)).toHaveText(`${number} of 2`)
      await at(page, 'harbour(', /harbour/)
      await page.waitForTimeout(300)
      expect(await covered()).toBe(false)
      await page.keyboard.press('Enter')
    }
    await field(page).fill('step(5)')
    await at(page, 'step(5)', 'step(5)')
    await field(page).fill('step(')
    await expect.poll(async () => (await marks(page))[0]).toBeGreaterThan(5)
    const colors = await page.locator('diffs-container').evaluate((host) => {
      const line = host.shadowRoot!.querySelector('[data-line]')!
      return ['cairn-find', 'cairn-find-now'].map((name) => getComputedStyle(line, `::highlight(${name})`).backgroundColor)
    })
    expect(new Set(colors).size).toBe(2)
  })

  test('Screen reader: the number is a polite message', async () => {
    const { page } = await launch(createFake(code))
    await open(page, 'send.ts')
    await find(page, 'courier')
    await expect(page.getByRole('search', { name: 'Find on this page' }).getByRole('status')).toHaveText('1 of 3')
  })

  test('Refresh while searching: the same match, and the page does not move', async () => {
    const fake = createFake(sample)
    const { page } = await launch(fake)
    await open(page, 'proposal.md')
    await find(page, 'people can read')
    await field(page).fill('parcel')
    await expect(count(page)).toHaveText(/of 6/)
    await page.keyboard.press('Shift+Enter')
    await page.keyboard.press('Shift+Enter')
    const [before, number] = [await now(page), await count(page).textContent()]
    const scroll = () => page.getByTestId('page').evaluate((e) => e.scrollTop)
    await page.waitForTimeout(700)
    const top = await scroll()
    fake.change((s) => void s.discussions.push(discussion(people.sam, 'A parcel, again a parcel.', fake.position(`${folder}/proposal.md`, { new_line: 8 }))))
    await page.getByRole('button', { name: 'Refresh' }).click()
    await expect(count(page)).toHaveText(`${Number(/\d+/.exec(number!)![0]) + 2} of 8`)
    expect(await now(page)).toEqual(before)
    expect(await scroll()).toBe(top)
  })
})

test.describe('Text that is not visible', () => {
  test('Folded text: the old words of a block, a removed block, and the text of the current spec', async () => {
    const { page } = await launch(createFake({ 'docs/a.md': { old: '# T\n\nWe try 5 times.\n\nGone with the zeppelin.\n\nEnd.\n', new: '# T\n\nWe try 8 times.\n\nEnd.\n' }, [delta]: { new: deltaSpec } }, undefined, { [currentSpec]: currentText }))
    await open(page, 'a.md')
    await find(page, '5 times')
    await expect(count(page)).toHaveText('1 of 1')
    await expect.poll(async () => (await now(page))?.words).toBe('5 times')
    await expect(page.locator('.words del')).toHaveText('5')
    await field(page).fill('zeppelin')
    await at(page, 'zeppelin', 'Gone with the zeppelin.')
    await page.locator('.file', { hasText: 'spec.md' }).first().click()
    await page.getByText('SHALL').first().waitFor()
    await field(page).fill('help desk')
    await expect(count(page)).toHaveText('1 of 1')
    await at(page, 'help desk', /the shop calls the help desk/)
  })

  test('Folded text: a resolved thread, also in the conversation', async () => {
    const { page } = await launch(withThread('First words.\n\n- the second\n- the **submarine**', 10, { resolved: true, resolved_by: people.sam }))
    await open(page)
    await find(page, 'submarine')
    await at(page, 'submarine', 'the submarine')
    await page.keyboard.press('Escape')
    await page.locator('.file', { hasText: 'send.ts' }).click()
    await page.getByTestId('diff').getByText('Resolved · 1').waitFor()
    await find(page, 'submarine')
    await at(page, 'submarine', 'the submarine')
  })

  test('Line that is not drawn: unchanged lines that are not shown', async () => {
    const { page } = await launch(createFake(code))
    await open(page, 'send.ts')
    await expect(page.getByText('the hidden harbour')).toHaveCount(0)
    await find(page, 'harbour')
    await expect(count(page)).toHaveText('1 of 1')
    await at(page, 'harbour', /the hidden harbour/)
  })

  test('Line that is not drawn: far outside the screen', async () => {
    const { page } = await launch(createFake(long))
    await open(page, 'long.ts')
    await expect(page.getByText('the far harbour')).toHaveCount(0)
    await find(page, 'harbour')
    await at(page, 'harbour', /the far harbour/)
    // After closing, the keyboard goes on from there.
    await page.keyboard.press('Escape')
    await page.keyboard.press('j')
    expect(await page.evaluate(() => (document.activeElement?.shadowRoot?.activeElement as HTMLElement)?.dataset.line)).toMatch(/^2[45]\d\d$/)
  })

  test('Diagram or text field: a drawn diagram gets an outline', async () => {
    const { page } = await launch(createFake({ 'docs/a.md': { new: '# T\n\n```mermaid\nflowchart LR\n  shop --> warehouse\n```\n' } }))
    await open(page, 'a.md')
    await expect(page.locator('.diagram img')).toBeVisible({ timeout: 20_000 })
    await find(page, 'warehouse')
    await expect(count(page)).toHaveText('1 of 1')
    await expect(page.locator('.diagram[data-found="now"]')).toBeVisible()
  })

  test('Diagram or text field: a field gets an outline', async () => {
    const { page } = await launch(createFake(sample))
    await open(page, 'proposal.md')
    await page.keyboard.press('j')
    await page.keyboard.press('c')
    await page.getByRole('textbox', { name: /Comment on/ }).fill('A purple umbrella')
    await find(page, 'umbrella')
    await expect(count(page)).toHaveText('1 of 1')
    await expect(page.locator('textarea[data-found="now"]')).toBeInViewport()
  })

  test('Text field with folded words: it opens, and the focus stays in the bar', async () => {
    const { page } = await launch(createFake(sample))
    await open(page, 'proposal.md')
    await page.keyboard.press('j')
    await page.keyboard.press('c')
    await page.getByRole('textbox', { name: /Comment on/ }).fill('A purple umbrella')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('textbox', { name: /Comment on/ })).toHaveCount(0)
    await find(page, 'umbrella')
    await expect(page.locator('textarea[data-found="now"]')).toBeVisible()
    await page.waitForTimeout(100)
    await expect(field(page)).toBeFocused()
  })
})

test.describe('Honest about the result', () => {
  test('No matches', async () => {
    const { page } = await launch(createFake(code))
    await open(page, 'send.ts')
    await find(page, 'zebra')
    await expect(count(page)).toHaveText('No matches')
    await page.keyboard.press('Enter')
    await expect(count(page)).toHaveText('No matches')
  })

  test('File that is loading: never "No matches", and then the matches', async () => {
    const fake = createFake(code)
    const { page } = await launch(fake)
    await open(page)
    // The file waits until the test has seen the text. A fixed wait was over too soon on a busy computer.
    fake.change((s) => void (s.hold = '/raw'))
    await page.locator('.file', { hasText: 'send.ts' }).click()
    await find(page, 'courier')
    await expect(count(page)).toHaveText('The file is loading.')
    fake.change((s) => void (s.hold = undefined))
    await expect(count(page)).toHaveText('1 of 3', { timeout: 15_000 })
    await at(page, 'Courier', /tries\(1/)
  })

  test('File that cannot be searched: it failed, it is binary, or it is closed', async () => {
    const fake = createFake({ ...code, 'assets/box.png': { old: pixel, new: pixel + 'AAAA' }, 'src/made.ts': { old: 'const a = 1\n', new: 'const courier = 2\n', generated: true } })
    fake.change((s) => {
      s.faults = [{ match: 'src%2Fsend.ts', times: 100, act: 500 }]
      s.discussions.push(discussion(people.sam, 'The courier is late.', fake.position('src/made.ts', { new_line: 1 })))
    })
    const { page } = await launch(fake)
    await open(page)
    await page.locator('.file', { hasText: 'send.ts' }).click()
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible({ timeout: 20_000 })
    await find(page, 'courier')
    await expect(count(page)).toHaveText('This file did not load, so its text is not searched.')
    fake.change((s) => void (s.faults = []))
    await page.getByRole('button', { name: 'Try again' }).click()
    await expect(count(page)).toHaveText('1 of 3')
    await page.locator('.file', { hasText: 'box.png' }).click()
    await expect(count(page)).toHaveText('This is not a text file, so it is not searched.')
    await page.locator('.file', { hasText: 'made.ts' }).click()
    await expect(count(page)).toContainText('1 match')
    await expect(count(page)).toContainText('The lines are not searched.')
    await page.getByRole('button', { name: 'Show the changes' }).click()
    await expect(count(page)).toHaveText('2 matches')
  })
})

test('Large diff: typing in 50,000 lines stays under 100 ms', async () => {
  test.setTimeout(120_000)
  const lines = Array.from({ length: 50_000 }, (_, i) => `  step(${i}, 'parcel')`)
  const { page } = await launch(createFake({ 'src/huge.ts': { old: 'const a = 1\n', new: lines.join('\n') + '\n' } }))
  await open(page)
  await page.locator('.file', { hasText: 'huge.ts' }).click()
  await page.getByRole('button', { name: 'Compare both versions' }).click()
  await page.locator('[data-line="3"]').first().waitFor({ timeout: 60_000 })
  await page.keyboard.press('ControlOrMeta+f')
  const keys = ['p', 'pa', 'par', 'parc', 'parce', 'parcel', "parcel'", "parcel')", 'step(49999', 's', 'zebra']
  const measure = async () => {
    const times: number[] = []
    for (const words of keys) {
      times.push(await field(page).evaluate((input: HTMLInputElement, words) => {
        const from = performance.now()
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, words)
        input.dispatchEvent(new Event('input', { bubbles: true }))
        return new Promise<number>((done) => requestAnimationFrame(() => setTimeout(() => done(performance.now() - from))))
      }, words))
      await page.waitForTimeout(300)
    }
    return times
  }
  // A slow CI Mac can pause once. Measure again then, and keep each key's best time.
  let times = await measure()
  if (Math.max(...times) >= 100) {
    const again = await measure()
    times = times.map((t, i) => Math.min(t, again[i]))
  }
  console.log(`typing in 50,000 lines, ms per key: ${times.map((t) => t.toFixed(0)).join(' ')}`)
  expect(Math.max(...times)).toBeLessThan(100)
  await field(page).fill('step(49000,')
  await at(page, 'step(49000,', /step\(49000/)
})
