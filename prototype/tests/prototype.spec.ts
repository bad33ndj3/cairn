import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ReadingPlace, Saved } from '../src/shared/place'
import { newFolder, outside, start, type Run } from './app'

const shots = process.env.CAIRN_SHOTS
const shot = (page: Page, name: string) => (shots ? page.screenshot({ path: join(shots, name) }) : undefined)
const code = 'src/quote-service.ts'
const saved = (folder: string): Saved => JSON.parse(readFileSync(join(folder, 'state.json'), 'utf8'))
const open = (page: Page, name: string) => page.locator('header').getByRole('button', { name }).click()
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))

let run: Run | undefined
test.afterEach(async () => {
  await run?.app.close().catch(() => {})
  run = undefined
})

/** Stops the process and starts a new one with the same folder. */
async function restart(folder: string, env: Record<string, string> = {}, kill = false) {
  await wait(200)
  const before = run!.app.process().pid
  if (kill) {
    const gone = new Promise((done) => run!.app.process().once('exit', done))
    run!.app.process().kill('SIGKILL')
    await gone
  } else await run!.app.close()
  run = await start(folder, env)
  expect(run.app.process().pid).not.toBe(before)
  return run.page
}

/**
 * The height of the words on screen now. Measured here, without the code of the app:
 * finds the text itself and takes the box of its first character.
 */
const heightOf = (page: Page, words: string, nth = 0) =>
  page.evaluate(
    ([words, nth]) => {
      const roots: Node[] = []
      const shadow = document.querySelector('diffs-container')?.shadowRoot
      if (shadow) roots.unshift(...shadow.querySelectorAll('code:not([data-deletions]) [data-line]'))
      else roots.unshift(...document.querySelectorAll('article p, article li'))
      let seen = 0
      for (const root of roots) {
        const at = root.textContent!.indexOf(words as string)
        if (at < 0 || seen++ !== nth) continue
        let left = at
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
        while (walker.nextNode()) {
          const node = walker.currentNode as Text
          if (left < node.length) {
            const range = document.createRange()
            range.setStart(node, left)
            range.setEnd(node, left + 1)
            return range.getBoundingClientRect().top
          }
          left -= node.length
        }
      }
      return NaN
    },
    [words, nth] as const,
  )

async function clickText(page: Page, words: string, nth = 0) {
  const box = await page.evaluate(
    ([words, nth]) => {
      const shadow = document.querySelector('diffs-container')?.shadowRoot
      const roots = [...(shadow?.querySelectorAll('code:not([data-deletions]) [data-line]') ?? document.querySelectorAll('article p'))]
      const root = roots.filter((r) => r.textContent!.includes(words as string))[nth as number]
      if (!root) return
      let left = root.textContent!.indexOf(words as string)
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
      while (walker.nextNode()) {
        const node = walker.currentNode as Text
        if (left < node.length) {
          const range = document.createRange()
          range.setStart(node, left)
          range.setEnd(node, left + 1)
          const { x, y, height } = range.getBoundingClientRect()
          return { x: x + 1, y: y + height / 2 }
        }
        left -= node.length
      }
    },
    [words, nth] as const,
  )
  expect(box, `"${words}" is on screen`).toBeTruthy()
  await page.mouse.click(box!.x, box!.y)
}

/** Scrolls like a user until these words are about this far from the top. */
async function scrollTo(page: Page, words: string, target: number, nth = 0) {
  await page.mouse.move(500, 500)
  for (let i = 0; i < 60; i++) {
    const top = await heightOf(page, words, nth)
    if (Math.abs(top - target) < 3) return
    await page.mouse.wheel(0, Number.isNaN(top) ? 400 : top - target)
    await wait(40)
  }
  throw new Error(`could not scroll to ${words}`)
}

const diagramReady = (page: Page) => expect(page.getByTestId('diagram')).toBeVisible({ timeout: 20_000 })
const settled = () => wait(600)

async function expectSame(page: Page, words: string, before: number, nth = 0) {
  await settled()
  const after = await heightOf(page, words, nth)
  console.log(`    "${words.slice(0, 30)}" before ${before.toFixed(2)} after ${after.toFixed(2)} difference ${Math.abs(after - before).toFixed(2)} px`)
  expect(Math.abs(after - before)).toBeLessThanOrEqual(2)
}

