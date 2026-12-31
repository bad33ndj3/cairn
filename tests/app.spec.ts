import { expect, type ElectronApplication, type Page } from '@playwright/test'
import { statSync } from 'node:fs'
import { join } from 'node:path'
import { test, runs, close, newFolder, outside, picture, start, openFile, toFiles } from './app'
import { createFake, discussion, link, people, sha, type Fake } from './fake-gitlab'
import { keyOf } from '../src/shared/link'
import { openStore } from '../src/main/store'
import type { Draft } from '../src/shared/types'
import { description, folder, largeFile, sample } from './sample'
import { archived, change, current, delta, deltaSpec, repository, specChange } from './spec-sample'

const spec = `${folder}/specs/delivery/spec.md`
const launch = async (fake: Fake | undefined, at = newFolder(), env = {}) => {
  const run = await start(at, fake, env)
  return { ...run, at }
}

const open = async (page: Page, address = link) => {
  await page.getByLabel('Link to a merge request').fill(address)
  await page.getByRole('button', { name: 'Open', exact: true }).click()
}
const file = async (page: Page, name: string) => {
  await openFile(page, name)
  await page.locator('.doc .row').first().waitFor()
}
const row = (page: Page, text: string) => page.locator('.row', { has: page.locator('.block', { hasText: text }) }).first()
const field = (page: Page) => page.getByRole('textbox', { name: /Comment on|Answer|General/ })
const send = (page: Page) => page.getByRole('button', { name: 'Send now', exact: true }).click()
/** The height of words on the screen. */
const height = (page: Page, text: string) => page.locator('.block', { hasText: text }).first().evaluate((e) => e.getBoundingClientRect().top)
const notes = (fake: Fake) => fake.state.discussions.map((d) => d.notes[0])

test.describe('open', () => {
  test('a wrong link keeps the text, and a right link opens the conversation', async () => {
    const fake = createFake(sample, description)
    fake.change((s) => s.discussions.push(discussion(people.sam, 'Good idea.')))
    const { page, at } = await launch(fake)
    await expect(page.getByText('will come back here')).toBeVisible()
    await open(page, 'hello')
    await expect(page.getByRole('alert')).toContainText('cairn does not know this link')
    await expect(page.getByLabel('Link to a merge request')).toHaveValue('hello')
    await open(page, link.replace('/12', '/99'))
    // GitLab does not give it: a screen of its own, with Back.
    const gone = page.getByRole('main', { name: 'Cannot open the merge request' })
    await expect(gone.getByRole('alert')).toContainText('no access')
    await gone.getByRole('button', { name: 'Back' }).click()
    await expect(page.getByLabel('Link to a merge request')).toHaveValue(link.replace('/12', '/99'))
    await open(page)
    const talk = page.getByTestId('conversation')
    await expect(talk).toContainText('Please read the spec first')
    await expect(talk).toContainText('Good idea.')
    // The reading order leaves the description. A line that is not a step stands with the skipped steps.
    await expect(talk.locator('.description')).toContainText('Please read the spec first')
    await expect(talk.locator('.description')).not.toContainText('must not be shown')
    await expect(talk.locator('.order-problems')).toContainText('this must not be shown')
    await toFiles(page)
    expect(await page.locator('.rail .file .name').allTextContents()).toEqual(['proposal.md', 'delivery/spec.md', 'design.md', 'tasks.md', 'by-hand.md', 'couriers.md', 'queue.png', 'retry.ts'])
    await page.getByRole('button', { name: /^Conversation/ }).click()
    await page.getByRole('button', { name: 'Merge requests' }).click()
    await page.getByRole('button', { name: /Send failed parcels again/ }).click()
    await expect(talk).toBeVisible()
    expect(fake.writes()).toEqual([])
    expect(statSync(join(at, 'cairn.db')).mode & 0o777).toBe(0o600)
  })
  test('Open the app: Black colours, white text on fills, a 44 px header size, and no theme stored', async () => {
    const { page } = await launch(createFake(sample, description))
    const css = (selector: string, property: string) => page.locator(selector).first().evaluate((e, p) => getComputedStyle(e).getPropertyValue(p).trim(), property)
    // Nothing chosen: Black, until the user picks another theme in Settings.
    expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('oled')
    expect(await css('body', 'background-color')).toBe('rgb(0, 0, 0)')
    expect(await css('body', 'color')).toBe('rgb(237, 237, 240)')
    expect(await css(':root', '--size-header')).toBe('44px')
    await open(page)
    await expect(page.getByTestId('conversation')).toBeVisible()
    expect(await css('.avatar', 'color')).toBe('rgb(255, 255, 255)')
    expect(await css('.btn', 'border-top-color')).toBe('rgb(118, 118, 125)')
    expect(await page.evaluate(() => Object.keys(localStorage).filter((key) => /theme/i.test(key)))).toEqual([])
  })
  test('Reading progress: each recent merge request says how many files are viewed, also after a restart', async () => {
    const fake = createFake(sample, description)
    const wide = { CAIRN_WIDTH: '1440' }
    const { page, app, at } = await launch(fake, undefined, wide)
    await open(page)
    await file(page, 'proposal.md')
    await page.getByRole('button', { name: 'Viewed, next' }).click()
    await expect(page.locator('.rail .progress')).toHaveText('1 of 8 viewed')
    await page.getByRole('button', { name: 'Merge requests' }).click()
    const recent = page.getByRole('button', { name: /Send failed parcels again/ })
    await expect(recent).toContainText('1 of 8 viewed')
    await picture(page, 'recent-progress')
    await close(app)
    const { page: next } = await launch(fake, at, wide)
    await expect(next.getByRole('button', { name: /Send failed parcels again/ })).toContainText('1 of 8 viewed')
    expect(fake.writes()).toEqual([])
  })
  test('a link to a comment goes to that comment', async () => {
    const fake = createFake(sample)
    const d = discussion(people.sam, 'Look at the label', fake.position(spec, { old_line: 17, new_line: 22 }))
    fake.change((s) => s.discussions.push(d))
    const { page } = await launch(fake)
    await open(page, `${link}#note_${d.notes[0].id}`)
    await expect(page.locator('.thread', { hasText: 'Look at the label' })).toBeFocused()
    await expect(row(page, 'Requirement: Label')).toBeInViewport()
  })
  test('without a connection, the stored version opens and says so', async () => {
    const fake = createFake(sample)
    const first = await launch(fake)
    await open(first.page)
    await file(first.page, 'spec.md')
    await close(first.app)
    fake.change((s) => (s.faults = [{ match: '', times: 99, act: 'drop' }]))
    const { page } = await launch(fake, first.at)
    await page.getByRole('button', { name: /Send failed parcels again/ }).click()
    await expect(page.getByRole('alert')).toContainText('You read the version of')
    await expect(row(page, 'at most 8 times')).toBeVisible()
    await openFile(page, 'design.md')
    await expect(page.getByText('needs a connection')).toBeVisible()
  })
})

