/**
 * The waits of the user, small and at the heaviest, with invented data and a GitLab that needs 100 ms for each request.
 * `./check` runs it a few times and holds every median to its limit. `npm run measure` runs it 15 times or more and prints a table.
 */
import { expect, type Page } from '@playwright/test'
import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { DatabaseSync } from 'node:sqlite'
import { cpus } from 'node:os'
import { join } from 'node:path'
import { close, launchOptions, newFolder, oauthOf, signIn, start, test } from './app'
import { at, createFake, discussion, link, other, people, sha, type Fake } from './fake-gitlab'
import { afterTenCommits, heavy, small } from './load'
import { frameRate, load as computerLoad, measuring, memory, numbers, runs, scroll, tools } from './speed'
import { setup, openNow } from './main-setup'
import { hostileDescriptions, hostileTags, largeTexts, longText, manyBlocks, manyFiles, manyParts, oddMarkdown, orderFiles, typing } from './rule-load'
import { frontMatterRows, parseTree, plainText, readDocument } from '../src/shared/blocks'
import { withoutCommands } from '../src/shared/body'
import { compareBlocks } from '../src/shared/compare'
import { changesFromTexts } from '../src/shared/lines'
import { isDelta } from '../src/shared/openspec'
import { readLog } from '../src/shared/pipelines'
import { rank } from '../src/shared/rank'
import { readingOrder, reasonsFor, withoutCairnBlock } from '../src/shared/reading-order'

const title = /Send failed parcels again/
type Row = { what: string; load: string; limit: number; guard: number; unit: string; computer: number; fps: number } & ReturnType<typeof numbers>
const rows: Row[] = []
/**
 * GitHub's Mac is a virtual one with 3 processors, and the same code can be clearly slower there from one run to the next (compared on
 * 2026-12-22, see design.md). There a time may take three times its guard, which still catches a wait that comes back. Counts and memory
 * have the same guard everywhere. Scrolling is printed there but not held: the code from before these limits does not reach them either.
 */
const githubMac = !!process.env.GITHUB_ACTIONS && process.platform === 'darwin'
/** The frame rate of the window that is measured now. */
let fps = 0
const ready = async (page: Page) => {
  await tools(page)
  fps = await frameRate(page)
  expect(fps, 'The window is not drawn at a normal speed, so its numbers are wrong').toBeGreaterThan(githubMac ? 20 : 40)
}
/** A check on a Mac keeps the window hidden, which macOS still draws. To measure frames, it is on the screen. On Linux `start` shows it on a screen that nobody sees. */
const onScreen = { shown: measuring && process.platform !== 'linux' }
/**
 * `limit` is the promise, and `npm run measure` compares with it. `guard` is what `./check` holds: a check runs on any computer, also a busy
 * one, so a short time may take twice as long. A promise that cairn does not keep yet has its own guard, just above the best number.
 * Measuring never stops at a guard, so the table is complete.
 */
function hold(load: string, what: string, all: number[], limit: number, unit = 'ms', guard = unit === 'ms' && limit <= 100 ? limit * 2 : limit, held = !measuring) {
  const row = { what, load, limit, guard, unit, computer: computerLoad(), fps, ...numbers(all) }
  rows.push(row)
  console.log(`${load} · ${what}: ${row.median.toFixed(1)} median, ${row.high.toFixed(1)} 95%, ${row.slowest.toFixed(1)} slowest ${unit}, ${row.runs} runs, limit ${limit}, guard ${guard}, load ${row.computer}, ${fps} fps`)
  if (held) expect.soft(row.median, `${load}: ${what}`).toBeLessThanOrEqual(githubMac && unit === 'ms' ? guard * 3 : guard)
}
const holdsScroll = !measuring && !githubMac
/** `gaps`: from frame to frame, never less than the screen can show. `work`: what the window itself did for a frame, on any screen. */
function smooth(load: string, what: string, { gaps, work, blocked }: Awaited<ReturnType<typeof scroll>>, pause = 100) {
  hold(load, `${what}: time per frame`, gaps, frameLimit, 'ms', undefined, holdsScroll)
  hold(load, `${what}: work per frame`, work, 8.3, 'ms', 12.5, holdsScroll)
  hold(load, `${what}: the longest pause`, [blocked], 50, 'ms', pause, holdsScroll)
}
test.afterAll(() => {
  if (!measuring) return
  mkdirSync('out/measure', { recursive: true })
  const name = process.env.CAIRN_MEASURE === '1' ? 'measure' : process.env.CAIRN_MEASURE!
  writeFileSync(join('out/measure', `${name}-${rows[0]?.load}-${Date.now()}.json`), JSON.stringify({ computer: `${cpus()[0].model} ×${cpus().length}, ${process.platform}`, rows }, null, 2))
})