test('1.1 opens a sandboxed window, clicks and takes a screenshot', async () => {
  run = await start(newFolder())
  const { page, app } = run
  expect(page.url()).toBe('cairn://app/index.html')
  expect(await page.evaluate(() => [typeof (window as any).require, typeof (window as any).process, Object.keys(window.cairn)])).toEqual(['undefined', 'undefined', ['load', 'save', 'ready']])
  const prefs = await app.evaluate(({ BrowserWindow }) => (BrowserWindow.getAllWindows()[0].webContents as any).getLastWebPreferences())
  expect(prefs).toMatchObject({ sandbox: true, contextIsolation: true, nodeIntegration: false })
  const metrics = await app.evaluate(({ app }) => app.getAppMetrics())
  expect(metrics.filter((m) => m.type === 'Tab').every((m) => m.sandboxed)).toBe(true)
  await open(page, code)
  await expect(page.getByTestId('diff')).toBeVisible()
  expect((await page.screenshot()).length).toBeGreaterThan(10_000)
})

test('1.2 Markdown with line numbers, and a sentence below a late diagram', async () => {
  run = await start(newFolder(), { CAIRN_DIAGRAM_DELAY: '1500' })
  const { page, app } = run
  await expect(page.locator('article > h1')).toHaveAttribute('data-start', '1')
  for (const block of await page.locator('article > *').all()) expect(await block.getAttribute('data-start')).toMatch(/^\d+$/)
  await expect(page.getByTestId('diagram-source')).toBeVisible()
  await diagramReady(page)
  await shot(page, 'markdown-top.png')

  // The source file tells which line and character are right.
  const source = readFileSync('samples/spec.md', 'utf8').split('\n')
  const words = 'The sender sees how long the price stays valid'
  const line = source.findIndex((l) => l.includes(words)) + 1
  expect(line).toBeGreaterThan(source.findIndex((l) => l.startsWith('```mermaid')) + 1)
  await scrollTo(page, words, 400)
  await clickText(page, words)
  await expect(page.getByTestId('place')).toHaveText(`Line ${line}, character ${source[line - 1].indexOf(words)}`)

  // Text of other people does not run, and nothing goes outside.
  expect(await page.evaluate(() => (window as any).hacked)).toBeUndefined()
  await expect(page.getByText('<script>window.hacked = true</script>')).toBeAttached()
  await expect(page.getByText('this comment stays hidden')).toHaveCount(0)
  expect(await outside(app)).toEqual([])
})

for (const layout of ['unified', 'split'] as const) {
  test(`1.3 wrapped lines and two threads, ${layout}`, async () => {
    run = await start(newFolder())
    const { page } = run
    await open(page, code)
    if (layout === 'split') await page.getByRole('button', { name: 'Layout' }).click()
    await expect(page.locator('pre[data-diff]')).toHaveAttribute('data-diff-type', layout === 'split' ? 'split' : 'single')
    await scrollTo(page, 'const price = this.price', 200)
    await settled()
    await expect(page.getByTestId('thread')).toHaveCount(2)
    const a = page.getByTestId('thread').filter({ hasText: 'Lines 36 to 41' })
    const b = page.getByTestId('thread').filter({ hasText: 'Line 44' })
    await expect(a).toBeInViewport({ ratio: 1 })
    await expect(b).toBeInViewport({ ratio: 1 })
    const box = async (line: number) => (await page.locator(`code:not([data-deletions]) [data-line="${line}"]:not([data-line-type=change-deletion])`).boundingBox())!
    const [line40, line41, line42, line44, threadA, threadB] = [await box(40), await box(41), await box(42), await box(44), (await a.boundingBox())!, (await b.boundingBox())!]
    expect(line40.height).toBeGreaterThan(30) // The line wraps.
    // Each visual line of the wrapped line starts at the same distance from the left.
    const lefts = await page.evaluate(() => {
      const row = document.querySelector('diffs-container')!.shadowRoot!.querySelector('code:not([data-deletions]) [data-line="40"]')!
      const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT)
      const starts = new Map<number, number>()
      while (walker.nextNode()) {
        const node = walker.currentNode as Text
        for (let i = 0; i < node.length; i++) {
          if (node.data[i] === ' ') continue
          const range = document.createRange()
          range.setStart(node, i)
          range.setEnd(node, i + 1)
          const { top, left } = range.getBoundingClientRect()
          starts.set(Math.round(top), Math.min(starts.get(Math.round(top)) ?? Infinity, left))
        }
      }
      return [...starts.values()]
    })
    expect(lefts.length).toBeGreaterThan(1)
    expect(Math.max(...lefts) - Math.min(...lefts)).toBeLessThan(2)
    expect(threadA.y).toBeGreaterThanOrEqual(line41.y + line41.height)
    expect(line42.y).toBeGreaterThanOrEqual(threadA.y + threadA.height)
    expect(threadB.y).toBeGreaterThanOrEqual(line44.y + line44.height)
    await shot(page, `diff-${layout}.png`)
  })
}