test.describe('Only gitlab.com for now', () => {
  const elsewhere = { host: 'gitlab.example.com', project: 'parcels/api', iid: 12 }
  const otherLink = link.replace('gitlab.com', elsewhere.host)
  const unsent: Draft[] = [
    { id: 'd1', kind: 'general', text: 'Written before cairn left this server.', state: 'draft' },
    { id: 'd2', kind: 'general', text: 'Pending in the review, never sent.', state: 'draft', pending: true },
  ]
  /** What an earlier version of cairn stored for a merge request on another server. */
  const earlier = (at = newFolder()) => {
    const store = openStore(at)
    store.putRecent(keyOf(elsewhere), { ref: elsewhere, title: 'Parcels on our own server', opened: new Date().toISOString() })
    for (const draft of unsent) store.putDraft(keyOf(elsewhere), draft)
    store.close()
    return at
  }
  const stored = (at: string) => {
    const store = openStore(at)
    try {
      return { recent: store.recent().map((r) => keyOf(r.ref)), drafts: store.drafts(keyOf(elsewhere)) }
    } finally {
      store.close()
    }
  }
  const message = async (page: Page) => {
    const alert = page.getByRole('alert')
    await expect(alert).toContainText('cairn works with gitlab.com only for now. Other GitLab servers come later.')
    await expect(alert.getByRole('button')).toHaveCount(0)
  }
  /** The list of the start screen asks gitlab.com for the user, two lists and their reviewers. That is not about this merge request. */
  const ownList = (path: string) => path === 'user' || path.startsWith('merge_requests?') || /^projects\/\d+\/merge_requests\/\d+\/reviewers/.test(path)
  /** Nothing went to a GitLab for it: not to the fake, not through the sign-in server, not out of a screen. */
  const nothingAsked = async ({ app, oauth }: { app: ElectronApplication; oauth: { api: { path: string }[] } }, fake: Fake) => {
    expect(fake.log().filter((l) => !ownList(l.path))).toEqual([])
    expect(oauth.api.filter((l) => !ownList(l.path))).toEqual([])
    expect(await outside(app)).toEqual([])
  }

  test('Link to another server: the message, the link stays, and nothing goes out', async () => {
    const fake = createFake(sample)
    const run = await launch(fake)
    await open(run.page, otherLink)
    await message(run.page)
    await expect(run.page.getByLabel('Link to a merge request')).toHaveValue(otherLink)
    await expect(run.page.locator('.status-bar').getByText('gitlab.com · @robin')).toBeVisible()
    await picture(run.page, 'other-server')
    await nothingAsked(run, fake)
  })
  test('Recent merge request on another server: it stays in the list, and says the same', async () => {
    const fake = createFake(sample)
    const run = await launch(fake, earlier())
    const entry = run.page.getByRole('button', { name: /Parcels on our own server/ })
    await expect(entry).toContainText('gitlab.example.com/parcels/api')
    await entry.click()
    await message(run.page)
    await expect(entry).toBeVisible()
    await nothingAsked(run, fake)
    await close(run.app)
    expect(stored(run.at).recent).toEqual([keyOf(elsewhere)])
  })
  test('Pending comments on another server: their text stays here, and nothing sends it', async () => {
    const fake = createFake(sample)
    const run = await launch(fake, earlier())
    await run.page.getByRole('button', { name: /Parcels on our own server/ }).click()
    await message(run.page)
    await open(run.page, otherLink)
    await message(run.page)
    await nothingAsked(run, fake)
    await close(run.app)
    expect(stored(run.at).drafts).toEqual(unsent)
  })
  test('Not signed in: a link to another server gets the gitlab.com message, not the sign-in', async () => {
    const fake = createFake(sample)
    const run = await start(newFolder(), fake, {}, { signedOut: true })
    await open(run.page, otherLink)
    await message(run.page)
    await expect(run.page.getByRole('alert')).not.toContainText('signed in')
    await expect(run.page.getByLabel('Link to a merge request')).toHaveValue(otherLink)
    await nothingAsked(run, fake)
  })
})

test.describe('read', () => {
  test('everything on a page is drawn, and nothing in it runs or goes outside', async () => {
    const { page, app } = await launch(createFake(sample))
    await open(page)
    await file(page, 'design.md')
    await expect(page.getByAltText(/^Diagram/)).toBeVisible()
    await expect(page.locator('table')).toContainText('14 minutes')
    await expect(page.locator('pre span[style]').first()).toBeAttached()
    await expect(page.getByAltText('The queue screen')).toBeVisible()
    await expect(page.getByText('<script>document.title')).toBeVisible()
    await expect(page.getByRole('link', { name: 'A bad link' })).toHaveCount(0)
    await page.getByRole('link', { name: 'good link' }).evaluate((e) => e.getAttribute('href'))
    expect(await page.title()).toBe('cairn')
    expect(await outside(app)).toEqual([])
    expect(await page.evaluate(() => fetch('https://example.com').then(() => 'open', () => 'closed'))).toBe('closed')
    expect(await page.evaluate(() => [typeof (globalThis as any).require, typeof (globalThis as any).process])).toEqual(['undefined', 'undefined'])
    await expect(app.evaluate(() => (globalThis as any).blocked)).resolves.toEqual([])
    await page.getByRole('button', { name: 'Load it from pictures.example.net' }).click()
    await expect(page.getByText('This picture did not load.')).toBeVisible()
    expect(await app.evaluate(() => (globalThis as any).blocked.splice(0))).toEqual(['https://pictures.example.net/cat.png'])
    await file(page, 'proposal.md')
    await expect(page.locator('table.front')).toContainText('team-delivery')
    await page.getByRole('link', { name: 'design' }).click()
    await expect(row(page, 'Waiting time')).toBeFocused()
  })
  test('changes in the margin, with the old words', async () => {
    const { page } = await launch(createFake(sample))
    await open(page)
    await file(page, 'spec.md')
    const limit = page.locator('.row.changed').first()
    await expect(limit).toHaveAccessibleName('Changed block, line 5')
    await limit.locator('.bar').click()
    await expect(limit.locator('del')).toHaveText(['1 time'])
    await limit.locator('.bar').click()
    await expect(limit.locator('del')).toHaveCount(0)
    await expect(page.locator('.row.new')).toHaveCount(3)
    await page.getByRole('button', { name: 'Show old text' }).click()
    await expect(page.locator('.row.changed:not(:has(ins))')).toHaveCount(0)
    await expect(limit.locator('ins')).toHaveText('8 times')
    await expect(limit.locator('del')).toHaveText('1 time')
    await page.getByRole('button', { name: 'Show old text' }).click()
    await expect(limit.locator('del')).toHaveCount(0)
    await expect(limit).toContainText('8 times')
    for (const [name, words] of [['by-hand.md', 'Deleted file'], ['couriers.md', 'Was docs/partners.md'], ['proposal.md', 'New file']] as const) {
      await file(page, name)
      await expect(page.locator('.legend')).toContainText(words)
      await expect(page.locator('.bar')).toHaveCount(0)
    }
    await openFile(page, 'retry.ts')
    await expect(page.locator('.sheet-head').getByRole('button', { name: 'Open in GitLab' })).toBeVisible()
  })
  test('a broken diagram shows its source, and the next one still works', async () => {
    const { page } = await launch(createFake({ 'a.md': { new: '# A\n\n```mermaid\nflowchart LR\n  A --> [\n```\n\n```mermaid\nflowchart LR\n  A["<img src=https://x.example.net/y.png onerror=alert(1)>"] --> B\n```\n' } }))
    await open(page)
    await file(page, 'a.md')
    await expect(page.getByText('This diagram has an error')).toBeVisible()
    await expect(page.getByAltText(/^Diagram/)).toBeVisible()
    expect(await outside(runs[0].app)).toEqual([])
  })
})