const open = async (page: Page, address = link) => {
  await page.evaluate((address) => {
    const w = window as any
    const field = document.querySelector<HTMLInputElement>('#link')!
    w.type(field, address)
  }, address)
  await page.getByRole('button', { name: 'Open', exact: true }).waitFor()
}
const home = async (page: Page) => {
  await page.getByRole('button', { name: 'Merge requests', exact: true }).click()
  await page.locator('#link').waitFor()
}
const settled = async (fake: Fake) => {
  for (let before = -1, now = 0; before !== now; now = fake.log().length) {
    before = fake.log().length
    await new Promise((done) => setTimeout(done, 700))
  }
}
/** On a screen of 120 Hz, a frame has 8.3 ms. A screen of 60 Hz cannot show more than one per 16.7 ms. */
const frameLimit = Number(process.env.CAIRN_FRAME ?? 17)
const startLimit = Number(process.env.CAIRN_START ?? 1000)
const loads: [string, () => Fake][] = [['small', small], ['heavy', heavy]]
for (const [load, make] of loads) {
  const big = load === 'heavy'
  test.describe(`${load} merge request`, () => {
    test.setTimeout(measuring ? 1_800_000 : 240_000)

    test(`${load}: start, the first list and the last list after a restart`, async () => {
      const fake = make()
      const folder = newFolder()
      const first = await start(folder, fake, {}, onScreen)
      await first.page.locator('.mr-row').first().waitFor()
      await settled(fake)
      fps = await frameRate(first.page)
      const listed = await first.page.locator('.mr-row').count()
      const statuses = await first.page.locator('.mr-status').evaluateAll((all) => all.filter((e) => e.textContent!.trim()).length)
      await close(first.app)
      const oauth = await oauthOf(fake)
      const electron = createRequire(import.meta.url)('electron') as unknown as string
      const launch = async () => {
        const { args, env } = launchOptions(folder, fake, oauth, { CAIRN_PROBE_ROWS: String(listed), CAIRN_PROBE_STATUSES: String(statuses) }, onScreen)
        const before = fake.log().length
        const from = Date.now()
        const child = spawn(electron, ['-r', join(import.meta.dirname, 'start-probe.cjs'), ...args], { env, stdio: ['ignore', 'pipe', 'ignore'] })
        let text = ''
        child.stdout.on('data', (part) => (text += part))
        await new Promise((done) => child.once('exit', done))
        const found = JSON.parse(/^cairn-start (.*)$/m.exec(text)?.[1] ?? '{}')
        if (!found.confirmed) throw new Error(`The start said nothing useful: ${text}`)
        const after = (at: number) => Math.max(0, at - found.screen)
        // Until the statuses are there. What cairn reads ahead comes later.
        const asked = fake.log().slice(before).filter((l) => l.at <= Math.max(found.statuses, found.confirmed)).length
        return { screen: found.screen - from, rows: after(found.rows), list: after(found.list), statuses: after(found.statuses), confirmed: after(found.confirmed), asked }
      }
      const forget = () => {
        // As a first start with a login: nothing stored. An older cairn has no such row.
        const db = new DatabaseSync(join(folder, 'cairn.db'))
        db.exec("DELETE FROM setting WHERE name = 'overview'")
        db.close()
      }
      const [again, fresh]: [Awaited<ReturnType<typeof launch>>[], Awaited<ReturnType<typeof launch>>[]] = [[], []]
      for (let i = 0; i < runs; i++) {
        again.push(await launch())
        forget()
        fresh.push(await launch())
      }
      hold(load, 'start: from the click until the start screen', again.map((x) => x.screen), startLimit)
      hold(load, 'list after a restart: the rows, after the start screen', again.map((x) => x.rows), 50)
      hold(load, 'list after a restart: all rows', again.map((x) => x.list), 50)
      hold(load, 'list after a restart: all statuses', again.map((x) => x.statuses), 50)
      hold(load, 'list after a restart: GitLab confirmed it', again.map((x) => x.confirmed), big ? 700 : 500)
      hold(load, 'list after a restart: requests', again.map((x) => x.asked), 10, 'requests')
      hold(load, 'very first list: the first rows, after the start screen', fresh.map((x) => x.rows), big ? 500 : 400)
      hold(load, 'very first list: all rows', fresh.map((x) => x.list), big ? 700 : 500)
      hold(load, 'very first list: all statuses', fresh.map((x) => x.statuses), big ? 700 : 500)
      hold(load, 'very first list: requests', fresh.map((x) => x.asked), 10, 'requests')
    })

    test(`${load}: the first pick of another account after a start`, async () => {
      const fake = make()
      // The other account has a list that is just as long. Only the name of the first one differs.
      fake.change((s) => {
        for (const { reviewers } of s.others ?? []) reviewers.push({ user: people.home, state: 'unreviewed' })
        s.reviewers.push({ user: people.home, state: 'unreviewed' })
      })
      const folder = newFolder()
      const first = await start(folder, fake, {}, onScreen)
      const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
      const pick = (page: Page, name: string) => page.evaluate(async (name) => {
        const w = window as any
        document.querySelector<HTMLElement>('button.account-name')!.click()
        const row = [...document.querySelectorAll<HTMLElement>('.account-menu button')].find((b) => b.querySelector('.cut')!.textContent === name)!
        return w.timed(() => row.click(), () => document.querySelector('.band .account-name .cut')!.textContent === name && document.querySelector('.mr-row'))
      }, name) as Promise<number>
      await button(first.page, 'Settings').click()
      await button(first.page, 'Add another account').click()
      first.oauth.browser = people.home
      await signIn(first, button(first.page, 'Open in the browser'))
      await button(first.page, 'Merge requests').click()
      await tools(first.page)
      for (const name of ['@robin-home', '@robin']) {
        await first.page.locator('button.account-name').waitFor()
        await pick(first.page, name)
        await first.page.locator('.mr-row').first().waitFor()
        await settled(fake)
      }
      await close(first.app)
      const [once, again, used]: number[][] = [[], [], []]
      for (let i = 0; i < runs; i++) {
        const { app, page } = await start(folder, fake, {}, onScreen)
        await ready(page)
        await page.locator('button.account-name').waitFor()
        await page.locator('.mr-row').first().waitFor()
        await settled(fake)
        once.push(await pick(page, '@robin-home'))
        await settled(fake)
        again.push(await pick(page, '@robin'))
        await settled(fake)
        used.push(await memory(app))
        await close(app)
      }
      hold(load, 'pick another account: its stored list, the first time', once, 50)
      hold(load, 'pick another account: its list, after that', again, 50)
      hold(load, 'memory with the lists of two accounts', used, 500, 'MB')
    })

    test(`${load}: the overview, the first visit and coming back`, async () => {
      const fake = make()
      const { page, oauth } = await start(newFolder(), fake, {}, onScreen)
      await ready(page)
      await page.locator('.mr-row').first().waitFor()
      await settled(fake)
      // The row that is asked last gets another title and another status, so the screen shows when both are there.
      let turn = 0
      const change = () => {
        turn++
        fake.change((s) => {
          const mr = big ? s.others!.filter((x) => x.mr.author.id === people.robin.id).at(-1)!.mr : s.mr
          mr.title = `${big ? 'Count parcels' : 'Send failed parcels again'}, turn ${turn}`
          mr.head_pipeline = { id: 1, status: turn % 2 ? 'failed' : 'running' }
          mr.detailed_merge_status = 'ci_must_pass'
        })
        return [`turn ${turn}`, turn % 2 ? 'Pipeline failed' : 'Pipeline running']
      }
      const listTime = (selector: string, words: string[]) => page.evaluate(async ([selector, title, status]) => {
        const w = window as any
        const row = () => [...document.querySelectorAll('.mr-row')].find((r) => r.textContent!.includes(title))
        const from = performance.now()
        await w.timed(() => [...document.querySelectorAll<HTMLElement>(selector)].find((b) => !(b as HTMLButtonElement).disabled && /Refresh|Merge requests/.test(b.textContent!))!.click(), () => document.querySelector('.mr-row'))
        const rows = performance.now() - from
        await w.timed(() => {}, row)
        const list = performance.now() - from
        await w.timed(() => {}, () => row()?.querySelector('.mr-status')?.textContent!.includes(status))
        return [rows, list, performance.now() - from]
      }, [selector, ...words] as const)
      const refreshed: number[][] = []
      for (let i = 0; i < runs; i++) {
        const words = change()
        const before = fake.log().length
        const times = await listTime('.status-bar button', words)
        refreshed.push([...times, fake.log().length - before])
        await settled(fake)
      }
      hold(load, 'Refresh of the list: all rows', refreshed.map((r) => r[1]), big ? 700 : 500)
      hold(load, 'Refresh of the list: all statuses', refreshed.map((r) => r[2]), big ? 700 : 500)
      hold(load, 'Refresh of the list: requests', refreshed.map((r) => r[3]), 10, 'requests')

      const visit = (page: Page) => page.evaluate(() => (window as any).timed(
        () => document.querySelector<HTMLElement>('.home-search .band-line')!.click(),
        () => document.querySelector('[data-testid="conversation"] .description .text'),
      ) as Promise<number>)
      // From the top of the overview.
      await open(page)
      hold(load, 'first visit: from the top of the overview', [await visit(page)], 50, 'ms', 150)
      await settled(fake)
      const again: number[] = []
      const before: number[] = []
      const back: number[][] = []
      for (let i = 0; i < runs; i++) {
        const words = change()
        const asked = fake.log().length
        back.push([...(await listTime('.band-back', words)), fake.log().length - asked])
        await page.locator('.recently button').first().waitFor()
        await settled(fake)
        const log = fake.log().length
        again.push(await page.evaluate(() => (window as any).timed(
          () => document.querySelector<HTMLElement>('.recently button')!.click(),
          () => document.querySelector('[data-testid="conversation"] .description .text'),
        )))
        // The text is there. What cairn asks for it comes after a wait of 100 ms each.
        before.push(again[i] < 100 ? 0 : fake.log().length - log)
        await settled(fake)
      }
      hold(load, 'back from a review: the first rows', back.map((r) => r[0]), 50)
      hold(load, 'back from a review: all rows, checked', back.map((r) => r[1]), big ? 700 : 500)
      hold(load, 'back from a review: all statuses, checked', back.map((r) => r[2]), big ? 700 : 500)
      hold(load, 'back from a review: requests', back.map((r) => r[3]), 10, 'requests')
      hold(load, 'open a stored merge request again', again, 50, 'ms', 150)
      hold(load, 'open a stored merge request again: requests before the text', before, 0, 'requests')
      expect.soft(oauth.most, 'requests at once').toBeLessThanOrEqual(6)

      await home(page)
      await page.locator('.mr-row').first().waitFor()
      await settled(fake)
      const used = await page.evaluate(async (runs) => {
        const w = window as any
        const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))
        const all: Record<string, number[]> = { search: [], filter: [], fold: [] }
        const press = (selector: string, words: string) => [...document.querySelectorAll<HTMLElement>(selector)].find((b) => b.textContent!.includes(words))!.click()
        for (let i = 0; i < runs; i++) {
          for (const words of ['s', 'sh', 'she', '']) all.search.push(await w.work(() => w.type(document.querySelector('#link'), words))), await wait(30)
          for (const name of ['Blocked', 'Blocked', 'Mine', 'All']) all.filter.push(await w.work(() => press('.list-filters button', name))), await wait(30)
          for (let n = 0; n < 2; n++) all.fold.push(await w.work(() => document.querySelector<HTMLElement>('.mr-group summary')!.click())), await wait(30)
        }
        return all
      }, runs)
      hold(load, 'use the list: search', used.search, 16)
      hold(load, 'use the list: filter', used.filter, 16)
      hold(load, 'use the list: fold', used.fold, 16)
      if (big) smooth(load, 'scroll the list', await scroll(page, 60, 60))
    })

    test(`${load}: a first visit by link, and after a restart`, async () => {
      const cold: number[] = []
      const stored: number[] = []
      for (let i = 0; i < Math.max(1, measuring ? runs : 1); i++) {
        const fake = make()
        // Not in the overview, so nothing is fetched ahead.
        fake.change((s) => void (s.reviewers = []))
        const folder = newFolder()
        const run = await start(folder, fake, {}, onScreen)
        await ready(run.page)
        await settled(fake)
        await open(run.page)
        const visit = (page: Page) => page.evaluate(() => (window as any).timed(
          () => (document.querySelector<HTMLElement>('.home-search .band-line') ?? document.querySelector<HTMLElement>('.recently button'))!.click(),
          () => document.querySelector('[data-testid="conversation"] .description .text'),
        ) as Promise<number>)
        cold.push(await visit(run.page))
        await settled(fake)
        await close(run.app)
        const next = await start(folder, fake, {}, onScreen)
        await ready(next.page)
        await next.page.locator('.recently button').waitFor()
        await settled(fake)
        stored.push(await visit(next.page))
        await settled(fake)
        await close(next.app)
      }
      hold(load, 'first visit by link', cold, big ? 650 : 550)
      hold(load, 'open a stored merge request after a restart', stored, 50, 'ms', 150)
    })

    test(`${load}: files, the list and one new comment`, async () => {
      const fake = make()
      const { page } = await start(newFolder(), fake, {}, onScreen)
      await ready(page)
      await page.evaluate(() => {
        // A file is there when its own text is, and not only its name.
        ;(window as any).fileName = () => document.querySelector('.sheet-head .path')?.getAttribute('title')
        ;(window as any).fileReady = () => !document.querySelector('[data-not-searched="The file is loading."]')
          && !!(document.querySelector('.doc .row, .state-card') ?? document.querySelector('diffs-container')?.shadowRoot?.querySelector('[data-line]'))
      })
      await open(page)
      await page.locator('.home-search .band-line').click()
      await page.getByTestId('conversation').waitFor()
      await settled(fake)
      await page.locator('.files-tab').click()
      await page.waitForFunction(() => (window as any).fileReady())
      await settled(fake)
      const next: number[] = []
      for (let i = 0; i < (big ? Math.max(runs, 6) : 4); i++) {
        next.push(await page.evaluate(() => {
          const w = window as any
          const path = w.fileName()
          return w.timed(
            () => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', bubbles: true })),
            () => w.fileName() !== path && w.fileReady(),
          )
        }))
        await page.waitForTimeout(700)
      }
      hold(load, 'the next file in the reading order', next, 50)

      const click = (selector: string, words: string) => page.evaluate(([selector, words]) => (window as any).work(
        () => [...document.querySelectorAll<HTMLElement>(selector)].find((b) => b.textContent!.includes(words))!.click(),
      ) as Promise<number>, [selector, words])
      const tree: number[] = []
      const viewed: number[] = []
      for (let i = 0; i < runs; i++) {
        // After the last file, the conversation is there, and it has no file list.
        if (!(await page.locator('.sheet-head').count())) await page.locator('.files-tab').click()
        await page.locator('.sheet-head .btn-primary, .sheet-head .viewed-label').first().waitFor()
        tree.push(await click('.rail-head .seg button', 'File tree'))
        await page.waitForTimeout(100)
        tree.push(await click('.rail-head .seg button', 'Reading order'))
        await page.waitForTimeout(100)
        viewed.push(await page.evaluate(() => (window as any).work(() => {
          const b = document.querySelector<HTMLElement>('.sheet-head .viewed-label')
          if (b) b.click()
          else document.querySelector<HTMLElement>('.sheet-head .btn-primary')!.click()
        })))
        await page.waitForTimeout(300)
      }
      hold(load, 'file list: switch between tree and reading order', tree, 50)
      hold(load, 'file list: mark as viewed, or not', viewed, 50)

      await page.waitForTimeout(5000)
      await settled(fake)
      const asked = fake.log().length
      fake.change((s) => s.discussions.push(discussion(people.sam, 'One new comment')))
      await page.evaluate(() => dispatchEvent(new Event('focus')))
      await expect.poll(() => fake.log().slice(asked).some((l) => l.path.includes('/discussions'))).toBe(true)
      await settled(fake)
      hold(load, 'one new comment: requests for files', [fake.log().slice(asked).filter((l) => /\/diffs|\/raw/.test(l.path)).length], 0, 'requests')
    })

    test(`${load}: the conversation, typing and resolving`, async () => {
      const fake = make()
      const { page, app } = await start(newFolder(), fake, {}, onScreen)
      await ready(page)
      await open(page)
      await page.locator('.home-search .band-line').click()
      await page.getByTestId('conversation').waitFor()
      await settled(fake)
      const shown: number[] = []
      const blocked: number[] = []
      for (let i = 0; i < runs; i++) {
        await page.locator('.commits-tab').click()
        await page.waitForTimeout(300)
        const found = await page.evaluate(async () => {
          const w = window as any
          const stop = w.blocked()
          const time = await w.timed(() => document.querySelector<HTMLElement>('.tabs .tab')!.click(), () => document.querySelector('[data-testid="conversation"] .thread .text'))
          await new Promise((done) => setTimeout(done, 500))
          return [time, stop()]
        })
        shown.push(found[0])
        blocked.push(found[1])
      }
      hold(load, 'conversation: readable', shown, 100)
      hold(load, 'conversation: the longest pause while it opens', blocked, 50)

      const steps = await page.evaluate(async (runs) => {
        const w = window as any
        const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))
        const begin: number[] = []
        const typed: number[] = []
        const card = () => [...document.querySelectorAll<HTMLElement>('.thread')].find((t) => [...t.querySelectorAll('button')].some((b) => b.textContent === 'Answer'))!
        card().scrollIntoView({ block: 'center' })
        await wait(300)
        const own = card()
        begin.push(await w.work(() => [...own.querySelectorAll('button')].find((b) => b.textContent === 'Answer')!.click()))
        await wait(300)
        const field = () => own.querySelector<HTMLTextAreaElement>('.composer textarea')!
        for (let i = 0; i < runs * 5; i++) {
          typed.push(await w.work(() => w.type(field(), 'It waits for the courier, and that is on purpose. '.repeat(3).slice(0, i + 1))))
          await wait(30)
        }
        for (let i = 1; i < runs; i++) {
          w.type(field(), '')
          await wait(50)
          ;[...own.querySelectorAll('button')].find((b) => b.textContent === 'Cancel')!.click()
          await wait(100)
          begin.push(await w.work(() => [...own.querySelectorAll('button')].find((b) => b.textContent === 'Answer')!.click()))
          await wait(100)
        }
        return { begin, typed }
      }, runs)
      hold(load, 'type one letter in an answer', steps.typed, 16)
      hold(load, 'open an answer field', steps.begin, 16)

      // How long the window is busy with the answer of GitLab. The waiting for GitLab itself does not count.
      const resolved = await page.evaluate(async (runs) => {
        const w = window as any
        const all: number[] = []
        const cards = [...document.querySelectorAll<HTMLElement>('.thread')].filter((t) => [...t.querySelectorAll('button')].some((b) => b.textContent === 'Resolve')).slice(1, 2)
        const own = cards[0]
        const button = (name: string) => [...own.querySelectorAll('button')].find((b) => b.textContent === name)
        for (let i = 0; i < runs; i++) {
          for (const [name, next] of [['Resolve', 'Reopen'], ['Reopen', 'Resolve']]) {
            if (!button(name)) own.querySelector<HTMLElement>('.one-line')?.click()
            await new Promise((done) => setTimeout(done, 150))
            const stop = w.blocked()
            await w.timed(() => button(name)!.click(), () => own.getAttribute('aria-label')!.startsWith(next === 'Reopen' ? 'Resolved' : 'Thread'))
            await new Promise((done) => setTimeout(done, 200))
            all.push(stop())
          }
        }
        return all
      }, runs)
      hold(load, 'resolve or reopen: the longest pause of the window', resolved, 16)
      await page.evaluate(() => void (document.querySelector('.page')!.scrollTop = 0))
      // 40 ms for the heavy one: with a CSS rule that styles the whole page for every new card (`* + *`), it stops for 54 ms. Now 22.
      smooth(load, 'scroll the conversation', await scroll(page, 400, big ? 200 : 30), big ? 40 : 100)
      hold(load, 'memory after the conversation', [await memory(app)], 500, 'MB', 600)
    })

    test(`${load}: search anything`, async () => {
      const fake = make()
      const { page } = await start(newFolder(), fake, {}, onScreen)
      await ready(page)
      await page.locator('.mr-row').first().waitFor()
      await settled(fake)
      await page.evaluate(() => {
        const w = window as any
        const mac = navigator.platform.startsWith('Mac')
        w.field = () => document.querySelector<HTMLInputElement>('.search-anything [role="combobox"]')!
        w.key = (key: string, on: EventTarget = document.activeElement!) => on.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, composed: true }))
        w.openSearch = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: mac, ctrlKey: !mac, bubbles: true, cancelable: true }))
        w.isOpen = () => document.querySelector<HTMLDialogElement>('.search-anything')!.open && document.activeElement === w.field()
        /** All files are searched, and the answer belongs to the words in the field. */
        w.searched = () => {
          const text = document.querySelector('.sa-progress')?.textContent
          if (text === undefined) return false
          const [, searched, files] = /Searched (\d+) of (\d+)/.exec(text) ?? []
          return !files || Number(searched) + Number(/(\d+) files? not searched/.exec(text)?.[1] ?? 0) >= Number(files)
        }
      })
      /** Opens and closes it a few times on this page. */
      const opens = (n: number) => page.evaluate(async (n) => {
        const w = window as any
        const [open, close]: [number[], number[]] = [[], []]
        for (let i = 0; i < n; i++) {
          open.push(await w.timed(() => w.openSearch(), () => w.isOpen()))
          await new Promise((done) => setTimeout(done, 200))
          close.push(await w.work(() => w.key('Escape', w.field())))
          await new Promise((done) => setTimeout(done, 200))
        }
        return { open, close }
      }, n)
      hold(load, 'Cmd+K on the start screen: ready to type', (await opens(runs)).open, 50)
      await open(page)
      await page.locator('.home-search .band-line').click()
      await page.getByTestId('conversation').waitFor()
      await settled(fake)
      const review = await opens(runs)
      hold(load, 'Cmd+K in a review: ready to type', review.open, 50, 'ms', 75)
      hold(load, 'Cmd+K: close the window', review.close, 16, 'ms', 50)

      // The first search reads the files. The limit is only for a few requests at once and for the first result.
      const asked = fake.log().length
      const first = await page.evaluate(async () => {
        const w = window as any
        await w.timed(() => w.openSearch(), () => w.isOpen())
        const from = performance.now()
        const stop = w.blocked()
        await w.timed(() => w.type(w.field(), 'retry'), () => document.querySelector('.sa-line'))
        const line = performance.now() - from
        await w.timed(() => {}, w.searched, 300_000)
        return [line, performance.now() - from, stop()]
      })
      hold(load, 'first text search: the first line', [first[0]], 300)
      hold(load, 'first text search: all files', [first[1]], 760)
      // A question for many files counts as a request, as a file that is asked alone does.
      hold(load, 'first text search: requests', [fake.log().slice(asked).filter((l) => l.path.includes('/raw?') || l.path.startsWith('graphql?')).length], 6, 'requests')
      hold(load, 'first text search: the longest pause of the window', [first[2]], 50)
      await settled(fake)

      const typed = await page.evaluate(async (runs) => {
        const w = window as any
        const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))
        const letters: number[] = []
        const pauses: number[] = []
        const words: Record<string, number[]> = {}
        for (let i = 0; i < runs; i++) {
          w.type(w.field(), '')
          await wait(200)
          const stop = w.blocked()
          for (const text of ['r', 'ru', 'run', 'run 1', 'run 12']) letters.push(await w.work(() => w.type(w.field(), text))), await wait(40)
          await wait(400)
          pauses.push(stop())
          for (const [name, text] of [['a word in every line', 'parcel'], ['a rare word', 'retry(25'], ['one letter', 'e']] as const) {
            w.type(w.field(), '')
            await wait(150)
            ;(words[name] ??= []).push(await w.timed(() => w.type(w.field(), text), w.searched))
            await wait(150)
          }
        }
        return { letters, pauses, words }
      }, runs)
      hold(load, 'Cmd+K, each key: actions, merge requests and files', typed.letters, 16)
      hold(load, 'Cmd+K, typing: the longest pause of the window', typed.pauses, 50)
      for (const [name, all] of Object.entries(typed.words)) hold(load, `Cmd+K, text results: ${name}`, all as number[], 100)

      const used = await page.evaluate(async (runs) => {
        const w = window as any
        const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))
        const arrows: number[] = []
        await w.timed(() => w.type(w.field(), 'r'), w.searched)
        await wait(800)
        const count = document.querySelectorAll('.sa-option').length
        for (let i = 0; i < runs * 10; i++) arrows.push(await w.work(() => w.key('ArrowDown', w.field()))), await wait(10)
        return { arrows, count }
      }, runs)
      console.log(`${load} · ${used.count} results in the list`)
      hold(load, 'Cmd+K, arrow key through the results', used.arrows, 16)
      if (big) {
        await page.locator('.sa-results').hover()
        smooth(load, 'scroll the results of Cmd+K', await scroll(page, 300, 60, '.sa-results'))
      }
      const opened = await page.evaluate(async ({ runs, names }) => {
        const w = window as any
        const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))
        const all: number[] = []
        const path = () => document.querySelector('.sheet-head .path')?.getAttribute('title')
        const there = () => !document.querySelector('[data-not-searched="The file is loading."]') && !!document.querySelector('diffs-container')?.shadowRoot?.querySelector('[data-line]')
        w.key('Escape', w.field())
        await wait(200)
        for (let i = 0; i < runs; i++) {
          const name = names[i % names.length]
          w.openSearch()
          await wait(150)
          w.type(w.field(), name)
          await wait(300)
          const option = [...document.querySelectorAll<HTMLElement>('.sa-option')].find((o) => o.closest('[role="group"]')!.firstElementChild!.textContent === 'Files')!
          all.push(await w.timed(() => option.click(), () => path()?.endsWith(name) && there()))
          await wait(500)
        }
        return all
      }, { runs, names: big ? ['run-020.ts', 'run-033.ts', 'run-047.ts'] : ['src/a.ts', 'src/b.ts'] })
      hold(load, 'Cmd+K: open a file from it', opened, 50, 'ms', 150)
      // A stored merge request, from the list and from Cmd+K.
      const visits: number[] = []
      for (let i = 0; i < runs; i++) {
        await page.locator('.tabs .tab').first().click()
        await page.getByTestId('conversation').waitFor()
        await home(page)
        await settled(fake)
        visits.push(await page.evaluate(async () => {
          const w = window as any
          const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))
          w.openSearch()
          await wait(200)
          w.type(w.field(), 'failed parcels')
          await wait(300)
          return w.timed(
            () => [...document.querySelectorAll<HTMLElement>('.sa-option')].find((o) => o.textContent!.includes('!12'))!.click(),
            () => document.querySelector('[data-testid="conversation"] .description .text'),
          )
        }))
        await settled(fake)
      }
      hold(load, 'Cmd+K: open a stored merge request from it', visits, 50, 'ms', 150)
      if (big) {
        await page.evaluate(() => (window as any).openSearch())
        await page.evaluate(() => (window as any).type((window as any).field(), 'huge ts'))
        await page.locator('.sa-option', { hasText: 'huge.ts' }).first().click()
        await page.getByRole('button', { name: 'Compare both versions' }).click()
        await page.locator('[data-line]').first().waitFor()
        await page.waitForTimeout(1500)
        const diff = await opens(runs)
        hold(load, 'Cmd+K in the diff of 50,000 lines: ready to type', diff.open, 50)
      }
    })

    if (big) test('heavy: back to a tab, and what five tabs ask in five minutes', async () => {
      const fake = make()
      const more = [501, 502, 503, 504]
      fake.change((s) => s.others!.push(...more.map((iid) => other(iid, { title: `Open the gate of shelf ${iid}`, opens: true, reviewers: [{ user: people.robin, state: 'unreviewed' }] }))))
      const { page } = await start(newFolder(), fake, {}, onScreen)
      await ready(page)
      await page.locator('.band').getByRole('button', { name: 'Settings', exact: true }).click()
      await page.getByRole('checkbox', { name: /^Tabs for merge requests/ }).check()
      for (const address of [link, ...more.map((iid) => link.replace('/12', `/${iid}`))]) {
        await home(page)
        await open(page, address)
        await page.locator('.home-search .band-line').click()
        await page.getByTestId('conversation').waitFor()
        await settled(fake)
      }
      const go = (key: 'next' | 'back', iid: number) => page.evaluate(([key, sign]) => (window as any).timed(
        () => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', ctrlKey: true, shiftKey: key === 'back', bubbles: true, cancelable: true })),
        () => document.querySelector('.top')?.textContent!.includes(sign) && document.querySelector('[data-testid="conversation"] .description .text'),
      ) as Promise<number>, [key, `!${iid}`])
      await go('next', 12)
      await settled(fake)
      const again: number[] = []
      const asked: number[] = []
      for (let i = 0; i < runs; i++) {
        await go('next', 501)
        await settled(fake)
        const before = fake.log().length
        again.push(await go('back', 12))
        // The text is there. What cairn asks for it comes after a wait of 100 ms each.
        asked.push(again[i] < 100 ? 0 : fake.log().length - before)
        await settled(fake)
      }
      hold(load, 'back to a tab', again, 50, 'ms', 150)
      hold(load, 'back to a tab: requests before the text', asked, 0, 'requests')
      const before = fake.log().length
      const typed = await page.evaluate(async (runs) => {
        const w = window as any
        const mac = navigator.platform.startsWith('Mac')
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: mac, ctrlKey: !mac, bubbles: true, cancelable: true }))
        const field = document.querySelector<HTMLInputElement>('.search-anything [role="combobox"]')!
        const keys: number[] = []
        for (let i = 0; i < runs; i++) for (const text of ['!', '!5', '!50', '!502', '']) {
          keys.push(await w.work(() => w.type(field, text)))
          await new Promise((done) => setTimeout(done, 40))
        }
        return keys
      }, runs)
      hold(load, 'Cmd+K with five tabs, each key', typed, 16)
      expect(fake.log().slice(before).filter((l) => !/graphql|raw/.test(l.path))).toEqual([])
      await page.keyboard.press('Escape')
      // Timers that already run keep the real clock, so the page starts again. The tabs come back.
      await page.clock.install()
      await page.reload()
      await page.locator('.mr-row').first().waitFor()
      await page.locator('.mr-tab-name').first().click()
      await expect(page.locator('.top')).toContainText('!12')
      await settled(fake)
      const fiveMinutes = async () => {
        const before = fake.log().length
        for (let i = 0; i < 10; i++) {
          await page.clock.runFor(30_000)
          await page.waitForTimeout(100)
        }
        await settled(fake)
        return fake.log().length - before
      }
      const five = await fiveMinutes()
      while ((await page.locator('.mr-tab').count()) > 1) await page.locator('.mr-tab-close').nth(1).click()
      const one = await fiveMinutes()
      expect(one, 'the open review looks for news').toBeGreaterThan(0)
      hold(load, 'five tabs, and five minutes in one of them: requests', [five], one, 'requests')
    })

    if (big) test('heavy: requests in ten minutes on the start screen, and clicking fast through a review', async () => {
      const fake = make()
      const { page } = await start(newFolder(), fake, {}, onScreen)
      await ready(page)
      // Timers that already run keep the real clock, so the page starts again.
      await page.clock.install()
      await page.reload()
      await ready(page)
      await page.locator('.mr-row').first().waitFor()
      await settled(fake)
      let before = fake.log().length
      for (let i = 0; i < 20; i++) {
        await page.clock.runFor(30_000)
        await page.waitForTimeout(100)
      }
      await settled(fake)
      hold(load, 'ten minutes on the start screen: requests', [fake.log().length - before], 20, 'requests')
      await page.clock.resume()
      await open(page)
      await page.locator('.home-search .band-line').click()
      await page.getByTestId('conversation').waitFor()
      await settled(fake)
      await page.locator('.files-tab').click()
      before = fake.log().length
      const count = measuring ? 299 : 40
      for (let i = 0; i < count; i++) {
        await page.keyboard.press('v')
        await page.waitForTimeout(60)
      }
      await settled(fake)
      const asked = fake.log().slice(before)
      const minute = Math.max(...asked.map((l) => asked.filter((x) => x.at >= l.at && x.at < l.at + 60_000).length))
      hold(load, `${count} files, as fast as the keys go: requests for each file`, [asked.length / count], 3.5, 'requests')
      hold(load, `${count} files, as fast as the keys go: the most requests in a minute`, [minute], count * 3.5, 'requests')
    })

    if (big) test('heavy: the large pages', async () => {
      const fake = make()
      const { page, app } = await start(newFolder(), fake, {}, onScreen)
      await ready(page)
      await open(page)
      await page.locator('.home-search .band-line').click()
      await page.getByTestId('conversation').waitFor()
      await settled(fake)
      const go = async (words: string, name: string) => {
        await page.keyboard.press('ControlOrMeta+k')
        const field = page.getByRole('combobox')
        await field.fill(words)
        await page.getByRole('option').filter({ hasText: name }).first().waitFor()
        await page.getByRole('option').filter({ hasText: name }).first().click()
      }
      await go('guide md', 'guide.md')
      await page.locator('.doc .row').first().waitFor()
      await page.waitForTimeout(1000)
      smooth('heavy', 'scroll the long Markdown file', await scroll(page, 400, 200))

      await go('busy ts', 'busy.ts')
      await page.locator('.code-notes .thread').first().waitFor()
      await page.waitForTimeout(1500)
      smooth('heavy', 'scroll the file with 100 threads', await scroll(page, 400, 200))

      const lines: number[] = []
      const colors: number[] = []
      for (let i = 0; i < runs; i++) {
        await go('huge ts', 'huge.ts')
        const compare = page.getByRole('button', { name: 'Compare both versions' })
        await expect(compare.or(page.locator('[data-line]').first())).toBeVisible()
        if (!(await compare.isVisible())) break
        await settled(fake)
        const found = await page.evaluate(async () => {
          const w = window as any
          const root = () => document.querySelector('diffs-container')?.shadowRoot
          const from = performance.now()
          const line = await w.timed(() => [...document.querySelectorAll('button')].find((b) => b.textContent === 'Compare both versions')!.click(), () => root()?.querySelector('[data-line]'))
          const seen = () => {
            const box = document.querySelector('.reader')!.getBoundingClientRect()
            const all = [...root()!.querySelectorAll<HTMLElement>('[data-content] > [data-line]')].filter((e) => { const b = e.getBoundingClientRect(); return b.bottom > box.top && b.top < box.bottom })
            return all.length > 10 && all.every((e) => new Set([...e.querySelectorAll<HTMLElement>('span')].map((s) => s.dataset.codeColor ?? (s.style.color || s.getAttribute('style'))).filter(Boolean)).size > 1)
          }
          await w.timed(() => {}, seen)
          return [line, performance.now() - from - line]
        })
        lines.push(found[0])
        colors.push(found[1])
        // The next round starts without a place in the file, so with the button again.
        if (i < runs - 1) await page.waitForTimeout(500)
        await page.locator('.tabs .tab').first().click()
      }
      hold('heavy', '50,000 lines: the text', lines, 1000)
      hold('heavy', '50,000 lines: colors on the visible lines after the text', colors, 100)
      if (await page.getByTestId('conversation').isVisible()) {
        await go('huge ts', 'huge.ts')
        const compare = page.getByRole('button', { name: 'Compare both versions' })
        if (await compare.isVisible()) await compare.click()
        await page.locator('[data-line]').first().waitFor()
      }
      await page.waitForTimeout(3000)
      for (const [name, layout] of [['Side by side', 'side by side'], ['Inline', 'inline']]) {
        await page.getByRole('button', { name, exact: true }).click()
        await page.waitForTimeout(1500)
        for (const [how, by] of [['steady', 100], ['very fast', 3000]] as const) {
          await page.locator('.reader').hover()
          await page.mouse.wheel(0, -10_000_000)
          await page.waitForTimeout(1000)
          // Very fast, the diff library measures and draws a few screens in one task.
          smooth('heavy', `scroll 50,000 lines, ${layout}, ${how}`, await scroll(page, by, 300), how === 'steady' ? 100 : 250)
        }
      }
      hold('heavy', 'memory after scrolling the heaviest pages', [await memory(app)], 500, 'MB', 850)
    })
  })
}