test.describe('1.4 return after a restart, without internet', () => {
  const sentence = 'A second attempt uses the same key'

  test('a sentence below a late diagram', async () => {
    const folder = newFolder()
    run = await start(folder)
    await diagramReady(run.page)
    await scrollTo(run.page, sentence, 333, 2)
    await clickText(run.page, sentence, 2)
    const before = await heightOf(run.page, sentence, 2)
    await shot(run.page, 'markdown-place-before.png')
    const page = await restart(folder, { CAIRN_DIAGRAM_DELAY: '1500' })
    await expect(page.getByTestId('diagram-source')).toBeAttached()
    await expectSame(page, sentence, before, 2) // The diagram is not there yet.
    await diagramReady(page)
    await expectSame(page, sentence, before, 2) // The diagram pushed 1,000 pixels.
    await shot(page, 'markdown-place-after.png')
    expect(await outside(run!.app)).toEqual([])
  })

  test('only scrolled, nothing clicked', async () => {
    const folder = newFolder()
    run = await start(folder)
    await diagramReady(run.page)
    await scrollTo(run.page, sentence, 260, 1)
    await settled()
    const before = await heightOf(run.page, sentence, 1)
    const page = await restart(folder)
    await diagramReady(page)
    await expectSame(page, sentence, before, 1)
  })

  test('a sentence in another window width, and after a hard stop', async () => {
    const folder = newFolder()
    run = await start(folder)
    await diagramReady(run.page)
    await scrollTo(run.page, sentence, 333, 1)
    await clickText(run.page, sentence, 1)
    const before = await heightOf(run.page, sentence, 1)
    const page = await restart(folder, { CAIRN_WIDTH: '700', CAIRN_DIAGRAM_DELAY: '1500' }, true)
    await diagramReady(page)
    await expectSame(page, sentence, before, 1)
    // And when the width changes while the app runs.
    await run!.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1100, 900))
    await expectSame(page, sentence, before, 1)
  })

  // These words stand on the second visual line or later, in all tested widths.
  const wrapped = 'on its way to the ledger'
  for (const layout of ['unified', 'split'] as const)
    test(`a wrapped code line, ${layout}, also in the other layout and another width`, async () => {
      const folder = newFolder()
      run = await start(folder)
      await open(run.page, code)
      if (layout === 'split') await run.page.getByRole('button', { name: 'Layout' }).click()
      await scrollTo(run.page, wrapped, 377)
      await clickText(run.page, wrapped)
      const before = await heightOf(run.page, wrapped)
      const line = await run.page.locator('code:not([data-deletions]) [data-line="40"]').boundingBox()
      expect(before - line!.y).toBeGreaterThan(15) // It is not on the first visual line.

      let page = await restart(folder)
      await expectSame(page, wrapped, before)
      expect(saved(folder).places[code].startLine).toBe(40)

      await page.getByRole('button', { name: 'Layout' }).click()
      await expectSame(page, wrapped, before)
      page = await restart(folder)
      await expectSame(page, wrapped, before)

      page = await restart(folder, { CAIRN_WIDTH: '1000' })
      await expectSame(page, wrapped, before)
      expect(await outside(run!.app)).toEqual([])
    })

  test('a line deep in the diff of 50,000 lines', async () => {
    const folder = newFolder()
    run = await start(folder)
    await open(run.page, 'src/big.ts')
    await expect(run.page.locator('[data-line]').first()).toBeVisible()
    await run.page.mouse.move(500, 500)
    for (let i = 0; i < 40; i++) {
      await run.page.mouse.wheel(0, 14_000)
      await wait(20)
    }
    await settled()
    const place: ReadingPlace = saved(folder).places['src/big.ts']
    expect(place.startLine).toBeGreaterThan(20_000)
    const before = await heightOf(run.page, place.quote.trim())
    let page = await restart(folder)
    await expect(page.locator('[data-line]').first()).toBeVisible()
    await expectSame(page, place.quote.trim(), before)
    await page.getByRole('button', { name: 'Layout' }).click()
    await expectSame(page, place.quote.trim(), before)
    page = await restart(folder)
    await expect(page.locator('[data-line]').first()).toBeVisible()
    await expectSame(page, place.quote.trim(), before)
  })
})