test.describe('threads', () => {
  const full = () => {
    const fake = createFake(sample)
    fake.change((s) => s.discussions.push(
      discussion(people.sam, 'First', fake.position(spec, { new_line: 5 })),
      discussion(people.sam, 'Second', fake.position(spec, { new_line: 5 })),
      discussion(people.sam, 'On old text', fake.position(spec, { old_line: 5 })),
      discussion(people.sam, 'Unchanged line', fake.position(spec, { old_line: 17, new_line: 22 })),
      discussion(people.sam, 'Two blocks', fake.position(spec, { new_line: 11, line_range: { start: { new_line: 10 }, end: { new_line: 11 } } })),
      discussion(people.sam, 'Done already', fake.position(spec, { new_line: 15 }), { resolved: true, resolved_by: people.robin }),
      discussion(people.sam, 'Whole file', fake.position(spec, { position_type: 'file' })),
      discussion(people.sam, 'From another version', fake.position(spec, { new_line: 3 }, sha('gone'))),
      discussion(people.sam, 'File is gone', fake.position('docs/gone.md', { new_line: 3 })),
      discussion(people.sam, 'On code', fake.position('src/retry.ts', { new_line: 1 })),
    ))
    return fake
  }
  test('every thread has a place', async () => {
    const { page } = await launch(full())
    await open(page)
    await expect(page.getByTestId('conversation').locator('.thread')).toContainText(['File is gone'])
    await toFiles(page)
    await expect(page.locator('.file', { hasText: 'spec.md' }).locator('.count')).toContainText('7')
    await file(page, 'spec.md')
    await expect(row(page, 'at most 8 times').locator('.thread')).toContainText(['First', 'Second', 'On old text'])
    await expect(row(page, 'Requirement: Label').locator('.thread')).toContainText('Unchanged line')
    await expect(row(page, 'kept for 30 days').locator('.thread')).toContainText('On 2 blocks')
    await expect(page.locator('.above .thread')).toContainText(['Whole file', 'From another version'])
    const done = page.locator('.thread', { hasText: 'Done already' })
    await expect(done.locator('.comment')).toHaveCount(0)
    await done.getByRole('button').click()
    await expect(done.getByRole('button', { name: 'Reopen' })).toBeVisible()
    await openFile(page, 'retry.ts')
    await expect(page.locator('.thread')).toContainText('On code')
  })
  test('cards beside each other never overlap, and go below the text in a narrow window', async () => {
    const { page } = await launch(full(), undefined, { CAIRN_WIDTH: '1440' })
    await open(page)
    await file(page, 'spec.md')
    const boxes = async () => (await page.locator('.doc .thread').evaluateAll((all) => all.map((e) => e.getBoundingClientRect().toJSON()))) as DOMRect[]
    const wide = await boxes()
    for (let i = 1; i < wide.length; i++) expect(wide[i].top).toBeGreaterThanOrEqual(wide[i - 1].bottom)
    const text = (await row(page, 'at most 8 times').locator('.block').boundingBox())!
    expect(wide[0].left).toBeGreaterThan(text.x + text.width)
    const before = await height(page, 'Scenario: The courier stays down')
    await page.evaluate(() => getSelection()?.removeAllRanges())
    await page.setViewportSize({ width: 900, height: 900 }).catch(() => {})
    await runs[0].app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(900, 900))
    await expect.poll(async () => (await boxes())[0].left).toBeLessThan(text.x + 100)
    expect(before).toBeGreaterThan(0)
  })
  test.describe('lines from the cards to their blocks', () => {
    type Line = { x1: number; y1: number; lane?: number; y2: number; x2: number }
    /** Every line on the screen, and every card with its block, all in the order of the page. */
    const seen = (page: Page) => page.evaluate(() => {
      const path = document.querySelector<SVGPathElement>('.connectors path')!
      const from = path.ownerSVGElement!.getBoundingClientRect()
      const lines = (path.getAttribute('d')!.match(/M[^M]+/g) ?? []).map((d): Line => {
        const n = [...d.matchAll(/-?[\d.]+/g)].map((m) => Number(m[0]))
        return n.length === 3 ? { x1: n[0] + from.left, y1: n[1] + from.top, y2: n[1] + from.top, x2: n[2] + from.left }
          : { x1: n[0] + from.left, y1: n[1] + from.top, lane: n[2] + from.left, y2: n[3] + from.top, x2: n[4] + from.left }
      })
      const cards = [...document.querySelectorAll('.row > .notes > *')].map((card) => ({ card: card.getBoundingClientRect().toJSON() as DOMRect, block: card.closest('.row')!.querySelector('.block')!.getBoundingClientRect().toJSON() as DOMRect }))
      return { lines, cards }
    })
    /** Every card has a line that starts at its block and ends at the card. */
    const check = (page: Page, count: number) => expect(async () => {
      const { lines, cards } = await seen(page)
      expect(cards).toHaveLength(count)
      expect(lines).toHaveLength(count)
      for (const [i, { card, block }] of cards.entries()) {
        const line = lines[i]
        expect(Math.abs(line.x1 - block.right)).toBeLessThan(1)
        expect(Math.abs(line.x2 - card.left)).toBeLessThan(1)
        expect(line.y1 > block.top && line.y1 < block.bottom).toBe(true)
        expect(line.y2 > card.top && line.y2 < card.bottom).toBe(true)
        if (line.lane !== undefined) expect(line.lane > block.right && line.lane < card.left).toBe(true)
      }
    }).toPass({ timeout: 5000 })
    const wide = async (fake = full(), name = 'spec.md') => {
      const run = await launch(fake, undefined, { CAIRN_WIDTH: '1440' })
      await open(run.page)
      await file(run.page, name)
      return run
    }
    const resize = (width: number) => runs[0].app.evaluate(({ BrowserWindow }, w) => BrowserWindow.getAllWindows()[0].setContentSize(w, 900), width)

    test('a card beside its block has a straight line, and a card that moved down has corners', async () => {
      const { page } = await wide()
      await check(page, 6)
      const { lines } = await seen(page)
      expect(lines[0].lane).toBeUndefined()
      const moved = lines.filter((l) => l.lane !== undefined)
      expect(moved.length).toBeGreaterThan(1)
      for (const [i, a] of moved.entries()) for (const b of moved.slice(i + 1)) if (b.y1 < a.y2) expect(Math.abs(a.lane! - b.lane!)).toBeGreaterThan(2)
    })
    test('a pending comment, an open field and a reason have a line too', async () => {
      const fake = createFake(sample, `Read this.\n\n<!-- cairn:v1 head=${sha('head')} -->\n1. **high** \`${spec}:5\`: Is 8 right?\n<!-- /cairn -->`)
      const { page } = await wide(fake)
      await expect(page.locator('.notes > .reason')).toHaveCount(1)
      await check(page, 1)
      const before = 1
      await row(page, 'Requirement: Label').locator('.block').click()
      await page.keyboard.press('c')
      await expect(field(page)).toBeFocused()
      await check(page, before + 1)
      await page.keyboard.type('A pending one')
      await page.getByRole('button', { name: 'Add to review', exact: true }).click()
      await expect(page.locator('.notes', { hasText: 'A pending one' })).toBeVisible()
      await check(page, before + 1)
    })
    test('the lines stay right after scrolling, another width, old text, and typing in a field that grows', async () => {
      const { page } = await wide()
      await page.getByTestId('page').evaluate((e) => e.scrollBy(0, 300))
      await check(page, 6)
      await resize(1250)
      await check(page, 6)
      await page.getByRole('button', { name: 'Show old text' }).click()
      await check(page, 6)
      await page.locator('.thread', { hasText: 'First' }).getByRole('button', { name: 'Answer' }).click()
      await expect(field(page)).toBeFocused()
      const last = async () => (({ card, block }) => card.top - block.top)((await seen(page)).cards[3])
      const before = await last()
      for (let i = 0; i < 14; i++) await page.keyboard.press('Shift+Enter')
      await expect.poll(last).toBeGreaterThan(before + 60)
      await check(page, 6)
    })
    test('the lines follow a card that comes and goes', async () => {
      const fake = full()
      const { page } = await wide(fake)
      await page.locator('.thread', { hasText: 'First' }).getByRole('button', { name: 'Resolve', exact: true }).click()
      await expect(page.locator('.thread', { hasText: 'First' }).locator('.comment')).toHaveCount(0)
      await check(page, 6)
      await row(page, 'at most 8 times').locator('.block').click()
      await page.keyboard.press('c')
      await page.keyboard.type('x')
      await check(page, 7)
      await page.keyboard.press('Backspace')
      await page.locator('.notes', { has: field(page) }).getByRole('button', { name: /Cancel|Delete|Discard/ }).click()
      await check(page, 6)
    })
    test('the lines stay right when a diagram is late, also when the cards are longer than the text', async () => {
      const path = 'docs/a.md'
      const fake = createFake({ [path]: { new: '# A\n\n```mermaid\nflowchart TD\n  A --> B\n  B --> C\n  C --> D\n```\n\nThe end.\n' } })
      const at = (line: number, text: string) => discussion(people.sam, text, fake.position(path, { new_line: line }))
      fake.change((s) => s.discussions.push(at(1, 'One\n\n'.repeat(40)), at(10, 'Two')))
      const { page } = await wide(fake, 'a.md')
      await expect(page.getByAltText(/^Diagram/)).toBeVisible()
      await check(page, 2)
      // The text moves, and the page keeps its height.
      const height = () => page.locator('.doc').evaluate((e) => e.getBoundingClientRect().height)
      const before = await height()
      await page.getByAltText(/^Diagram/).evaluate((e) => (e.style.marginBottom = '150px'))
      expect(await height()).toBe(before)
      await check(page, 2)
    })
    test('the lines are only a decoration, and a narrow window has none', async () => {
      const { page } = await wide()
      await check(page, 6)
      await expect(page.locator('.connectors')).toHaveAttribute('aria-hidden', 'true')
      const { lines } = await seen(page)
      const under = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('.connectors') === null, [(lines[0].x1 + lines[0].x2) / 2, lines[0].y1])
      expect(under).toBe(true)
      await resize(1100)
      await expect.poll(() => page.evaluate(() => innerWidth)).toBe(1100)
      await expect.poll(async () => (await seen(page)).lines.length).toBe(0)
      await resize(1440)
      await check(page, 6)
    })
  })
  test('answer, resolve and reopen', async () => {
    const fake = full()
    const { page } = await launch(fake)
    await open(page)
    await file(page, 'spec.md')
    const card = page.locator('.thread', { hasText: 'First' })
    await card.getByRole('button', { name: 'Answer' }).click()
    await expect(field(page)).toBeFocused()
    await page.keyboard.type('My answer')
    await page.keyboard.press('ControlOrMeta+Shift+Enter')
    await expect(card.locator('.comment')).toHaveCount(2)
    await card.getByRole('button', { name: 'Resolve', exact: true }).click()
    await expect(card.locator('.comment')).toHaveCount(0)
    await card.getByRole('button').click()
    await card.getByRole('button', { name: 'Reopen' }).click()
    await expect(card.getByRole('button', { name: 'Resolve', exact: true })).toBeVisible()
    expect(fake.state.discussions[0].notes.map((n: any) => [n.body, n.resolved])).toEqual([['First', false], ['My answer', false]])
    expect(fake.writes().map((w) => w.method)).toEqual(['POST', 'PUT', 'PUT'])
  })
})