/** What the cards ask is a long row of questions, and a click must not stand behind it. A longer wait for each answer makes this a test of the order, and not of how busy the computer is. */
test('coming back: a click on a file while 12 comments look what happened to their lines', async () => {
  test.setTimeout(measuring ? 1_800_000 : 240_000)
  const clicks: number[] = []
  for (let i = 0; i < runs; i++) {
    const fake = afterTenCommits()
    fake.change((s) => void (s.wait = 400))
    const { page, app } = await start(newFolder(), fake, {}, onScreen)
    await ready(page)
    await open(page)
    await page.getByRole('button', { name: 'Open', exact: true }).click()
    // In the middle of reading the commits. Before that, all cards can be waiting for one answer.
    await expect.poll(() => fake.log().filter((l) => l.path.includes('/files/')).length, { intervals: [20] }).toBeGreaterThan(30)
    clicks.push(await page.evaluate(async () => {
      const w = window as any
      // The first file opens with the tab, and cairn reads the next two ahead.
      const row = () => [...document.querySelectorAll<HTMLElement>('.rail .file')].find((f) => f.textContent!.includes('part-04.ts'))
      await w.timed(() => document.querySelector<HTMLElement>('.files-tab')!.click(), row)
      return w.timed(
        () => row()!.click(),
        () => document.querySelector('.sheet-head .path')?.getAttribute('title')?.endsWith('part-04.ts') && document.querySelector('diffs-container')?.shadowRoot?.querySelector('[data-line]'),
      )
    }))
    await close(app)
  }
  // Its two texts go out at once, so that is one wait of 400 ms. Behind the cards it is two or three.
  hold('coming back', 'a click on a file that cairn did not read, while 12 comments ask', clicks, 800)
})