/** The rows of the patch, read from the file itself. */
function patchRows() {
  const rows: { name: string; kind: string }[] = []
  let [oldLine, newLine] = [0, 0]
  for (const text of readFileSync('samples/quote-service.patch', 'utf8').split('\n')) {
    const head = /^@@ -(\d+)\S* \+(\d+)/.exec(text)
    if (head) [oldLine, newLine] = [Number(head[1]), Number(head[2])]
    else if (!newLine || text === '') continue
    else {
      const words = text.slice(1).trim() || 'empty line'
      if (text[0] === '+') rows.push({ kind: '+', name: `Added, line ${newLine++}: ${words}` })
      else if (text[0] === '-') rows.push({ kind: '-', name: `Removed, old line ${oldLine++}: ${words}` })
      else rows.push({ kind: ' ', name: `Line ${newLine++}: ${words}` }) && oldLine++
    }
  }
  return rows
}

/** What has the focus, also inside the shadow tree of the library. */
const focused = (page: Page) =>
  page.evaluate(() => {
    let element = document.activeElement
    while (element?.shadowRoot?.activeElement) element = element.shadowRoot.activeElement
    const box = element!.getBoundingClientRect()
    const frame = document.querySelector('.reader')!.getBoundingClientRect()
    return {
      name: element!.ariaLabel ?? element!.textContent,
      tag: element!.tagName,
      onScreen: box.top >= frame.top && box.bottom <= frame.bottom,
    }
  })

/** The tree that Chromium gives to a screen reader. */
async function screenReaderNodes(page: Page) {
  const client = await page.context().newCDPSession(page)
  const { nodes } = await client.send('Accessibility.getFullAXTree')
  await client.detach()
  return nodes
    .filter((n) => !n.ignored)
    .map((n) => ({ role: n.role?.value as string, name: (n.name?.value ?? '') as string, focused: !!n.properties?.find((p) => p.name === 'focused')?.value.value }))
}