test.describe('comment', () => {
  test('on a block, with the button in the margin and with the key', async () => {
    const fake = createFake(sample)
    const { page } = await launch(fake)
    await open(page)
    await file(page, 'spec.md')
    await row(page, 'at most 8 times').hover()
    await page.getByRole('button', { name: 'Comment on this block' }).click()
    await page.keyboard.type('Changed')
    await send(page)
    await expect(page.locator('.thread')).toHaveCount(1)
    await row(page, 'Requirement: Label').locator('.block').click()
    await page.keyboard.press('c')
    await page.keyboard.type('Not changed c j k')
    await send(page)
    await expect(page.locator('.thread')).toHaveCount(2)
    // A second thread at the same place.
    await row(page, 'Requirement: Label').locator('.block').click()
    await page.keyboard.press('c')
    await page.keyboard.type('Again')
    await send(page)
    await expect(row(page, 'Requirement: Label').locator('.thread')).toHaveCount(2)
    expect(notes(fake)).toMatchObject([
      { body: 'Changed', position: { new_line: 5, old_line: null } },
      { body: 'Not changed c j k', position: { new_line: 22, old_line: 17 } },
      { body: 'Again', position: { new_line: 22, old_line: 17 } },
    ])
  })
  test('on several blocks, on selected words, on lines of code and on removed text', async () => {
    const fake = createFake({ ...sample, 'a.md': { old: '# A\n\nGone for ever and ever.\n\nStays.\n', new: '# A\n\nStays.\n' } })
    const { page } = await launch(fake)
    await open(page)
    await file(page, 'spec.md')
    await row(page, 'GIVEN a courier').locator('.block').click()
    await row(page, 'kept for 30 days').locator('.block').click({ modifiers: ['Shift'] })
    await expect(page.locator('.row.chosen')).toHaveCount(3)
    await page.keyboard.press('c')
    await page.keyboard.type('Three')
    await send(page)
    await expect(page.locator('.thread')).toHaveCount(1)
    const select = (text: string, words: string) => page.locator('.block', { hasText: text }).first().evaluate((block, words) => {
      const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT)
      const range = document.createRange()
      let all = ''
      const nodes: [Text, number][] = []
      while (walker.nextNode()) (nodes.push([walker.currentNode as Text, all.length]), (all += walker.currentNode.textContent))
      const from = all.indexOf(words)
      const at = (n: number) => nodes.filter(([, s]) => s <= n).pop()!
      range.setStart(at(from)[0], from - at(from)[1])
      range.setEnd(at(from + words.length - 1)[0], from + words.length - at(from + words.length - 1)[1])
      getSelection()!.removeAllRanges()
      getSelection()!.addRange(range)
    }, words)
    await select('double the wait', 'after every failed')
    await page.keyboard.press('c')
    await page.keyboard.type('Words')
    await send(page)
    await expect(page.locator('.thread')).toHaveCount(2)
    await file(page, 'design.md')
    await expect(page.locator('pre span[style]').first()).toBeAttached()
    await select('waitBefore', 'if (attempt <= 1) return 0\n  return 2')
    await page.keyboard.press('c')
    await page.keyboard.type('Code')
    await send(page)
    await expect(page.locator('.thread')).toHaveCount(1)
    await file(page, 'a.md')
    await row(page, 'Removed: Gone for ever').locator('.bar').click()
    await row(page, 'Gone for ever').locator('.block').click()
    await page.keyboard.press('c')
    await page.keyboard.type('Old')
    await send(page)
    await expect(page.locator('.thread')).toHaveCount(1)
    const code = fake.state.texts[sha('head')][`${folder}/design.md`].split('\n').findIndex((l) => l.includes('if (attempt')) + 1
    expect(notes(fake)).toMatchObject([
      { body: 'Three', position: { new_line: 11, line_range: { start: { old_line: 9, new_line: 9 }, end: { new_line: 11 } } } },
      { body: '> after every failed\n\nWords', position: { new_line: 15 } },
      { body: expect.stringContaining('Code'), position: { new_line: code + 1, line_range: { start: { new_line: code } } } },
      { body: 'Old', position: { old_line: 3, new_line: null } },
    ])
  })
  test('in general', async () => {
    const fake = createFake(sample)
    const { page } = await launch(fake)
    await open(page)
    await page.getByRole('button', { name: 'Write a comment' }).click()
    await page.keyboard.type('/close this')
    await send(page)
    await expect(page.locator('.thread')).toContainText('/close this')
    expect(notes(fake)).toMatchObject([{ body: '\\/close this' }])
  })
  test('a file that is too large: the user knows it, and cairn shows it at the lines', async () => {
    const fake = createFake({ 'docs/large.md': { new: largeFile(300_000) } })
    const { page, at, app } = await launch(fake)
    await open(page)
    await file(page, 'large.md')
    await row(page, 'keep parcel 7 ').locator('.block').click()
    await page.keyboard.press('c')
    await expect(page.locator('.notice')).toContainText('It will show this comment at the file')
    await page.keyboard.type('Why 7?')
    await send(page)
    const card = row(page, 'keep parcel 7 ').locator('.thread')
    await expect(card).toContainText('Why 7?')
    await expect(card).not.toContainText('cairn:lines')
    const [note] = notes(fake)
    const line = fake.state.texts[sha('head')]['docs/large.md'].split('\n').findIndex((l) => l.includes('keep parcel 7 ')) + 1
    expect(note.position).toMatchObject({ position_type: 'file', new_path: 'docs/large.md' })
    expect(note.body).toContain(`<!-- cairn:lines ${line} -->\n\`docs/large.md:${line}\`\n\n> The system SHALL keep parcel 7`)
    await close(app)
    const again = await launch(fake, at)
    await again.page.getByRole('button', { name: /Send failed/ }).click()
    await expect(row(again.page, 'keep parcel 7 ').locator('.thread')).toContainText('Why 7?')
  })
  test('a refused line: only after the user agrees, it goes to the whole file', async () => {
    const fake = createFake(sample)
    const { page } = await launch(fake)
    await open(page)
    await file(page, 'spec.md')
    await row(page, 'at most 8 times').locator('.block').click()
    await page.keyboard.press('c')
    await page.keyboard.type('Why?')
    fake.change((s) => s.diffs.forEach((d) => (d.too_large = true)))
    await send(page)
    await expect(page.getByRole('alert')).toContainText('It can go on the whole file')
    expect(fake.state.discussions).toEqual([])
    await page.getByRole('button', { name: 'Send to the whole file' }).click()
    await expect(row(page, 'at most 8 times').locator('.thread')).toContainText('Why?')
    expect(notes(fake)).toMatchObject([{ position: { position_type: 'file' }, body: expect.stringContaining(`\`${spec}:5\``) }])
  })
  test('a refused line in the review: it stays pending, and goes to the whole file when the user says so', async () => {
    const fake = createFake(sample)
    const { page } = await launch(fake)
    await open(page)
    await file(page, 'spec.md')
    await row(page, 'at most 8 times').locator('.block').click()
    await page.keyboard.press('c')
    await page.keyboard.type('Why?')
    fake.change((s) => s.diffs.forEach((d) => (d.too_large = true)))
    await page.getByRole('button', { name: 'Add to review', exact: true }).click()
    const card = page.locator('.notes .pending', { hasText: 'Why?' })
    await expect(card).toContainText('GitLab cannot place a comment on these lines.')
    expect(fake.state.drafts.map((d) => d.position?.position_type)).toEqual(['text'])
    await card.getByRole('button', { name: 'Put it on the whole file' }).click()
    await expect(card).not.toContainText('GitLab cannot place')
    expect(fake.state.drafts).toMatchObject([{ position: { position_type: 'file' }, note: expect.stringContaining(`\`${spec}:5\``) }])
    expect(fake.state.discussions).toEqual([])
  })
})

