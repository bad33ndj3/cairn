import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, type Page } from '@playwright/test'
import { close, newFolder, openFile, picture, signIn, signOut, start, test, type Run } from './app'
import { createFake, discussion, link, other, people, type Fake, type Files } from './fake-gitlab'

// The experiment "Tabs for merge requests". All names, words and code are invented.
const code = (word: string) => Array.from({ length: 120 }, (_, i) => `${word}(${i + 1})\n`).join('')
const files: Files = { 'src/a.ts': { old: code('a'), new: code('a').replaceAll(/a\((\d*5)\)/g, 'b($1)') }, 'src/b.ts': { old: code('b'), new: code('b').replace('b(5)', 'c(5)') } }
const titles: Record<number, string> = { 12: 'Send failed parcels again', 13: 'Save the last pickup location', 14: 'Show delivery windows in the app', 15: 'Print two labels at once', 16: 'Round the price per parcel', 17: 'Keep the depot open on Sunday' }
const linkTo = (iid: number) => link.replace('/12', `/${iid}`)
const mine = [{ user: people.robin, state: 'unreviewed' }]

function invent(more: Record<number, string> = {}) {
  const fake = createFake(files)
  fake.change((s) => {
    s.graphql = true
    s.reviewers = mine
    s.others = [13, 14, 15, 16, 17].map((iid) => other(iid, { title: more[iid] ?? titles[iid], opens: true, reviewers: mine }))
  })
  return fake
}
const band = (page: Page) => page.locator('header.band')
const strip = (page: Page) => page.getByRole('navigation', { name: 'Open merge requests' })
const tabs = (page: Page) => strip(page).locator('.mr-tab-name')
const tab = (page: Page, iid: number) => strip(page).locator(`[data-tab$="!${iid}"] .mr-tab-name`)
const cross = (page: Page, iid: number) => strip(page).getByRole('button', { name: `Close ${titles[iid]}`, exact: true })
const current = (page: Page) => strip(page).locator('[aria-current="page"]')
const more = (page: Page) => strip(page).getByRole('button', { name: /^\d+ more$/ })
const menu = (page: Page) => page.getByRole('group', { name: 'More open merge requests' })
const place = (page: Page, name: 'Merge requests' | 'Settings') => band(page).getByRole('button', { name, exact: true })
const field = (page: Page) => page.getByLabel('Link to a merge request')
const row = (page: Page, iid: number) => page.locator('.mr-row', { hasText: titles[iid] })
const experiment = (page: Page) => page.getByRole('region', { name: 'Experimental' }).getByRole('checkbox', { name: /^Tabs for merge requests/ })
const head = (page: Page, iid: number) => expect(page.locator('.top')).toContainText(`!${iid}`)
const mac = process.platform === 'darwin'
const closeKey = mac ? 'Meta+w' : 'Control+w'

/** Main has the whole answer of GitLab for this one, so the window had it too. */
const opened = (page: Page, iid: number) => expect.poll(() => page.evaluate(async (iid) => (await (window as any).cairn.recent('first')).value.some((r: any) => r.ref.iid === iid), iid)).toBe(true)

async function open(page: Page, iid: number) {
  await field(page).fill(linkTo(iid))
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  await head(page, iid)
}
/** Starts with the switch on, and these tabs. The last one is on the screen. */
async function launch(fake: Fake, iids: number[] = [], env: Record<string, string> = {}, folder = newFolder()) {
  const run = await start(folder, fake, env)
  await place(run.page, 'Settings').click()
  await experiment(run.page).check()
  await place(run.page, 'Merge requests').click()
  for (const iid of iids) {
    if (!(await field(run.page).count())) await place(run.page, 'Merge requests').click()
    await open(run.page, iid)
  }
  return { ...run, folder }
}
const addHome = async (run: Run) => {
  await place(run.page, 'Settings').click()
  await run.page.getByRole('button', { name: 'Add another account' }).click()
  run.oauth.browser = people.home
  await signIn(run, run.page.getByRole('button', { name: 'Open in the browser' }))
  await expect(run.page.getByText('@robin-home is signed in.')).toBeVisible()
}
/** The list becomes the one of this account. */
const choose = async (page: Page, name: string) => {
  await place(page, 'Merge requests').click()
  await band(page).getByRole('button', { name: /, choose an account$/ }).click()
  await page.getByRole('group', { name: 'Accounts', exact: true }).getByRole('button').filter({ has: page.getByText(`@${name}`, { exact: true }) }).click()
}
/** What the band has, and where. The map slides, and a picture of a person has an address of its own. */
const outline = (page: Page) => band(page).evaluate((e) => ({
  html: e.outerHTML.replace(/<div class="ridge".*?<\/svg><\/div>/s, '<div class="ridge"/>').replace(/src="data:[^"]*"/g, 'src').replaceAll(' style=""', ''),
  places: [...e.querySelectorAll('*:not(svg, svg *)')].map((x) => { const { x: left, y, width, height } = x.getBoundingClientRect(); return [x.className.toString(), left, y, width, height].join(' ') }),
}))
const storedTabs = (folder: string) => {
  const db = new DatabaseSync(join(folder, 'cairn.db'), { readOnly: true })
  const found = db.prepare("SELECT value FROM setting WHERE name = 'tabs'").get() as { value: string } | undefined
  db.close()
  return found && (JSON.parse(found.value) as { title: string }[]).map((t) => t.title)
}