test.describe('1.5 only the keyboard', () => {
  test('one Tab enters, arrows move by line, and a change has a name', async () => {
    run = await start(newFolder())
    const { page } = run
    await open(page, code)
    await settled()
    await page.getByRole('button', { name: 'Layout' }).focus()
    await page.keyboard.press('Tab')
    const rows = patchRows()
    expect((await focused(page)).name).toBe(rows[0].name)
    for (const row of rows.slice(1)) {
      await page.keyboard.press('ArrowDown')
      await expect.poll(async () => await focused(page)).toEqual({ name: row.name, tag: 'DIV', onScreen: true })
      expect(await page.evaluate(() => document.querySelector('diffs-container')!.shadowRoot!.querySelectorAll('[data-line][tabindex="0"]').length)).toBe(1)
    }
    for (const row of rows.slice(0, -1).reverse()) {
      await page.keyboard.press('ArrowUp')
      await expect.poll(async () => (await focused(page)).name).toBe(row.name)
    }
    await page.keyboard.press('Shift+Tab')
    expect((await focused(page)).name).toContain('Layout')
  })

  test('the tree for a screen reader says added or removed', async () => {
    run = await start(newFolder())
    const { page } = run
    await open(page, code)
    await settled()
    await page.getByRole('button', { name: 'Layout' }).focus()
    await page.keyboard.press('Tab')
    for (let i = 0; i < 2; i++) await page.keyboard.press('ArrowDown')
    let nodes = await screenReaderNodes(page)
    expect(nodes.find((n) => n.focused && n.role === 'listitem')?.name).toBe("Removed, old line 3: import type { Parcel, Rate, Route } from './types'")
    await page.keyboard.press('ArrowDown')
    nodes = await screenReaderNodes(page)
    expect(nodes.find((n) => n.focused && n.role === 'listitem')?.name).toBe("Added, line 3: import type { Parcel, Quote, Rate, Route } from './types'")
    expect(nodes).toContainEqual({ role: 'region', name: `Changes in ${code}`, focused: false })
    expect(nodes).toContainEqual({ role: 'list', name: 'Changes', focused: false })
    console.log(nodes.filter((n) => ['region', 'list', 'listitem'].includes(n.role)).slice(0, 8).map((n) => `    ${n.role}: ${n.name}`).join('\n'))
  })

  test('side by side: no change is skipped, left and right change the side', async () => {
    run = await start(newFolder(), { CAIRN_WIDTH: '1440' })
    const { page } = run
    await open(page, code)
    await page.getByRole('button', { name: 'Layout' }).click()
    await settled()
    await page.keyboard.press('Tab')
    const seen = new Set<string>()
    let last = ''
    for (let i = 0; i < 200; i++) {
      await wait(30)
      const name = (await focused(page)).name!
      if (name === last) break
      seen.add((last = name))
      await page.keyboard.press('ArrowLeft')
      await wait(30)
      const left = (await focused(page)).name!
      seen.add(left)
      if (left !== name) await page.keyboard.press('ArrowRight')
      await wait(30)
      await page.keyboard.press('ArrowDown')
    }
    expect(patchRows().map((r) => r.name).filter((n) => !seen.has(n))).toEqual([])
  })

  test('Tab reaches a thread and comes back to the same line', async () => {
    run = await start(newFolder())
    const { page } = run
    await open(page, code)
    await settled()
    await scrollTo(page, 'const price = this.price', 300)
    await settled()
    await clickText(page, 'const price = this.price')
    await page.keyboard.press('Tab')
    expect((await focused(page)).name).toBe('Open thread')
    await page.keyboard.press('Tab')
    expect((await focused(page)).name).toBe('Open thread')
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Shift+Tab')
    expect((await focused(page)).name).toContain('Line 39')
  })

  test('arrows keep working in the diff of 50,000 lines, also after scrolling away', async () => {
    run = await start(newFolder())
    const { page } = run
    await open(page, 'src/big.ts')
    await settled()
    await page.getByRole('button', { name: 'Layout' }).focus()
    await page.keyboard.press('Tab')
    for (let i = 0; i < 300; i++) await page.keyboard.press('ArrowDown')
    await settled()
    // 6 hunks of 50 rows, then the first line of the 7th hunk.
    expect(await focused(page)).toMatchObject({ name: expect.stringMatching(/^Line 361:/), onScreen: true })
    await page.mouse.move(500, 500)
    await page.mouse.wheel(0, 100_000)
    await settled()
    await page.keyboard.press('ArrowDown')
    await settled()
    const after = await focused(page)
    expect(after.onScreen).toBe(true)
    expect(Number(/line (\d+)/i.exec(after.name!)![1])).toBeGreaterThan(4000)
  })
})

test('1.7 sentence to code and back, ten times, with a restart each time', async () => {
  const folder = newFolder()
  const sentence = 'A second attempt uses the same key'
  const wrapped = 'on its way to the ledger'
  run = await start(folder)
  let page = run.page
  await diagramReady(page)
  await scrollTo(page, sentence, 420, 3)
  await clickText(page, sentence, 3)
  const doc = await heightOf(page, sentence, 3)
  await page.locator('article button.path').click()
  await settled()
  await scrollTo(page, wrapped, 377)
  await clickText(page, wrapped)
  const line = await heightOf(page, wrapped)
  await page.getByRole('button', { name: 'Back' }).click()
  for (let round = 1; round <= 10; round++) {
    console.log(`  round ${round}`)
    await diagramReady(page)
    await expectSame(page, sentence, doc, 3)
    await page.locator('article button.path').click()
    await expectSame(page, wrapped, line)
    // Even rounds restart on the code, odd rounds on the sentence. Each time another layout.
    await page.getByRole('button', { name: 'Layout' }).click()
    if (round % 2 === 0) {
      page = await restart(folder)
      await expectSame(page, wrapped, line)
    }
    await page.getByRole('button', { name: 'Back' }).click()
    await diagramReady(page)
    await expectSame(page, sentence, doc, 3)
    if (round % 2 === 1) page = await restart(folder, { CAIRN_DIAGRAM_DELAY: '1200' })
  }
  expect(saved(folder).viewed).toEqual([])
  expect(await outside(run!.app)).toEqual([])
})