/**
 * Work without a window that has a promise about time. The rule tests check what comes out of the same inputs, and `./check --quick`
 * runs those on any computer, also a slow or busy one. So the clock is here, where the computer does nothing else.
 */
test('the rules: work on the heaviest inputs stays within its time', async () => {
  test.setTimeout(measuring ? 1_800_000 : 240_000)
  const times = (work: () => unknown, count = runs) => Array.from({ length: count }, () => {
    const from = performance.now()
    work()
    return performance.now() - from
  })
  const [old, now] = [readDocument(manyBlocks('apple'), 'o').blocks, readDocument(manyBlocks('pear')).blocks]
  hold('rules', 'compare two texts of 6,000 blocks with nothing in common', times(() => compareBlocks(old, now)), 15_000)
  const { before, after } = largeTexts()
  hold('rules', 'the changes between two texts of 30,000 lines', times(() => changesFromTexts(before, after)), 1000)
  const keys = Array.from(typing.typed, (_, n) => typing.typed.slice(0, n + 1))
  hold('rules', 'rank 200 files and 50 merge requests, for each key', keys.flatMap((typed) => times(() => (rank(typing.files, typed, (f) => f), rank(typing.recent, typed, (r) => r)), 1)), 10, 'ms', 10)
  for (const [name, text] of hostileDescriptions()) {
    hold('rules', `reading order of a description of a megabyte: ${name}`, times(() => {
      const order = readingOrder(text, orderFiles)
      withoutCairnBlock(text)
      reasonsFor(order, 'go.sum', 10)
    }), 1000)
  }
  for (const [name, text] of [...oddMarkdown(), ...manyParts]) hold('rules', `read a comment with odd Markdown: ${name}`, times(() => parseTree(text)), 1000)
  for (const [name, make] of hostileTags) hold('rules', `read a comment with odd HTML: ${name}`, times(() => plainText(parseTree(make(20_000)))), 1000)
  const { logs, specs, settings, fences } = longText()
  for (const [name, text] of logs) hold('rules', `read a job log of a megabyte: ${name}`, times(() => readLog(text)), 1000)
  for (const [name, text] of specs) hold('rules', `read a spec file of a megabyte: ${name}`, times(() => isDelta(text)), 1000)
  hold('rules', 'read a setting of a megabyte', times(() => frontMatterRows(settings)), 1000)
  hold('rules', 'write a comment of a megabyte with fences that never close', times(() => withoutCommands(fences)), 1000)
  const [ref, head] = [{ host: 'gitlab.com', project: 'parcels/api', iid: 12 }, at('head')]
  const first = setup({}, 0, createFake(manyFiles()))
  await openNow(first.reviews, link)
  await expect.poll(() => first.reviews.searchText(ref, head, 'parcel').reading, { timeout: 60_000 }).toBe(false)
  const again = setup({}, 0, first.fake, first.folder)
  await openNow(again.reviews, link)
  // The window can wait 100 ms before it asks, so the search has 200 ms of the 300 ms.
  hold('rules', 'search 50,000 stored lines: the first time, from the store', times(() => again.reviews.searchText(ref, head, 'await courier.send'), 1), 200)
  for (const [what, words] of [['a word', 'retry: true'], ['a rare word', 'id: 199249'], ['one letter', 'e']]) {
    hold('rules', `search 50,000 stored lines: ${what}`, times(() => again.reviews.searchText(ref, head, words), 9), 200)
  }
})