test.describe('The switch', () => {
  for (const width of ['1440', '700']) {
    test(`The switch is off at ${width} px: the band, the keys and the storage are the ones without tabs, also after on and off`, async () => {
      const folder = newFolder()
      const { page } = await start(folder, invent(), { CAIRN_WIDTH: width })
      const look = async () => {
        await row(page, 13).waitFor()
        await expect(field(page)).toBeFocused()
        const list = await outline(page)
        await place(page, 'Settings').click()
        await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeFocused()
        const settings = await outline(page)
        await place(page, 'Merge requests').click()
        await open(page, 12)
        const review = await outline(page)
        await page.keyboard.press('Control+Tab')
        if (mac) await page.keyboard.press(closeKey)
        await head(page, 12)
        await place(page, 'Merge requests').click()
        return { list, settings, review }
      }
      const before = await look()
      // The parts of the band without the experiment, one by one.
      const parts = (html: string) => [...html.matchAll(/<(?:button|input|nav|label|div|span) [^>]*class="([^"]*)"/g)].map((m) => m[1]).filter((c) => /^(band-places|band-back|band-path|ridge|home-tools|band-search|mr-tabs)/.test(c))
      expect(parts(before.list.html)).toEqual(['band-places', 'ridge', 'home-tools', 'band-search'])
      expect(parts(before.settings.html)).toEqual(['band-places', 'ridge', 'band-search'])
      expect(parts(before.review.html)).toEqual(['band-path cut', 'ridge', 'band-search'])
      expect(await page.evaluate(() => localStorage.getItem('tabs'))).toBeNull()
      expect(storedTabs(folder)).toBeUndefined()

      await place(page, 'Settings').click()
      await expect(experiment(page)).not.toBeChecked()
      await experiment(page).check()
      await place(page, 'Merge requests').click()
      await open(page, 13)
      await expect(tabs(page)).toHaveText([titles[13]])
      await place(page, 'Settings').click()
      await experiment(page).uncheck()
      // The review is still behind Settings, with its own way back.
      await page.getByRole('button', { name: 'Back to the review' }).click()
      await head(page, 13)
      await place(page, 'Merge requests').click()
      expect(await look()).toEqual(before)
      expect(storedTabs(folder)).toBeUndefined()
    })
  }

  test('The switch is off: Cmd and a click opens, and a slow answer still opens from Settings', async () => {
    const fake = invent()
    // Nothing in the list, so nothing is read ahead and !17 is slow.
    fake.change((s) => { s.reviewers = []; for (const o of s.others!) if (o.mr.iid !== 13) o.reviewers = [] })
    const { page } = await start(newFolder(), fake)
    await row(page, 13).click({ modifiers: ['ControlOrMeta'] })
    await head(page, 13)
    await page.getByRole('button', { name: 'Merge requests', exact: true }).click()
    fake.change((s) => void (s.hold = 'merge_requests/17'))
    await field(page).fill(linkTo(17))
    await field(page).press('Enter')
    await expect(page.getByRole('button', { name: 'Opening' }).first()).toBeVisible()
    await place(page, 'Settings').click()
    await expect(experiment(page)).toBeVisible()
    fake.change((s) => void (s.hold = undefined))
    await head(page, 17)
  })

  test('Tabs for merge requests, Find the experiments: off at first, and remembered after a restart', async () => {
    const folder = newFolder()
    const fake = invent()
    const { app, page } = await start(folder, fake)
    await page.keyboard.press('ControlOrMeta+k')
    await page.keyboard.type('experimental')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('region', { name: 'Experimental' })).toBeFocused()
    await expect(experiment(page)).not.toBeChecked()
    await picture(page, 'tabs-settings-off')
    await experiment(page).check()
    await close(app)
    const next = await start(folder, fake)
    await place(next.page, 'Settings').click()
    await expect(experiment(next.page)).toBeChecked()
  })

  test('On with a merge request open, Off with tabs open: the review stays with its text, and the tabs are gone for good', async () => {
    const folder = newFolder()
    const fake = invent()
    const { app, page } = await start(folder, fake)
    await open(page, 12)
    // Settings over a review, from Search anything.
    const settings = async () => {
      await page.keyboard.press('ControlOrMeta+k')
      await page.getByRole('combobox', { name: 'Search anything' }).fill('settings: experimental')
      await page.keyboard.press('Enter')
      await expect(experiment(page)).toBeVisible()
    }
    await settings()
    await experiment(page).check()
    await expect(tabs(page)).toHaveText([titles[12]])
    await expect(current(page)).toHaveCount(0)
    await expect(place(page, 'Settings')).toHaveAttribute('aria-current', 'page')
    // A click on the tab of the page behind Settings shows that page, as it was.
    await tab(page, 12).click()
    await head(page, 12)
    await page.getByTestId('conversation').getByRole('button', { name: 'Write a comment' }).click()
    await page.keyboard.type('Not sent yet')
    await settings()
    await experiment(page).uncheck()
    await expect(strip(page)).toHaveCount(0)
    await page.getByRole('button', { name: 'Back to the review' }).click()
    await expect(page.getByRole('textbox', { name: 'General comment' })).toHaveValue('Not sent yet')
    await close(app)
    expect(storedTabs(folder)).toBeUndefined()
    const next = await start(folder, fake)
    await place(next.page, 'Settings').click()
    await experiment(next.page).check()
    await expect(strip(next.page)).toHaveCount(0)
  })
})