test.describe('text is never lost', () => {
  test('a click, another file, a failed send and a restart', async () => {
    const fake = createFake(sample)
    const { page, at, app } = await launch(fake)
    await open(page)
    await file(page, 'spec.md')
    await row(page, 'at most 8 times').locator('.block').click()
    await page.keyboard.press('c')
    await page.keyboard.type('Half a sen')
    await row(page, 'Scenario: The third').locator('.block').click()
    await expect(field(page)).toHaveValue('Half a sen')
    await file(page, 'tasks.md')
    await expect(page.locator('.file', { hasText: 'spec.md' })).toContainText('Not sent')
    await file(page, 'spec.md')
    await expect(field(page)).toHaveValue('Half a sen')
    await field(page).focus()
    await page.keyboard.press('Escape')
    await expect(row(page, 'at most 8 times')).toBeFocused()
    await page.getByRole('button', { name: /Half a sen/ }).click()
    await expect(field(page)).toHaveValue('Half a sen')
    fake.change((s) => (s.faults = [{ method: 'POST', match: '', times: 1, act: 403 }]))
    await send(page)
    await expect(page.getByRole('alert')).toContainText('not allowed')
    await field(page).fill('Half a sentence')
    // As a crash would do it.
    await page.waitForTimeout(100)
    app.process().kill('SIGKILL')
    const again = await launch(fake, at)
    await again.page.getByRole('button', { name: /Send failed/ }).click()
    await expect(field(again.page)).toHaveValue('Half a sentence')
    await send(again.page)
    await expect(row(again.page, 'at most 8 times').locator('.thread')).toContainText('Half a sentence')
    expect(fake.state.discussions).toHaveLength(1)
    await expect(field(again.page)).toHaveCount(0)
  })
  test('no answer after sending: never twice', async () => {
    const fake = createFake(sample)
    const { page } = await launch(fake)
    await open(page)
    await file(page, 'spec.md')
    await row(page, 'at most 8 times').locator('.block').click()
    await page.keyboard.press('c')
    await page.keyboard.type('Once')
    fake.change((s) => (s.faults = [{ method: 'POST', match: '', times: 1, act: 'lose' }, { match: 'discussions', times: 1, act: 'drop' }]))
    await send(page)
    await expect(page.getByRole('alert')).toContainText('cairn looks first')
    await send(page)
    await expect(row(page, 'at most 8 times').locator('.thread')).toContainText('Once')
    await expect(field(page)).toHaveCount(0)
    expect(fake.writes()).toHaveLength(1)
  })
  test('a new commit while writing', async () => {
    const fake = createFake(sample)
    const { page } = await launch(fake)
    await open(page)
    await file(page, 'spec.md')
    for (const [at, words] of [['at most 8 times', 'On a line that changes'], ['Requirement: Label', 'On a line that moves']]) {
      await row(page, at).locator('.block').click()
      await page.keyboard.press('c')
      await page.keyboard.type(words)
    }
    const before = await height(page, 'at most 8 times')
    const now = sample[spec]
    fake.push('newer', { ...sample, [spec]: { ...now, new: now.new!.replace('# Delivery\n', '# Delivery\n\nA new first line.\n').replace('at most 8 times', 'at most 9 times') } })
    fake.change((s) => s.discussions.push(discussion(people.sam, 'While you read', fake.position(spec, { new_line: 5 }, sha('newer')))))
    // The window gets the focus after more than a minute.
    await page.evaluate(() => {
      const real = Date.now
      Date.now = () => real() + 61_000
      dispatchEvent(new Event('focus'))
    })
    await expect(page.getByText('There is a newer version')).toBeVisible()
    await expect(row(page, 'at most 8 times')).toBeVisible()
    expect(Math.abs((await height(page, 'at most 8 times')) - before)).toBeLessThan(2)
    await page.getByRole('button', { name: 'Show the newer version' }).click()
    await expect(row(page, 'at most 9 times')).toBeVisible()
    await expect(page.locator('.above')).toContainText('changed after you wrote it')
    await expect(page.locator('.above textarea')).toHaveValue('On a line that changes')
    await expect(row(page, 'Requirement: Label').locator('textarea')).toHaveValue('On a line that moves')
  })
})