test.describe('Every open merge request has a tab', () => {
  test('Open from the list, from Search anything and by a link, Open a merge request that has a tab, Places keep their place', async () => {
    const { page } = await launch(invent())
    const places = () => band(page).locator('.band-places').evaluate((e) => [...e.children].map((b) => [b.textContent, b.getBoundingClientRect().x, b.getBoundingClientRect().width]))
    const then = await places()
    await expect(strip(page)).toHaveCount(0)
    await row(page, 13).click()
    await head(page, 13)
    await expect(tabs(page)).toHaveText([titles[13]])
    await expect(current(page)).toHaveText(titles[13])
    await expect(tab(page, 13)).toHaveAttribute('title', `${titles[13]} · parcels/api!13`)
    expect(await places()).toEqual(then)
    await expect(place(page, 'Merge requests')).not.toHaveAttribute('aria-current')
    await place(page, 'Merge requests').click()
    await expect(place(page, 'Merge requests')).toHaveAttribute('aria-current', 'page')
    await expect(current(page)).toHaveCount(0)
    await open(page, 14)
    await page.keyboard.press('ControlOrMeta+k')
    await page.getByRole('combobox', { name: 'Search anything' }).fill(link)
    await page.keyboard.press('Enter')
    await head(page, 12)
    await expect(tabs(page)).toHaveText([titles[13], titles[14], titles[12]])
    await expect(current(page)).toHaveText(titles[12])
    // Every way goes to the tab that is there.
    await place(page, 'Merge requests').click()
    await row(page, 13).click()
    await head(page, 13)
    await place(page, 'Merge requests').click()
    await open(page, 14)
    await place(page, 'Settings').click()
    expect(await places()).toEqual(then)
    await place(page, 'Merge requests').click()
    await page.getByRole('region', { name: 'Recently opened' }).getByRole('button', { name: titles[12] }).click()
    await head(page, 12)
    await expect(tabs(page)).toHaveText([titles[13], titles[14], titles[12]])
  })

  test('Open a tab and stay in the list: Cmd and a click, or the middle button', async () => {
    const fake = invent()
    const { page } = await launch(fake, [12])
    await place(page, 'Merge requests').click()
    await row(page, 13).click({ modifiers: ['ControlOrMeta'] })
    await row(page, 14).click({ button: 'middle' })
    await page.getByRole('region', { name: 'Recently opened' }).getByRole('button', { name: titles[12] }).click({ button: 'middle' })
    await expect(tabs(page)).toHaveText([titles[12], titles[13], titles[14]])
    await expect(row(page, 13)).toBeVisible()
    await expect(current(page)).toHaveCount(0)
    expect(fake.log().filter((l) => /merge_requests\/1[34]\/(diffs|discussions)/.test(l.path))).toEqual([])
    // The way to the list from the band, and not the first tab.
    await row(page, 15).click()
    await head(page, 15)
    await expect(tabs(page)).toHaveText([titles[12], titles[13], titles[14], titles[15]])
  })

  test('Title with odd text: plain text that changes nothing around it', async () => {
    const odd = { 13: '<img src=x onerror=alert(1)><b>bold</b>', 14: '\u202eright to left', 15: 'long '.repeat(200) }
    const { page } = await launch(invent(odd), [13, 14, 15, 16])
    await expect(tab(page, 13)).toHaveText(odd[13])
    await expect(strip(page).locator('img, b')).toHaveCount(0)
    await expect(tab(page, 16)).toHaveText(titles[16])
    const boxes = await strip(page).locator('.mr-tab').evaluateAll((all) => all.map((e) => ({ width: e.getBoundingClientRect().width, height: e.getBoundingClientRect().height })))
    expect(new Set(boxes.map((b) => b.height)).size).toBe(1)
    for (const b of boxes) expect(b.width).toBeLessThanOrEqual(200)
    await picture(page, 'tabs-odd-titles')
  })
})

test.describe('Going from tab to tab', () => {
  test('Next and previous tab: round and round, and from the list', async () => {
    const { page } = await launch(invent(), [12, 13, 14])
    const said = strip(page).getByRole('status')
    await expect(said).toHaveText(`${titles[14]}, tab 3 of 3`)
    await page.keyboard.press('Control+Tab')
    await head(page, 12)
    await expect(current(page)).toHaveText(titles[12])
    await expect(said).toHaveText(`${titles[12]}, tab 1 of 3`)
    await page.keyboard.press('Control+Shift+Tab')
    await head(page, 14)
    await place(page, 'Merge requests').click()
    await page.keyboard.press('Control+Tab')
    await head(page, 12)
    await place(page, 'Merge requests').click()
    await page.keyboard.press('Control+Shift+Tab')
    await head(page, 14)
    await tab(page, 13).click()
    await head(page, 13)
  })

  test('Fast switching: only the last one that the user asked for opens', async () => {
    const fake = invent()
    const { page } = await launch(fake, [12])
    await place(page, 'Merge requests').click()
    for (const iid of [13, 14]) await row(page, iid).click({ modifiers: ['ControlOrMeta'] })
    await tab(page, 12).click()
    await head(page, 12)
    // The first one that the user asks for answers last.
    fake.change((s) => void (s.hold = 'merge_requests/13'))
    await page.keyboard.press('Control+Tab')
    await page.keyboard.press('Control+Tab')
    await head(page, 14)
    fake.change((s) => void (s.hold = undefined))
    await opened(page, 13)
    await expect(tab(page, 13)).toHaveText(titles[13])
    await head(page, 14)
    await expect(current(page)).toHaveText(titles[14])
  })

  test('Slow tab: the page stays and can be used, and the tab does not open when the user goes somewhere else', async () => {
    const fake = invent()
    const { page } = await launch(fake, [12])
    await place(page, 'Merge requests').click()
    await row(page, 13).click({ modifiers: ['ControlOrMeta'] })
    await tab(page, 12).click()
    await head(page, 12)
    fake.change((s) => void (s.hold = 'merge_requests/13'))
    await tab(page, 13).click()
    await expect(tab(page, 13)).toHaveText('Opening')
    await expect(strip(page).getByRole('status')).toHaveText(`Opening ${titles[13]}`)
    await expect(current(page)).toHaveText(titles[12])
    await openFile(page, 'a.ts')
    await expect(page.getByText('b(5)').first()).toBeVisible()
    await place(page, 'Settings').click()
    await expect(tab(page, 13)).toHaveText(titles[13])
    fake.change((s) => void (s.hold = undefined))
    await opened(page, 13)
    await expect(experiment(page)).toBeVisible()
    await tab(page, 13).click()
    await head(page, 13)
  })

  test('Slow tab, from a row of the list: the answer only gives a tab when the user is somewhere else', async () => {
    const fake = invent()
    const { page } = await launch(fake, [12])
    await place(page, 'Merge requests').click()
    await row(page, 13).waitFor()
    fake.change((s) => void (s.hold = 'merge_requests/13'))
    await row(page, 13).click()
    await tab(page, 12).click()
    await head(page, 12)
    fake.change((s) => void (s.hold = undefined))
    await expect(tabs(page)).toHaveText([titles[12], titles[13]])
    await head(page, 12)
    await expect(current(page)).toHaveText(titles[12])
  })

  test('Tab that cannot open: the screen says why, Back goes to where the user was, and the tab stays', async () => {
    const fake = invent()
    const { page } = await launch(fake, [12])
    await place(page, 'Merge requests').click()
    for (const iid of [13, 14]) await row(page, iid).click({ modifiers: ['ControlOrMeta'] })
    await tab(page, 12).click()
    await head(page, 12)
    fake.change((s) => void (s.cut = true))
    await tab(page, 13).click()
    const screen = page.getByRole('main', { name: 'Cannot open the merge request' })
    await expect(screen).toContainText('GitLab did not answer. !13 is not on this computer.')
    await expect(screen.getByRole('button', { name: 'Back' })).toBeFocused()
    await expect(current(page)).toHaveText(titles[13])
    await picture(page, 'tabs-cannot-open')
    await screen.getByRole('button', { name: 'Back' }).click()
    await head(page, 12)
    await expect(current(page)).toHaveText(titles[12])
    await tab(page, 13).click()
    await expect(screen).toBeVisible()
    fake.change((s) => void (s.cut = false))
    await screen.getByRole('button', { name: 'Try again' }).click()
    await head(page, 13)
    // GitLab does not give this one.
    fake.change((s) => void (s.others = s.others!.filter((o) => o.mr.iid !== 14)))
    await tab(page, 14).click()
    await expect(screen).toContainText('You cannot open !14 in parcels/api')
    await page.keyboard.press(closeKey)
    await expect(screen).toHaveCount(0)
    await head(page, 13)
    await expect(tabs(page)).toHaveText([titles[12], titles[13]])
  })
})