test.describe('place and keys', () => {
  test('the same sentence at the same height: another file, a restart and a late diagram', async () => {
    const fake = createFake(sample)
    const { page, at, app } = await launch(fake)
    await open(page)
    await file(page, 'design.md')
    await expect(page.getByAltText(/^Diagram/)).toBeVisible()
    await page.locator('.doc').hover({ position: { x: 300, y: 200 } })
    await page.mouse.wheel(0, 420)
    await page.waitForTimeout(700)
    const words = 'The wait stands in the database'
    const before = await height(page, words)
    await file(page, 'tasks.md')
    await file(page, 'design.md')
    await expect(page.getByAltText(/^Diagram/)).toBeVisible()
    // The diagram is visible before the resize observer corrects the reading place.
    await expect.poll(async () => Math.abs((await height(page, words)) - before)).toBeLessThan(2)
    await page.waitForTimeout(300)
    await close(app)
    const again = await launch(fake, at)
    await again.page.getByRole('button', { name: /Send failed/ }).click()
    await expect(again.page.getByAltText(/^Diagram/)).toBeVisible()
    await expect.poll(async () => Math.abs((await height(again.page, words)) - before)).toBeLessThan(2)
  })
  test('only the keyboard', async () => {
    const fake = createFake(sample)
    fake.change((s) => s.discussions.push(discussion(people.sam, 'A question', fake.position(spec, { new_line: 5 }))))
    const { page } = await launch(fake)
    await expect(page.getByLabel('Link to a merge request')).toBeFocused()
    await page.keyboard.type(link)
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('conversation')).toBeVisible()
    await page.locator('.files-tab').focus()
    await page.keyboard.press('Enter')
    await page.locator('.file', { hasText: 'spec.md' }).focus()
    await page.keyboard.press('Enter')
    await page.locator('.doc .row').first().waitFor()
    await page.keyboard.press('j')
    await expect(row(page, 'Delivery')).toBeFocused()
    await page.keyboard.press('n')
    await expect(row(page, 'at most 8 times')).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(page.getByRole('button', { name: 'Copy link to this comment' })).toBeFocused()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    await expect(page.getByRole('button', { name: 'Resolve', exact: true })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(row(page, 'at most 8 times')).toBeFocused()
    await page.keyboard.press('j')
    await page.keyboard.press('Shift+J')
    await page.keyboard.press('c')
    await page.keyboard.type('Two blocks')
    await page.keyboard.press('ControlOrMeta+Shift+Enter')
    await expect(page.locator('.thread')).toHaveCount(2)
    expect(notes(fake)[1].position.line_range).toMatchObject({ start: { new_line: 7 }, end: { new_line: 9 } })
    await page.keyboard.press('k')
    await expect(page.locator('.row:focus')).toHaveCount(1)
  })
})

test.describe('narrow window', () => {
  test('Narrow window: the file list gives the text its room, and Files and Hide bring it back and away', async () => {
    const { page, app } = await launch(createFake(sample, description), undefined, { CAIRN_WIDTH: '900' })
    const resize = (w: number) => app.evaluate(({ BrowserWindow }, w) => BrowserWindow.getAllWindows()[0].setContentSize(w, 900), w)
    const files = page.getByRole('button', { name: 'Files, 0 of 8 viewed' })
    await open(page)
    // The conversation has no list, so no button for it either.
    await expect(page.getByTestId('conversation')).toBeVisible()
    await expect(files).toHaveCount(0)
    await page.getByRole('button', { name: /^Start with/ }).click()
    await page.locator('.doc .row').first().waitFor()
    await expect(page.locator('.rail')).toHaveCount(0)
    // The page starts at the left edge of the window.
    expect((await page.locator('main').boundingBox())!.x).toBe(0)
    await picture(page, 'narrow-hidden')
    await files.click()
    await expect(page.locator('.rail .file[aria-current="page"]')).toBeFocused()
    await expect(files).toHaveCount(0)
    await picture(page, 'narrow-shown')
    await page.getByRole('button', { name: 'Hide', exact: true }).click()
    await expect(page.locator('.rail')).toHaveCount(0)
    await expect(files).toBeFocused()
    // A wide window shows the list again. The choice was for the narrow one.
    await resize(1440)
    await expect(page.locator('.rail')).toBeVisible()
    await expect(files).toHaveCount(0)
    await resize(1200)
    await expect(page.locator('.rail')).toHaveCount(0)
  })
})