test.describe('Nothing is lost by a switch', () => {
  const thread = (page: Page) => page.locator('[data-thread]', { hasText: 'Why five?' })
  const summary = (page: Page) => page.getByRole('dialog', { name: 'Finish review' }).getByLabel('Summary (optional)')
  const finish = (page: Page) => page.locator('.top').getByRole('button', { name: /^Finish review/ }).click()

  test('Text that is not sent, Text after closing a tab: a comment, an answer and a summary', async () => {
    const fake = invent()
    fake.change((s) => s.discussions.push(discussion(people.sam, 'Why five?', fake.position('src/a.ts', { new_line: 5 }))))
    const { page } = await launch(fake, [13, 12])
    const conversation = page.getByTestId('conversation')
    const general = page.getByRole('textbox', { name: 'General comment' })
    const answer = thread(page).getByRole('textbox', { name: 'Answer to Sam' })
    await conversation.getByRole('button', { name: 'Write a comment' }).click()
    await page.keyboard.type('My own comment')
    // At once after the last key, with the key and with the mouse.
    await page.keyboard.press('Control+Tab')
    await head(page, 13)
    await expect(general).toHaveCount(0)
    await page.keyboard.press('Control+Tab')
    await head(page, 12)
    await expect(general).toHaveValue('My own comment')
    await thread(page).getByRole('textbox', { name: 'Reply to Sam' }).click()
    await expect(answer).toBeFocused()
    await page.keyboard.type('Half an ans')
    await tab(page, 13).click()
    await head(page, 13)
    await tab(page, 12).click()
    await head(page, 12)
    await expect(answer).toHaveValue('Half an ans')
    await finish(page)
    await summary(page).fill('Almost fi')
    await page.keyboard.press('Escape')
    await tab(page, 13).click()
    await head(page, 13)
    await cross(page, 12).click()
    await expect(tabs(page)).toHaveText([titles[13]])
    await place(page, 'Merge requests').click()
    await open(page, 12)
    await expect(general).toHaveValue('My own comment')
    await expect(answer).toHaveValue('Half an ans')
    await finish(page)
    await expect(summary(page)).toHaveValue('Almost fi')
    // Cmd+W at once after the last key.
    await page.keyboard.press('Escape')
    await general.click()
    await page.keyboard.press('End')
    await page.keyboard.type(' and more')
    await page.keyboard.press(closeKey)
    await head(page, 13)
    await place(page, 'Merge requests').click()
    await open(page, 12)
    await expect(general).toHaveValue('My own comment and more')
    expect(fake.writes()).toEqual([])
  })

  test('Same line: the same file at the same place, and the conversation too', async () => {
    const fake = invent()
    fake.change((s) => s.discussions.push(...Array.from({ length: 15 }, (_, i) => discussion(people.sam, `Question ${i + 1}. ${'Some more words. '.repeat(30)}`))))
    const { page } = await launch(fake, [13, 12])
    const scroller = (selector: string) => page.locator(selector)
    const wheel = async (selector: string, by: number) => {
      const box = (await scroller(selector).boundingBox())!
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
      await page.mouse.wheel(0, by)
      await expect.poll(() => scroller(selector).evaluate((e) => e.scrollTop)).toBe(by)
    }
    await wheel('.conversation', 900)
    await page.keyboard.press('Control+Tab')
    await head(page, 13)
    expect(await scroller('.conversation').evaluate((e) => e.scrollTop)).toBe(0)
    await page.keyboard.press('Control+Tab')
    await head(page, 12)
    await expect.poll(() => scroller('.conversation').evaluate((e) => e.scrollTop)).toBe(900)
    await openFile(page, 'a.ts')
    /** Lines of code with their height on the screen. */
    const lines = () => page.evaluate(() => {
      const top = document.querySelector('.reader')?.getBoundingClientRect().top ?? 0
      const all = [...document.querySelectorAll('diffs-container')].flatMap((c) => [...c.shadowRoot!.querySelectorAll<HTMLElement>('[data-additions] [data-line], [data-unified] [data-line]')])
      return all.map((l) => ({ text: l.textContent!.trim(), top: Math.round(l.getBoundingClientRect().top - top) }))
    })
    const firstWhole = async () => (await lines()).find((l) => l.top >= 60)
    await wheel('.reader', 700)
    await expect.poll(async () => (await firstWhole())?.text).toMatch(/\(4\d\)/)
    // cairn looks where the text is when the page stands still, with and without tabs.
    await expect.poll(() => page.evaluate(async (link) => (await (window as any).cairn.open('first', link)).value.progress.places['src/a.ts']?.startLine, link)).toBeGreaterThan(40)
    const then = (await firstWhole())!
    await page.keyboard.press('Control+Tab')
    await head(page, 13)
    await page.keyboard.press('Control+Tab')
    await head(page, 12)
    // A line half under the edge comes back just below it, as it does after going to the list.
    await expect.poll(async () => Math.abs(((await lines()).find((l) => l.text === then.text)?.top ?? 1000) - then.top)).toBeLessThan(80)
  })
})

test.describe('Closing a tab', () => {
  test('Close the current tab, Close another tab, Close the last tab, Focus after closing', async () => {
    const { page } = await launch(invent(), [12, 13, 14, 15])
    await tab(page, 13).click()
    await head(page, 13)
    await cross(page, 13).click()
    await head(page, 14)
    await expect(current(page)).toHaveText(titles[14])
    await expect(tabs(page)).toHaveText([titles[12], titles[14], titles[15]])
    await tab(page, 15).click()
    await head(page, 15)
    // At the end of the row, the one before it.
    await tab(page, 15).click({ button: 'middle' })
    await head(page, 14)
    // Another tab: the page on the screen does not change.
    await cross(page, 12).focus()
    await page.keyboard.press('Enter')
    await expect(tabs(page)).toHaveText([titles[14]])
    await expect(tab(page, 14)).toBeFocused()
    await head(page, 14)
    await page.keyboard.press(closeKey)
    await expect(row(page, 13)).toBeVisible()
    await expect(strip(page)).toHaveCount(0)
    await expect(field(page)).toBeFocused()
  })

  test('Close another tab that still opens: the page stays, in a review, the list and Settings, and the answer does nothing', async () => {
    const fake = invent()
    const list = (reviewers: typeof mine) => fake.change((s) => { for (const o of s.others!) o.reviewers = reviewers })
    list([])
    const { page } = await launch(fake, [12])
    // From here on GitLab is slow, also for what the list reads ahead.
    fake.change((s) => void (s.hold = 'merge_requests/1'))
    list(mine)
    await place(page, 'Merge requests').click()
    for (const iid of [13, 14, 15, 16, 17]) await row(page, iid).click({ modifiers: ['ControlOrMeta'] })
    await tab(page, 12).click()
    await head(page, 12)
    const wait = async (iid: number) => {
      await page.keyboard.press('Control+Tab')
      await expect(tab(page, iid)).toHaveText('Opening')
    }
    await wait(13)
    await cross(page, 13).click()
    await head(page, 12)
    await wait(14)
    await tab(page, 14).click({ button: 'middle' })
    await head(page, 12)
    await wait(15)
    await page.keyboard.press(closeKey)
    await expect(tabs(page)).toHaveText([titles[12], titles[16], titles[17]])
    await head(page, 12)
    await expect(current(page)).toHaveText(titles[12])
    await place(page, 'Merge requests').click()
    await tab(page, 16).click()
    await expect(tab(page, 16)).toHaveText('Opening')
    await page.keyboard.press(closeKey)
    await expect(tabs(page)).toHaveText([titles[12], titles[17]])
    await expect(row(page, 13)).toBeVisible()
    await place(page, 'Settings').click()
    await tab(page, 17).click()
    await expect(tab(page, 17)).toHaveText('Opening')
    await cross(page, 17).click()
    await expect(experiment(page)).toBeVisible()
    fake.change((s) => void (s.hold = undefined))
    for (const iid of [13, 14, 15, 16, 17]) await opened(page, iid)
    await expect(experiment(page)).toBeVisible()
    await expect(tabs(page)).toHaveText([titles[12]])
  })

  test('Close the current tab while the next one is slow: its page does not come back, and the one after comes', async () => {
    const fake = invent()
    const { page } = await launch(fake, [12])
    await place(page, 'Merge requests').click()
    for (const iid of [13, 14]) await row(page, iid).click({ modifiers: ['ControlOrMeta'] })
    await tab(page, 12).click()
    await head(page, 12)
    fake.change((s) => void (s.hold = 'merge_requests/13'))
    await cross(page, 12).click()
    await expect(tab(page, 13)).toHaveText('Opening')
    await place(page, 'Settings').click()
    await expect(experiment(page)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Back to the review' })).toHaveCount(0)
    await place(page, 'Merge requests').click()
    await open(page, 12)
    await tab(page, 13).click()
    await expect(tab(page, 13)).toHaveText('Opening')
    // !13 waits, and the page of !12 has its tab at the end of the row.
    await cross(page, 12).click()
    await expect(tabs(page)).toHaveText(['Opening', titles[14]])
    fake.change((s) => void (s.hold = undefined))
    await head(page, 13)
  })

  test('Close the current tab and then the slow one that comes: the one after it', async () => {
    const fake = invent()
    const { page } = await launch(fake, [12])
    await place(page, 'Merge requests').click()
    for (const iid of [13, 14]) await row(page, iid).click({ modifiers: ['ControlOrMeta'] })
    await tab(page, 12).click()
    await head(page, 12)
    fake.change((s) => void (s.hold = 'merge_requests/13'))
    await page.keyboard.press(closeKey)
    await expect(tab(page, 13)).toHaveText('Opening')
    await page.keyboard.press(closeKey)
    await head(page, 14)
    await expect(tabs(page)).toHaveText([titles[14]])
  })

  test('Focus after closing in Settings: the place in the band when there is no tab left', async () => {
    const { page } = await launch(invent(), [12])
    await place(page, 'Settings').click()
    await cross(page, 12).focus()
    await page.keyboard.press('Enter')
    await expect(strip(page)).toHaveCount(0)
    await expect(place(page, 'Merge requests')).toBeFocused()
    await expect(experiment(page)).toBeVisible()
    await place(page, 'Merge requests').click()
    await expect(row(page, 13)).toBeVisible()
  })

  test('Close three tabs at once with the key: each time the one that comes', async () => {
    const { page } = await launch(invent(), [12, 13, 14, 15])
    await tab(page, 12).click()
    await head(page, 12)
    for (let i = 0; i < 3; i++) await page.keyboard.press(closeKey)
    await head(page, 15)
    await expect(tabs(page)).toHaveText([titles[15]])
  })

  test('Cmd+W without a tab on the screen: the page gets the key, as without tabs', async () => {
    const { page } = await launch(invent(), [12])
    await page.evaluate(() => {
      const w = window as any
      w.untouched = []
      addEventListener('keydown', (e) => { if (e.key.toLowerCase() === 'w') { w.untouched.push(!e.defaultPrevented); e.preventDefault() } })
    })
    await place(page, 'Merge requests').click()
    await page.keyboard.press(closeKey)
    await place(page, 'Settings').click()
    await page.keyboard.press(closeKey)
    expect(await page.evaluate(() => (window as any).untouched)).toEqual([true, true])
    await expect(tabs(page)).toHaveText([titles[12]])
    await tab(page, 12).click()
    await head(page, 12)
    await page.keyboard.press(closeKey)
    await expect(strip(page)).toHaveCount(0)
    expect(await page.evaluate(() => (window as any).untouched)).toEqual([true, true])
  })
})

test.describe('More tabs than fit', () => {
  test('The menu: title, project, number and files left, and the current tab is always in the band', async () => {
    const fake = invent()
    const { page } = await launch(fake, [12, 13, 14, 15, 16], { CAIRN_WIDTH: '900' })
    await expect(current(page)).toHaveText(titles[16])
    await expect(more(page)).toBeVisible()
    const hidden = Number(/\d+/.exec((await more(page).textContent())!)![0])
    expect(hidden + (await tabs(page).count())).toBe(5)
    await more(page).click()
    await expect(menu(page).getByRole('button')).toHaveCount(hidden)
    await expect(menu(page).getByRole('button', { name: titles[15] })).toContainText('parcels/api!15 · 2 files left')
    await picture(page, 'tabs-menu')
    await menu(page).getByRole('button', { name: titles[15] }).click()
    await head(page, 15)
    await expect(menu(page)).toBeHidden()
    await expect(current(page)).toHaveText(titles[15])
    await expect(tab(page, 16)).toHaveCount(0)
  })

  test('Narrow and wide windows: only titles are cut, and every button is at least 24 px', async () => {
    const run = await launch(invent(), [12, 13, 14, 15, 16])
    const { app, page } = run
    const size = async (width: number) => {
      await app.evaluate(({ BrowserWindow }, width) => BrowserWindow.getAllWindows()[0].setContentSize(width, 800), width)
      await page.waitForFunction((width) => innerWidth === width, width)
    }
    const sizes = async (name: string) => {
      for (const width of [600, 728, 1280, 1440]) {
        await size(width)
        await expect(current(page)).toBeVisible()
        const bad = await band(page).evaluate((e) => {
          const problems: string[] = []
          const edge = e.getBoundingClientRect().right
          if (e.scrollWidth > e.clientWidth) problems.push(`the band is ${e.scrollWidth - e.clientWidth} px too wide`)
          const boxes = [...e.querySelectorAll<HTMLElement>('button, .account-name')].filter((b) => b.getClientRects().length && !b.closest('[popover]')).map((b) => ({ name: b.getAttribute('aria-label') ?? b.textContent!, tab: b.closest('.mr-tab'), r: b.getBoundingClientRect() }))
          for (const { name, r } of boxes) {
            if (r.width < 24 || r.height < 24) problems.push(`${name} is ${r.width} × ${r.height}`)
            if (r.right > edge) problems.push(`${name} stands outside the band`)
          }
          for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1)) if (!(a.tab && a.tab === b.tab) && a.r.right > b.r.left + 0.5 && b.r.right > a.r.left + 0.5) problems.push(`${a.name} lies over ${b.name}`)
          return problems
        })
        expect(bad, `${name} at ${width} px`).toEqual([])
        await picture(page, `tabs-${name}-${width}`)
      }
      await size(1440)
    }
    await sizes('one')
    // At 1280 px a title can be read: most of its letters are there.
    await size(1280)
    // The row divides its room again right after the window changed, so this looks until it did.
    await expect.poll(() => tabs(page).locator('bdi').evaluateAll((all) => Math.min(...all.map((e) => e.clientWidth / e.scrollWidth)))).toBeGreaterThan(0.5)
    await size(1440)
    await addHome(run)
    await place(page, 'Merge requests').click()
    await tab(page, 12).click()
    await head(page, 12)
    await sizes('two')
  })

  test('Keyboard and screen reader: every button has a name, and the order is the one on the screen', async () => {
    const { page } = await launch(invent(), [12, 13])
    await place(page, 'Settings').focus()
    const visited: string[] = []
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press('Tab')
      visited.push(await page.evaluate(() => document.activeElement!.getAttribute('aria-label') ?? document.activeElement!.textContent!))
    }
    expect(visited).toEqual([titles[12], `Close ${titles[12]}`, titles[13], `Close ${titles[13]}`])
    await expect(strip(page).getByRole('button', { name: titles[13], exact: true })).toHaveAttribute('aria-current', 'page')
  })
})