test.describe('size', () => {
  for (const [name, files] of [
    ['a new file of 500 kB', { 'docs/large.md': { new: largeFile(500_000) } }],
    ['a file of 480 kB with one small change', { 'docs/large.md': { old: largeFile(480_000), new: largeFile(480_000, 'warn') } }],
  ] as const) {
    test(name, async () => {
      const { page } = await launch(createFake(files))
      await open(page)
      await page.getByTestId('conversation').waitFor()
      const time = await page.evaluate(async () => {
        const from = performance.now()
        document.querySelector<HTMLElement>('.files-tab')!.click()
        while (!document.querySelector('.doc .row')) await new Promise(requestAnimationFrame)
        await new Promise(requestAnimationFrame)
        return performance.now() - from
      })
      const step = await page.evaluate(async () => {
        const times: number[] = []
        for (let i = 0; i < 20; i++) {
          const from = performance.now()
          dispatchEvent(new KeyboardEvent('keydown', { key: 'j', bubbles: true }))
          await new Promise(requestAnimationFrame)
          times.push(performance.now() - from)
        }
        return Math.max(...times)
      })
      const typing = await page.evaluate(async () => {
        const from = performance.now()
        document.querySelector<HTMLElement>('.row[tabindex="0"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true }))
        while (!document.querySelector('textarea')) await new Promise(requestAnimationFrame)
        return performance.now() - from
      })
      console.log(`${name}: open ${Math.round(time)} ms, slowest step ${Math.round(step)} ms, open a field ${Math.round(typing)} ms`)
      expect(time).toBeLessThan(6000)
      if (name.includes('change')) {
        await page.getByRole('button', { name: 'Next change' }).click()
        await expect(row(page, 'warn the sender')).toBeInViewport()
        await expect(page.locator('.row:not(.same)')).toHaveCount(1)
      }
    })
  }
})

/** The line of these words in a text, as GitLab counts them. */
const lineOf = (text: string, words: string) => text.split('\n').findIndex((l) => l.includes(words)) + 1
const openSpec = async (name = 'pickup-points/spec.md', prepare?: (fake: Fake) => void) => {
  const fake = createFake(specChange, 'Please read `docs/RULES.md` first.', repository)
  prepare?.(fake)
  const run = await launch(fake)
  await open(run.page)
  if (name) await file(run.page, name)
  return { ...run, fake }
}
/** The requirement with this name, with everything below it up to the next one. */
const marks = (page: Page, kind: string) => page.locator(`.row.${kind} > .block`).allTextContents().then((all) => all.map((t) => t.replace(/\s+/g, ' ').trim()))

test.describe('Compare an OpenSpec change', () => {
  test('Modified requirement: only the words that differ from the current spec are marked', async () => {
    const { page } = await openSpec()
    await expect(row(page, 'Requirement: Time to pick up')).toHaveClass(/same/)
    const text = row(page, 'After that, the parcel goes back')
    await expect(text).toHaveClass(/changed/)
    await expect(row(page, 'sends it back to the sender')).toHaveClass(/same/)
    // A scenario that is left out of the new text.
    await expect(page.locator('.row.removed', { hasText: 'Removed: Scenario: The customer asks for more time' })).toBeVisible()
    await text.getByRole('button', { name: 'Show the old text' }).click({ position: { x: 2, y: 10 } })
    await expect(text.locator('del')).toHaveText('7')
    await expect(text.locator('ins')).toHaveText('14')
  })
  test('Removed requirement: the name is marked, and a click shows the current text', async () => {
    const { page } = await openSpec()
    const name = row(page, 'Requirement: Paper list')
    await expect(name).toHaveClass(/removed/)
    await expect(name.locator('h3')).toHaveCSS('text-decoration-line', 'line-through')
    await expect(page.getByText('print a list of all parcels')).toHaveCount(0)
    await name.getByRole('button', { name: 'Show the current text' }).click()
    await expect(row(page, 'print a list of all parcels')).toBeVisible()
    await expect(row(page, 'the shop calls the help desk')).toBeVisible()
    await name.getByRole('button', { name: 'Hide the current text' }).click()
    await expect(page.getByText('print a list of all parcels')).toHaveCount(0)
    await expect(row(page, 'Every shop has a screen now')).toHaveClass(/same/)
  })
  test('Renamed requirement: both names, and the text is compared under the old name', async () => {
    const { page } = await openSpec()
    await expect(row(page, 'FROM:')).toContainText('Show an ID')
    await expect(row(page, 'TO:')).toContainText('Check the name')
    await expect(row(page, 'Requirement: Check the name')).toContainText('Renamed. The old name is “Show an ID”.')
    const text = row(page, 'on an ID or on a phone')
    await expect(text).toHaveClass(/changed/)
    await text.getByRole('button', { name: 'Show the old text' }).click({ position: { x: 2, y: 10 } })
    await expect(text.locator('ins')).toHaveText('or on a phone')
    await expect(text.locator('del')).toHaveCount(0)
    await expect(row(page, 'the shop keeps the parcel')).toHaveClass(/same/)
  })
  test('Added requirement: it is marked as new, and nothing else is', async () => {
    const { page } = await openSpec()
    expect(await marks(page, 'new')).toEqual([
      'Requirement: Reminder',
      'The system SHALL send a second message 2 days before the parcel goes back.',
      'Scenario: Already picked up',
      'WHEN the customer has the parcel',
      'THEN the system sends no second message',
    ])
  })
  test('What it is compared with: the page names the file and the branch, also for an archived change', async () => {
    const { page, fake } = await openSpec()
    await expect(page.locator('.legend')).toContainText(`Compared with ${current} on main.`)
    await expect(page.locator('.legend')).not.toContainText('New file')
    fake.change((s) => (s.texts[sha('target')][current] = s.texts[sha('target')][current].replaceAll('7 days', '14 days')))
    await file(page, 'opening-hours/spec.md')
    await expect(page.locator('.legend')).toContainText('Was openspec/changes/opening-hours/specs/opening-hours/spec.md. Compared with openspec/specs/opening-hours/spec.md on main.')
    await expect(row(page, 'until 30 days ahead')).toHaveClass(/changed/)
  })
  test('No current spec: the text is shown, and the page says that nothing was found', async () => {
    const { page } = await openSpec()
    await expect(row(page, 'Requirement: Night locker')).toContainText('The current requirement was not found.')
    await expect(row(page, 'a code of 6 numbers')).toHaveClass(/same/)
    await file(page, 'night-lockers/spec.md')
    await expect(page.locator('.legend')).toContainText('There is no openspec/specs/night-lockers/spec.md on main yet.')
    await expect(row(page, 'turn on the light at night')).toHaveClass(/new/)
    await expect(row(page, 'Requirement: Old key')).toContainText('Removed. The current requirement was not found.')
    await expect(row(page, 'There is a code now')).toBeVisible()
  })
  test('Direct edit of a current spec: compared with its previous version', async () => {
    const { page } = await openSpec('returns/spec.md')
    await expect(page.locator('.legend')).not.toContainText('Compared with')
    expect(await marks(page, 'changed')).toEqual(['The label is free for 20 days.'])
  })
  test('when the current spec does not load, the page says so and can try again', async () => {
    const { page } = await openSpec(undefined, (fake) => fake.change((s) => (s.faults = [{ match: encodeURIComponent(current), times: 1, act: 'drop' }])))
    await expect(page.locator('.doc').getByRole('alert')).toContainText('did not load, so nothing is compared')
    await expect(page.locator('.row:not(.same)')).toHaveCount(0)
    await page.locator('.doc').getByRole('button', { name: 'Try again' }).click()
    await expect(row(page, 'for 14 days. After that')).toHaveClass(/changed/)
  })

  test('comments land on the lines of the changed file, also at a removed requirement and at its current text', async () => {
    const { page, fake } = await openSpec()
    const say = async (words: string, text: string) => {
      await row(page, words).locator('.block').click()
      await page.keyboard.press('c')
      await field(page).fill(text)
      await send(page)
      await expect(page.locator('.thread', { hasText: text })).toBeVisible()
    }
    await say('for 14 days. After that', 'one')
    await say('a second message 2 days before', 'two')
    await say('Requirement: Paper list', 'three')
    await row(page, 'Requirement: Paper list').getByRole('button', { name: 'Show the current text' }).click()
    await say('print a list of all parcels', 'four')
    await say('Removed: Scenario: The customer asks', 'five')
    const at = (words: string) => lineOf(deltaSpec, words)
    const list = at('### Requirement: Paper list')
    expect(notes(fake).map((n) => [n.body.split('\n').pop(), n.position.new_path, n.position.old_line ?? null, n.position.line_range?.start.new_line ?? n.position.new_line, n.position.new_line])).toEqual([
      ['one', delta, null, at('for 14 days. After'), at('the parcel goes back to the sender.')],
      ['two', delta, null, at('a second message 2 days'), at('a second message 2 days')],
      ['three', delta, null, list, list],
      ['four', delta, null, list, list],
      ['five', delta, null, at('### Requirement: Time to pick up'), at('### Requirement: Time to pick up')],
    ])
    // The words of the current spec go along, because GitLab does not show them there.
    expect(notes(fake)[3].body).toContain('> The system SHALL print a list of all parcels')
    expect(notes(fake)[4].body).toContain('> Scenario: The customer asks for more time')
    for (const text of ['three', 'four']) await expect(row(page, 'Requirement: Paper list').locator('.thread', { hasText: text })).toBeVisible()
  })
  test('selected words in the current text go along as quote', async () => {
    const { page, fake } = await openSpec()
    await row(page, 'Requirement: Paper list').getByRole('button', { name: 'Show the current text' }).click()
    await row(page, 'print a list of all parcels').locator('p').selectText()
    await page.keyboard.press('c')
    await field(page).fill('Who uses this?')
    await send(page)
    await expect(page.locator('.thread', { hasText: 'Who uses this?' })).toBeVisible()
    expect(notes(fake)[0]).toMatchObject({ body: expect.stringContaining('> The system SHALL print a list'), position: { new_line: lineOf(deltaSpec, '### Requirement: Paper list') } })
  })
  test('threads of GitLab stand at the right requirement, and old text of this file is not lost', async () => {
    const before = deltaSpec.replace('14 days', '10 days').replace('Every shop has a screen now', 'Nobody reads it')
    const fake = createFake({ ...specChange, [delta]: { old: before, new: deltaSpec } }, '', repository)
    fake.change((s) => s.discussions.push(
      discussion(people.sam, 'At the removed name', fake.position(delta, { new_line: lineOf(deltaSpec, '### Requirement: Paper list'), old_line: lineOf(before, '### Requirement: Paper list') })),
      discussion(people.sam, 'At the old reason', fake.position(delta, { old_line: lineOf(before, 'Nobody reads it') })),
    ))
    const { page } = await launch(fake)
    await open(page)
    await file(page, 'pickup-points/spec.md')
    await expect(row(page, 'Requirement: Paper list').locator('.thread')).toContainText('At the removed name')
    await expect(page.getByRole('region', { name: 'Comments without a place' })).toContainText('At the old reason')
    await expect(page.getByRole('region', { name: 'Comments without a place' })).toContainText('This page compares it with the current spec')
  })
  test('an archived change that only moved: the comment goes on the file and comes back at its requirement', async () => {
    const { page, fake } = await openSpec('opening-hours/spec.md')
    const name = row(page, 'Requirement: Sunday')
    await name.getByRole('button', { name: 'Show the current text' }).click()
    await row(page, 'hide shops that are closed').locator('.block').click()
    await page.keyboard.press('c')
    await field(page).fill('Still needed')
    await page.getByRole('button', { name: /^Send/ }).click()
    await expect(name.locator('.thread', { hasText: 'Still needed' })).toBeVisible()
    expect(notes(fake)[0]).toMatchObject({ body: expect.stringMatching(/^<!-- cairn:lines 8 -->/), position: { position_type: 'file', new_path: archived } })
  })
  test('with the keys: next change, show the current text, and comment', async () => {
    const { page } = await openSpec()
    await page.keyboard.press('n')
    await expect(page.locator('.row:focus')).toContainText('for 14 days. After that')
    for (let i = 0; i < 30 && !(await page.locator('.row:focus').textContent())!.includes('Paper list'); i++) await page.keyboard.press('j')
    await page.keyboard.press('o')
    await expect(row(page, 'print a list of all parcels')).toBeVisible()
    await page.keyboard.press('j')
    await expect(page.locator('.row:focus')).toContainText('print a list of all parcels')
    await expect(page.locator('.row:focus')).toHaveAccessibleName('Block of the current spec')
  })
})

test.describe('Follow paths', () => {
  const words = (page: Page, text: string) => page.locator('.block a.path-link', { hasText: text })

  test('Path between backticks: the file opens in cairn, also when it is not changed', async () => {
    const { page, app, fake } = await openSpec('proposal.md')
    await words(page, 'docs/RULES.md').click()
    await expect(page.locator('.path')).toHaveText('docs/RULES.md')
    await expect(page.locator('.doc')).toContainText('This page is about the shops.')
    await page.keyboard.press('b')
    await words(page, 'src/pickup/reminder.ts:2').click()
    await expect(page.locator('.doc')).toContainText('export const reminder = 2')
    await page.keyboard.press('b')
    // Beside the text, and a file of the merge request itself.
    await words(page, 'specs/pickup-points/spec.md').last().click()
    await expect(page.locator('.path')).toHaveText(delta)
    await page.keyboard.press('b')
    for (const text of ['and/or', 'docs/nothing.md', '14 days']) {
      await expect(page.locator('.block code', { hasText: text })).toBeVisible()
      await expect(words(page, text)).toHaveCount(0)
    }
    expect(await outside(app)).toEqual([])
    const listings = fake.log().filter((l) => l.path.includes('/tree')).map((l) => l.path)
    expect(new Set(listings).size).toBe(listings.length)
  })
  test('a link to a missing file is only text, and a link to a folder opens in GitLab', async () => {
    const { page, app } = await openSpec('proposal.md')
    await app.evaluate(({ shell }) => ((shell as any).openExternal = async (url: string) => ((globalThis as any).opened = url)))
    await expect(page.locator('span[title="openspec/changes/gone.md is not in the repository"]')).toHaveText('page that is gone')
    await page.getByRole('link', { name: 'folder with specs' }).click()
    await expect.poll(() => app.evaluate(() => (globalThis as any).opened)).toBe(`https://gitlab.com/parcels/api/-/tree/${sha('head')}/openspec/specs`)
  })
  test('File that is not changed: it says so, has no bars, is not counted and takes no comment', async () => {
    const { page, fake } = await openSpec('proposal.md')
    const count = await page.locator('.file').count()
    await words(page, 'docs/RULES.md').click()
    await expect(page.locator('.sheet-head')).toContainText('Not changed')
    await expect(page.locator('.legend')).toContainText('does not change this file')
    await expect(page.locator('.row .bar')).toHaveCount(0)
    await expect(page.locator('.file')).toHaveCount(count)
    await expect(page.locator('.file[aria-current]')).toHaveCount(0)
    await expect(page.getByRole('navigation', { name: 'Parts of this merge request' })).toContainText(`Files ${count}`)
    await row(page, 'Rule 2:').hover()
    await expect(page.locator('.adder')).toBeHidden()
    await row(page, 'Rule 2:').locator('.block').click()
    await page.keyboard.press('c')
    await expect(page.getByText('GitLab takes no comments on the lines of a file that is not changed')).toBeVisible()
    await expect(field(page)).toHaveCount(0)
    expect(fake.writes()).toEqual([])
  })
  test('Link to a website: it opens in the browser, not in cairn', async () => {
    const { page, app } = await openSpec('proposal.md')
    await app.evaluate(({ shell }) => ((shell as any).openExternal = async (url: string) => ((globalThis as any).opened = url)))
    await page.getByRole('link', { name: 'a website' }).click()
    await expect.poll(() => app.evaluate(() => (globalThis as any).opened)).toBe('https://docs.example.net/pickup')
    await expect(page.locator('.path')).toHaveText(`${change}/proposal.md`)
  })
  test('Go back: the previous file opens at the same position', async () => {
    const { page } = await openSpec('proposal.md')
    await page.getByRole('link', { name: 'rules of the shops' }).hover()
    await page.mouse.wheel(0, -120)
    await page.waitForTimeout(500)
    const before = await height(page, 'In week 24')
    await page.getByRole('link', { name: 'rules of the shops' }).click()
    await expect(page.getByRole('heading', { name: 'The shop', exact: true })).toBeInViewport()
    await words(page, 'docs/HELP.md').click()
    await expect(page.locator('.doc')).toContainText('Call the help desk.')
    await page.getByRole('button', { name: 'Back to RULES.md' }).click()
    await expect(row(page, 'A shop checks every parcel')).toBeInViewport()
    await page.getByRole('button', { name: 'Back to proposal.md' }).click()
    await expect.poll(async () => Math.abs((await height(page, 'In week 24')) - before)).toBeLessThan(2)
    await expect(page.getByRole('button', { name: /Back to/ })).toHaveCount(0)
  })
  test('back to the conversation, and a restart returns to a file that is not changed', async () => {
    const { page, fake, app, at } = await openSpec('')
    await page.getByTestId('conversation').getByRole('link', { name: 'docs/RULES.md' }).click()
    await page.getByRole('button', { name: 'Back to the conversation' }).click()
    await page.getByTestId('conversation').getByRole('link', { name: 'docs/RULES.md' }).click()
    await expect(row(page, 'Rule 1:')).toBeVisible()
    await close(app)
    const again = await launch(fake, at)
    await again.page.getByRole('button', { name: /Send failed parcels again/ }).click()
    await expect(again.page.locator('.path')).toHaveText('docs/RULES.md')
    await expect(row(again.page, 'Rule 1:')).toBeVisible()
  })
  test('a file that is not text says so', async () => {
    const { page } = await openSpec('', (fake) => fake.change((s) => (s.mr.description = 'See `docs/film.mp4`.')))
    await page.getByRole('link', { name: 'docs/film.mp4' }).click()
    await expect(page.locator('.doc')).toContainText('cairn cannot show this kind of file')
  })
})

test('Untrusted content in the description, comment, page and diagram stays inert', async () => {
  const attack = '<script>document.title="changed"</script> [local](file:///invented.txt) ![spy](https://pictures.example.net/spy.png)'
  const diagram = '\n\n```mermaid\nflowchart LR\n  A["<img src=x onerror=document.title=1>"] --> B\n```\n'
  const fake = createFake({ 'unsafe.md': { new: attack + diagram } }, attack)
  fake.change((state) => state.discussions.push(discussion(people.sam, attack)))
  const { page, app } = await launch(fake)
  await open(page)
  // The words behind the script are there. The script itself shows nothing in a description or a comment, and is text in a file.
  await expect(page.locator('.thread')).toContainText('[local](file:///invented.txt)')
  await expect(page.getByTestId('conversation')).not.toContainText(/document\.title|<script|<!--/)
  await expect(page.getByRole('link', { name: 'local' })).toHaveCount(0)
  await file(page, 'unsafe.md')
  await expect(page.locator('.doc')).toContainText('document.title')
  await expect(page.getByAltText(/^Diagram/)).toBeVisible()
  await expect(page.getByRole('link', { name: 'local' })).toHaveCount(0)
  expect(await page.title()).toBe('cairn')
  expect(await outside(app)).toEqual([])
  expect(fake.writes()).toEqual([])
})