test.describe('Open tabs in Search anything', () => {
  const words = (page: Page) => page.getByRole('combobox', { name: 'Search anything' })
  const results = (page: Page) => page.getByRole('listbox', { name: 'Results' })
  const group = (page: Page, name: string) => results(page).getByRole('group', { name, exact: true }).getByRole('option')
  const groups = (page: Page) => results(page).locator('[role="group"] > [role="presentation"]')
  const search = async (page: Page, text: string) => {
    await page.keyboard.press('ControlOrMeta+k')
    await expect(words(page)).toBeFocused()
    await words(page).fill(text)
  }

  test('Open tabs with an empty field, Type a word of a tab, Once in the results: also the tabs under "more", and no request', async () => {
    const fake = invent()
    const { page } = await launch(fake, [12, 13, 14, 15, 16], { CAIRN_WIDTH: '1000' })
    await expect(more(page)).toBeVisible()
    await expect(page.locator('.sb-check')).toHaveAttribute('data-check', 'confirmed')
    const before = fake.log().length
    await search(page, '')
    await expect(groups(page).first()).toHaveText('Open tabs')
    await expect(group(page, 'Open tabs')).toHaveText([12, 13, 14, 15, 16].map((iid) => `${titles[iid]} !${iid}gitlab.com/parcels/api`))
    // All of them were opened not long ago too.
    await expect(group(page, 'Merge requests')).toHaveCount(0)
    for (const text of ['!13', '13', 'pickup loc']) {
      await words(page).fill(text)
      await expect(group(page, 'Open tabs')).toHaveText([/^Save the last pickup location !13/])
    }
    await words(page).fill(linkTo(13))
    await expect(results(page).getByRole('option')).toHaveText([/^Save the last pickup location !13/])
    // A link to one comment goes to that comment.
    await words(page).fill(`${linkTo(13)}#note_5001`)
    await expect(results(page).getByRole('option')).toHaveText(['Open this merge request'])
    await words(page).fill('parcels/api')
    await expect(group(page, 'Open tabs')).toHaveCount(5)
    await words(page).fill('parcel')
    // All of them are in the project "parcels", and two have the word in their title.
    await expect(group(page, 'Open tabs')).toHaveText([12, 16, 15, 13, 14].map((iid) => new RegExp(`^${titles[iid]} `)))
    await picture(page, 'tabs-search')
    expect(fake.log().slice(before).filter((l) => !/graphql|raw/.test(l.path))).toEqual([])
    await words(page).fill('pickup loc')
    await expect(group(page, 'Open tabs')).toHaveCount(1)
    await page.keyboard.press('Enter')
    await head(page, 13)
    await expect(current(page)).toHaveText(titles[13])
    await cross(page, 13).click()
    await expect(current(page)).not.toHaveText(titles[13])
    await search(page, '!13')
    await expect(group(page, 'Merge requests')).toHaveText([/^Save the last pickup location !13/])
    await expect(group(page, 'Open tabs')).toHaveCount(0)
  })

  test('Turn tabs on or off from Search anything: as the switch in Settings, and no group while it is off', async () => {
    const { page } = await start(newFolder(), invent())
    await open(page, 12)
    await search(page, '')
    await expect(group(page, 'Merge requests')).toHaveCount(1)
    await expect(groups(page)).not.toContainText(['Open tabs'])
    await words(page).fill('tabs on')
    await expect(results(page).getByRole('option').first()).toHaveText('Tabs for merge requests: On')
    await page.keyboard.press('Enter')
    await expect(tabs(page)).toHaveText([titles[12]])
    await expect(current(page)).toHaveText(titles[12])
    await search(page, 'tabs off')
    await expect(results(page).getByRole('option').first()).toHaveText('Tabs for merge requests: Off')
    await page.keyboard.press('Enter')
    await expect(strip(page)).toHaveCount(0)
    await head(page, 12)
  })

  test('Two accounts in Search anything: each tab says whose it is', async () => {
    const run = await launch(invent(), [12])
    const { page } = run
    await addHome(run)
    await choose(page, 'robin-home')
    await open(page, 12)
    await search(page, '!12')
    await expect(group(page, 'Open tabs')).toHaveText([/@robin$/, /@robin-home$/])
    await expect(group(page, 'Merge requests')).toHaveCount(0)
    await page.keyboard.press('Enter')
    await expect(band(page).locator('.account-name')).toHaveText(/@robin$/)
  })
})

test.describe('Tabs after a restart, and accounts', () => {
  test('Restart: the same tabs in the same order, and no request for them', async () => {
    const fake = invent()
    const { app, page, folder } = await launch(fake, [12, 13])
    await place(page, 'Merge requests').click()
    await row(page, 14).click({ modifiers: ['ControlOrMeta'] })
    await expect(tabs(page)).toHaveCount(3)
    await close(app)
    // cairn reads the first ones of the list ahead, with and without tabs. With an empty list only a tab could ask.
    fake.change((s) => { s.reviewers = []; for (const o of s.others!) o.reviewers = [] })
    const from = fake.log().length
    const next = await start(folder, fake)
    await expect(tabs(next.page)).toHaveText([titles[12], titles[13], titles[14]])
    await expect(current(next.page)).toHaveCount(0)
    await next.page.locator('.list-empty').waitFor()
    await expect(next.page.locator('.sb-check')).toHaveAttribute('data-check', 'confirmed')
    expect(fake.log().slice(from).map((l) => l.path).filter((path) => /merge_requests\/\d/.test(path))).toEqual([])
    await tab(next.page, 14).click()
    await head(next.page, 14)
  })

  test('Two accounts: each tab opens as its own account', async () => {
    const fake = invent()
    const run = await launch(fake, [12])
    const { page } = run
    const bar = (name: string) => page.locator('.status-bar').getByText(`gitlab.com · @${name}`, { exact: true })
    await addHome(run)
    await choose(page, 'robin-home')
    await expect(bar('robin-home')).toBeVisible()
    await open(page, 12)
    await expect(tabs(page)).toHaveText([titles[12], titles[12]])
    await expect(tabs(page).nth(0)).toHaveAttribute('title', `${titles[12]} · parcels/api!12 · @robin`)
    await expect(tabs(page).nth(1)).toHaveAttribute('title', `${titles[12]} · parcels/api!12 · @robin-home`)
    await expect(band(page).locator('.account-name')).toContainText('@robin-home')
    await page.keyboard.press('Control+Tab')
    await expect(bar('robin')).toBeVisible()
    await expect(band(page).locator('.account-name')).toContainText('@robin')
    const right = await band(page).evaluate((e) => e.getBoundingClientRect().right - e.querySelector('.account-name')!.getBoundingClientRect().right)
    expect(right).toBeLessThanOrEqual(24)
    await place(page, 'Merge requests').click()
    await expect(bar('robin-home')).toBeVisible()
  })

  test('Sign out or remove an account: its tabs are gone, and no title of them stays on the computer', async () => {
    const secret = 'PARCEL-SECRET-TITLE'
    const fake = invent({ 13: secret })
    const run = await launch(fake, [12, 13])
    const { page, folder } = run
    await addHome(run)
    await choose(page, 'robin-home')
    await open(page, 14)
    await expect(tabs(page)).toHaveText([titles[12], secret, titles[14]])
    await signOut(page, 'robin')
    await expect(tabs(page)).toHaveText([titles[14]])
    expect(storedTabs(folder)).toBeUndefined()
    await page.getByRole('group', { name: '@robin', exact: true }).getByRole('button', { name: 'Remove everything of this account' }).click()
    await page.getByRole('group', { name: 'Remove everything of @robin', exact: true }).getByRole('button', { name: 'Remove everything' }).click()
    await expect(page.getByRole('group', { name: '@robin', exact: true })).toHaveCount(0)
    await expect(tabs(page)).toHaveText([titles[14]])
    await close(run.app)
    const has = readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((name) => statSync(join(folder, name), { throwIfNoEntry: false })?.isFile() && readFileSync(join(folder, name)).includes(secret))
    // The list of the other account can have it. That one is not removed.
    expect(has.filter((name) => !name.startsWith('accounts'))).toEqual([])
    const next = await start(folder, fake)
    await expect(tabs(next.page)).toHaveText([titles[14]])
  })

  test('Remove an account without signing out first: its tabs go too', async () => {
    const run = await launch(invent(), [12])
    const { page } = run
    await place(page, 'Settings').click()
    await page.getByRole('button', { name: 'Remove everything of this account' }).click()
    await page.getByRole('button', { name: 'Remove everything', exact: true }).click()
    await expect(strip(page)).toHaveCount(0)
  })
})
