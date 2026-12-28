import { expect, type Locator, type Page } from '@playwright/test'
import { close, newFolder, openFile, picture, signIn, signOut, start, test, toFiles, type Run } from './app'
import { createFake, link, other, people, type Fake, type Files, type User } from './fake-gitlab'

// Two accounts that are signed in together: @robin and @robin-home. All names, words and code are invented.
const { robin, home, sam } = people
const count = (n: number, change: string) => Array.from({ length: 30 }, (_, i) => `const line${i + 1} = ${i + 1 === n ? change : i}\n`).join('')
const files: Files = Object.fromEntries(['worker', 'limits', 'queue'].map((name) => [`src/${name}.ts`, { old: count(5, '0'), new: count(5, `${name}(20)`) }]))
/** The key of @robin-home: its folder. */
const homeKey = 'gitlab_gitlab.com_3'
const garden = { id: 7100, path: 'robin/garden' }
const other12 = '!12 in parcels/api'

/** @robin waits for one merge request at work, and @robin-home for one in a project that @robin cannot see. */
function twoLists() {
  const fake = createFake(files)
  fake.change((s) => {
    s.graphql = true
    s.closed = { robin: [garden.path] }
    s.others = [
      other(30, { title: 'Count parcels per day', reviewers: [{ user: robin, state: 'unreviewed' }] }),
      other(41, { title: 'Water the plants', project: garden, reviewers: [{ user: home, state: 'unreviewed' }] }),
      other(42, { title: 'Plant a tree', project: { id: 7101, path: 'robin/trees' }, reviewers: [{ user: home, state: 'unreviewed' }] }),
    ]
  })
  return fake
}

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const band = (page: Page) => page.locator('.band')
const name = (page: Page) => band(page).locator('.account-name')
/** Without the letter of a person who has no picture. */
const who = (page: Page) => name(page).locator('.cut')
const bar = (page: Page, user: User) => page.locator('.status-bar').getByText(`gitlab.com · @${user.username}`, { exact: true })
const row = (page: Page, user: User) => page.getByRole('group', { name: `@${user.username}`, exact: true })
const list = (page: Page) => page.locator('.overview .mr-row')
const recent = (page: Page) => page.getByRole('region', { name: 'Recently opened' })
const goSettings = (page: Page) => band(page).getByRole('button', { name: 'Settings', exact: true }).click()
const goList = (page: Page) => band(page).getByRole('button', { name: 'Merge requests', exact: true }).click()
const refuses = (page: Page) => page.getByRole('main', { name: 'Cannot open the merge request' })

/** Adds an account from Settings, in the browser that opens. */
async function add(run: Run, user: User) {
  const { page } = run
  await goSettings(page)
  await button(page, 'Add another account').click()
  run.oauth.browser = user
  await signIn(run, button(page, 'Open in the browser'))
  await expect(page.getByText(`@${user.username} is signed in.`)).toBeInViewport({ ratio: 1 })
}
async function two(fake: Fake, folder = newFolder(), env: Record<string, string> = {}) {
  const run = await start(folder, fake, env)
  await add(run, home)
  await goList(run.page)
  await expect(who(run.page)).toHaveText('@robin')
  return run
}
async function pick(page: Page, user: User) {
  await name(page).click()
  // Exact, because @robin is also the start of @robin-home.
  const its = page.getByText(`@${user.username}`, { exact: true })
  await page.getByRole('group', { name: 'Accounts', exact: true }).getByRole('button').filter({ has: its }).click()
  await expect(who(page)).toHaveText(`@${user.username}`)
}
async function openLink(page: Page, address = link) {
  await page.getByLabel('Link to a merge request').fill(address)
  await button(page, 'Open').click()
}
async function openReview(page: Page) {
  await openLink(page)
  await expect(page.locator('.files-tab')).toBeVisible()
}
async function comment(page: Page, file: string) {
  await openFile(page, file)
  await page.getByText(`${file.replace('.ts', '')}(20)`).first().click()
  await page.keyboard.press('c')
  return page.getByRole('textbox', { name: 'Comment on line 5' })
}
const finish = async (page: Page) => {
  await page.locator('.top').getByRole('button', { name: /^Finish review/ }).click()
  return page.getByRole('dialog', { name: 'Finish review' })
}
/** Who asked GitLab something since this moment in the log. */
const askers = (fake: Fake, since: number) => [...new Set(fake.log().slice(since).map((l) => l.user))]
/** Where the name stands in the band, and whether all of it can be read. */
const place = (page: Page) => name(page).evaluate((e) => {
  const [box, band, words] = [e.getBoundingClientRect(), e.closest('.band')!.getBoundingClientRect(), e.querySelector('.cut')!]
  return { left: Math.round(box.left), right: Math.round(box.right), inside: box.left >= band.left && box.right <= band.right, whole: words.scrollWidth <= words.clientWidth }
})
/** Whether the grey words in an empty field are on the screen. Without them it must look the same. */
const hintShows = async (field: Locator) => {
  const now = await field.screenshot()
  const hint = await field.getAttribute('placeholder')
  await field.evaluate((e: HTMLInputElement) => (e.placeholder = ''))
  const without = await field.screenshot()
  await field.evaluate((e: HTMLInputElement, hint) => (e.placeholder = hint), hint!)
  return !now.equals(without)
}

test.describe('The name of the account', () => {
  test('One account: the band and every place that sends stay as they were, and the status bar names the account', async () => {
    const fake = createFake(files)
    const { page } = await start(newFolder(), fake)
    await expect(bar(page, robin)).toBeVisible()
    await expect(name(page)).toHaveCount(0)
    await goSettings(page)
    await expect(name(page)).toHaveCount(0)
    await goList(page)
    await openReview(page)
    await expect(name(page)).toHaveCount(0)
    await expect(bar(page, robin)).toBeVisible()
    await (await comment(page, 'worker.ts')).fill('Why 20?')
    await expect(page.locator('.composer header')).toHaveCount(0)
    await button(page, 'Add to review').click()
    await expect(page.locator('main .pending')).toContainText('You')
    const panel = await finish(page)
    await expect(panel.getByRole('button', { name: 'Approve', exact: true })).toBeVisible()
    await expect(page.locator('body')).not.toContainText(/as @robin/i)
    await picture(page, 'accounts-one-review')
  })

  for (const width of [1440, 700]) {
    test(`Name on every screen, Not a choice in a merge request, Narrow window: at ${width} px it stands at the same place`, async () => {
      const { page } = await two(twoLists(), newFolder(), { CAIRN_WIDTH: String(width) })
      const small = width === 700
      /** On a small window only the icon is left. It is still a field with a name, and a click opens the search. */
      const search = async (name: string) => {
        const field = band(page).getByRole('searchbox', { name, exact: true })
        const box = (await band(page).locator('.band-search').boundingBox())!
        await expect(band(page).locator('.band-search svg')).toBeVisible()
        if (small) expect(Math.round(box.width)).toBe(Math.round(box.height))
        else expect(box.width).toBeGreaterThan(2 * box.height)
        await expect(field).toHaveCSS('opacity', small ? '0' : '1')
        await field.click()
        await expect(page.getByRole('combobox', { name: 'Search anything' })).toBeFocused()
        await page.keyboard.press('Escape')
        await expect(page.getByRole('dialog', { name: 'Search anything' })).toBeHidden()
      }
      const first = await place(page)
      expect(first).toMatchObject({ inside: true, whole: true })
      await expect(name(page)).toHaveRole('button')
      const field = page.getByLabel('Link to a merge request')
      await expect(field).toBeVisible()
      // A field to type in, and at 700 px without words that are cut.
      expect((await field.boundingBox())!.width).toBeGreaterThan(80)
      expect(await hintShows(field)).toBe(!small)
      await picture(page, `accounts-name-list-${width}`)
      await goSettings(page)
      expect(await place(page)).toEqual(first)
      await expect(name(page)).toHaveRole('button')
      await search('Search, or paste a GitLab link')
      await goList(page)
      await openReview(page)
      expect(await place(page)).toEqual(first)
      await expect(band(page).locator('.band-path')).toBeVisible({ visible: !small })
      await expect(bar(page, robin)).toBeVisible()
      await expect(band(page).getByRole('button', { name: /@robin/ })).toHaveCount(0)
      await expect(name(page)).toHaveAttribute('title', /stays with the account that opened it.*in the list of merge requests/)
      await picture(page, `accounts-name-review-${width}`)
      await search('Search files and words')
    })
  }

  test('Long name: its end is cut, the tooltip has all of it, and nothing leaves the window', async () => {
    const long = { ...robin, username: 'robin-of-the-parcels-and-returns-department' }
    const fake = twoLists()
    fake.change((s) => {
      s.me = long
      s.closed = {}
    })
    const folder = newFolder()
    for (const width of ['1440', '700']) {
      const run = await start(folder, fake, { CAIRN_WIDTH: width })
      const { page } = run
      if (width === '1440') await add(run, home)
      await goList(page)
      await expect(name(page)).toContainText(`@${long.username}`)
      const inside = async () => {
        expect(await place(page)).toMatchObject({ inside: true, whole: false })
        await expect(name(page)).toHaveAttribute('title', new RegExp(`@${long.username}`))
        // The last one of the band, and still in it. So everything before it is too.
        expect(await band(page).evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0)
      }
      await inside()
      await openReview(page)
      await inside()
      const panel = await finish(page)
      expect(await panel.evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0)
      await picture(page, `accounts-long-name-${width}`)
      await close(run.app)
    }
  })
})

test.describe('Add an account', () => {
  test('Help before the browser opens, Add a second account, Several accounts: both are there, also after a restart, and the list does not change', async () => {
    const fake = twoLists()
    const folder = newFolder()
    const run = await start(folder, fake)
    const { page } = run
    await expect(list(page)).toHaveCount(1)
    await goSettings(page)
    await button(page, 'Add another account').click()
    const help = page.getByRole('group', { name: 'Add another account' })
    await expect(help).toContainText('Your browser may still be signed in as @robin. GitLab shows the name before you allow cairn.')
    await expect(help.getByRole('button')).toHaveText(['Copy the address', 'Open in the browser'])
    expect(run.oauth.browser).toBe(robin)
    // It opens below its button, so it moves into view.
    await expect(help.getByRole('button', { name: 'Open in the browser' })).toBeInViewport({ ratio: 1 })
    await picture(page, 'accounts-add-help')
    await button(page, 'Add another account').click()
    await expect(help).toHaveCount(0)
    await add(run, home)
    const both = async (page: Page) => {
      for (const user of [robin, home]) {
        await expect(row(page, user)).toContainText('gitlab.com, signed in')
        await expect(row(page, user).getByRole('button')).toHaveText(['Sign out', 'Remove everything of this account', 'Check connection'])
      }
      await row(page, home).getByRole('button', { name: 'Check connection' }).click()
      await expect(row(page, home).getByRole('status')).toHaveText('The connection works. Signed in as Robin at home (@robin-home).')
    }
    await both(page)
    await picture(page, 'accounts-settings')
    await goList(page)
    await expect(who(page)).toHaveText('@robin')
    await expect(list(page)).toHaveText([/Count parcels/])
    await close(run.app)
    const next = await start(folder, fake)
    await expect(who(next.page)).toHaveText('@robin')
    await goSettings(next.page)
    await both(next.page)
  })

  test('Copy after the browser opened, Address in a private window: the same sign-in gives the account of that window', async () => {
    const run = await start(newFolder(), twoLists())
    const { app, page, oauth } = run
    await app.evaluate(({ shell, clipboard }) => {
      ;(globalThis as any).__opened = []
      shell.openExternal = async (url: string) => void (globalThis as any).__opened.push(url)
      clipboard.clear()
    })
    await goSettings(page)
    await button(page, 'Add another account').click()
    await button(page, 'Open in the browser').click()
    await expect(page.getByText('Waiting for your browser.')).toBeVisible()
    const opened = () => app.evaluate(() => (globalThis as any).__opened as string[])
    await expect.poll(async () => (await opened()).length).toBe(1)
    await button(page, 'Copy the address').click()
    await expect(page.getByText('The address is on the clipboard.')).toBeVisible()
    const copied = () => app.evaluate(({ clipboard }) => clipboard.readText())
    await expect.poll(copied).toBe((await opened())[0])
    expect(new URL(await copied()).origin).toBe(oauth.url)
    // The private window.
    oauth.browser = home
    expect(await (await fetch(await copied())).text()).toContain('You are signed in')
    await expect(row(page, home)).toContainText('gitlab.com, signed in')
    await expect(row(page, robin)).toContainText('gitlab.com, signed in')
    expect(await opened()).toHaveLength(1)
  })

  test('This account is already here: cairn says so and shows the way, and a text that is not sent stays', async () => {
    const run = await start(newFolder(), twoLists())
    const { page, oauth } = run
    await openReview(page)
    await (await comment(page, 'worker.ts')).fill('Not ready yet')
    await expect(page.locator('.rail .file', { hasText: 'worker.ts' })).toContainText('Not sent')
    await button(page, 'Merge requests').click()
    await goSettings(page)
    await button(page, 'Add another account').click()
    oauth.browser = robin
    await signIn(run, button(page, 'Open in the browser'))
    await expect(page.getByRole('alert')).toContainText('This is @robin, who is already in cairn.')
    await expect(button(page, 'Copy the address')).toBeInViewport({ ratio: 1 })
    await expect(page.getByRole('group', { name: /^@/ })).toHaveCount(1)
    await expect(name(page)).toHaveCount(0)
    await row(page, robin).getByRole('button', { name: 'Check connection' }).click()
    await expect(row(page, robin).getByRole('status')).toContainText('The connection works.')
    await goList(page)
    await openReview(page)
    await toFiles(page)
    await expect(page.locator('.rail .file', { hasText: 'worker.ts' })).toContainText('Not sent')
  })

  test('The second sign-in fails: after a refusal and after Stop, the first account is still signed in', async () => {
    const run = await start(newFolder(), twoLists())
    const { page, oauth } = run
    await goSettings(page)
    await button(page, 'Add another account').click()
    oauth.browser = home
    oauth.deny = true
    await signIn(run, button(page, 'Open in the browser')).catch(() => {})
    await expect(page.getByRole('alert')).toContainText('You did not give cairn access')
    await expect(page.getByRole('alert')).toBeInViewport({ ratio: 1 })
    oauth.deny = false
    await button(page, 'Copy the address').click()
    await button(page, 'Stop').click()
    await expect(button(page, 'Copy the address')).toBeVisible()
    await expect(button(page, 'Stop')).toHaveCount(0)
    await expect(page.getByRole('group', { name: /^@/ })).toHaveCount(1)
    await row(page, robin).getByRole('button', { name: 'Check connection' }).click()
    await expect(row(page, robin).getByRole('status')).toContainText('The connection works.')
  })
})

test.describe('Choose the account of the list', () => {
  test('Choose another account, Names in the choice, Recent list: everything on the screen is of that account, without a new page', async () => {
    const fake = twoLists()
    const folder = newFolder()
    const run = await two(fake, folder)
    const { page } = run
    await page.evaluate(() => ((window as any).samePage = true))
    const search = page.getByRole('dialog', { name: 'Search anything' })
    await openReview(page)
    await button(page, 'Merge requests').click()
    await expect(recent(page).locator('li')).toHaveCount(1)
    await page.keyboard.press('ControlOrMeta+K')
    await expect(search).toContainText('Send failed parcels again')
    await page.keyboard.press('Escape')
    await name(page).click()
    const menu = page.getByRole('group', { name: 'Accounts', exact: true })
    await expect(menu.getByRole('button')).toHaveText([/@robin\s*gitlab\.com$/, /@robin-home\s*gitlab\.com$/])
    await expect(menu.getByRole('button', { pressed: true })).toHaveText(/@robin\s*gitlab\.com$/)
    await expect(menu.getByRole('button', { pressed: true }).locator('.account-mark')).toBeVisible()
    await expect(menu.locator('.account-mark')).toHaveCount(1)
    await picture(page, 'accounts-menu')
    await page.keyboard.press('Escape')
    await expect(menu).toBeHidden()
    await pick(page, home)
    await test.step('The mark goes with the choice', async () => {
      await name(page).click()
      await expect(menu.locator('.account-mark')).toHaveCount(1)
      await expect(menu.getByRole('button', { pressed: true }).filter({ has: page.locator('.account-mark') })).toContainText('@robin-home')
      await page.keyboard.press('Escape')
      await expect(menu).toBeHidden()
    })
    await expect(bar(page, home)).toBeVisible()
    await expect(list(page)).toHaveCount(2)
    await expect(page.locator('main')).not.toContainText('Count parcels')
    await expect(recent(page).locator('li')).toHaveCount(0)
    await page.keyboard.press('ControlOrMeta+K')
    await expect(search).toContainText('Find on this page')
    await expect(search).not.toContainText('Send failed parcels again')
    await page.keyboard.press('Escape')
    await test.step('Back and forth: the list is there at once, while GitLab does not answer', async () => {
      fake.change((s) => (s.hold = 'graphql'))
      await pick(page, robin)
      await expect(list(page)).toHaveText([/Count parcels/])
      await expect(recent(page).locator('li')).toHaveCount(1)
      await pick(page, home)
      await expect(list(page)).toHaveCount(2)
      fake.change((s) => (s.hold = undefined))
    })
    expect(await page.evaluate(() => (window as any).samePage)).toBe(true)
    await test.step('The choice stays after a restart, and the stored list says that it is stored', async () => {
      await expect(page.locator('.status-bar')).not.toContainText('Checking')
      await close(run.app)
      fake.change((s) => (s.hold = 'graphql'))
      const next = await start(folder, fake)
      await expect(who(next.page)).toHaveText('@robin-home')
      await expect(list(next.page)).toHaveCount(2)
      await pick(next.page, robin)
      await expect(list(next.page)).toHaveText([/Count parcels/])
      await expect(next.page.locator('.status-bar')).toContainText('Stored')
      fake.change((s) => (s.hold = undefined))
      await expect(next.page.locator('.status-bar')).not.toContainText('Stored')
    })
  })

  test('Find on the page: Cmd+F closes "Search anything" and gets the focus, also after another account was chosen', async () => {
    const { page } = await two(twoLists())
    const find = async () => {
      await page.keyboard.press('ControlOrMeta+k')
      await expect(page.getByRole('combobox', { name: 'Search anything' })).toBeFocused()
      await page.keyboard.press('ControlOrMeta+f')
      await expect(page.getByRole('dialog', { name: 'Search anything' })).toBeHidden()
      const words = page.getByRole('textbox', { name: 'Find on this page' })
      await expect(words).toBeFocused()
      // The keys go to the bar, and not to the page behind it.
      await page.keyboard.type('plant')
      await expect(words).toHaveValue('plant')
      await page.keyboard.press('Escape')
      await expect(words).toHaveCount(0)
    }
    await find()
    await pick(page, home)
    await find()
  })

  test('Slow answer of the other account, Account that the user leaves: it never shows in the new list, and nothing new starts for the old one', async () => {
    const fake = twoLists()
    const run = await two(fake)
    const { page, oauth } = run
    await pick(page, home)
    await expect(list(page)).toHaveCount(2)
    await pick(page, robin)
    await expect(list(page)).toHaveCount(1)
    await expect(page.locator('.status-bar')).not.toContainText('Checking')
    fake.change((s) => (s.hold = 'graphql'))
    const before = oauth.graphql.length
    await button(page, 'Refresh').click()
    await expect.poll(() => oauth.graphql.length).toBeGreaterThan(before)
    const { authorization } = oauth.graphql.at(-1)!
    const asRobin = () => [...oauth.api, ...oauth.graphql].filter((r) => r.authorization === authorization).length
    await pick(page, home)
    const then = asRobin()
    // Every change of the page is seen, also one that is gone a moment later.
    await page.evaluate(() => {
      ;(window as any).leaked = false
      new MutationObserver(() => ((window as any).leaked ||= document.querySelector('main')!.textContent!.includes('Count parcels'))).observe(document.body, { subtree: true, childList: true, characterData: true })
    })
    fake.change((s) => (s.hold = undefined))
    await expect(page.locator('.status-bar')).not.toContainText('Checking')
    await button(page, 'Refresh').click()
    await expect(page.locator('.status-bar')).not.toContainText('Checking')
    await expect(list(page)).toHaveCount(2)
    expect(await page.evaluate(() => (window as any).leaked)).toBe(false)
    expect(asRobin()).toBe(then)
  })

  test('Account that is not on the screen: no request goes out for it', async () => {
    const fake = twoLists()
    const { page } = await two(fake)
    await expect(list(page)).toHaveCount(1)
    const since = fake.log().length
    for (let n = 0; n < 3; n++) {
      const before = fake.log().length
      await page.evaluate(() => window.dispatchEvent(new Event('focus')))
      await button(page, 'Refresh').click()
      await expect.poll(() => fake.log().length).toBeGreaterThan(before)
    }
    await openReview(page)
    await button(page, 'Merge requests').click()
    expect(askers(fake, since)).toEqual(['robin'])
  })

  test('Offline: the stored list and the recent list of the other account show', async () => {
    const fake = twoLists()
    const { page } = await two(fake)
    await pick(page, home)
    await expect(list(page)).toHaveCount(2)
    await openReview(page)
    await button(page, 'Merge requests').click()
    await pick(page, robin)
    await expect(list(page)).toHaveCount(1)
    fake.change((s) => (s.faults = [{ match: '', times: 9999, act: 'drop' }]))
    await page.context().setOffline(true)
    await pick(page, home)
    await expect(list(page)).toHaveCount(2)
    await expect(recent(page).locator('li')).toHaveCount(1)
    await expect(page.locator('.status-bar')).toContainText('You are offline. You can read on.')
    await expect(page.locator('.status-bar')).toContainText('gitlab.com · @robin-home')
    await picture(page, 'accounts-offline')
    await page.context().setOffline(false)
  })

  test('Projects that are off, Projects of one account: the choice is of the account on the screen', async () => {
    const fake = twoLists()
    const { page } = await two(fake)
    await pick(page, home)
    await expect(list(page)).toHaveCount(2)
    await goSettings(page)
    const projects = page.getByRole('region', { name: 'Projects', exact: true })
    await expect(projects).toContainText('the list of @robin-home')
    await expect(projects.locator('.project-name')).toHaveText(['robin/garden', 'robin/trees'])
    await projects.getByRole('switch', { name: /robin\/garden/ }).or(projects.getByLabel(/robin\/garden/)).first().click()
    await pick(page, robin)
    await expect(projects).toContainText('the list of @robin.')
    await expect(projects.locator('.project-name')).toHaveText(['parcels/web'])
    await goList(page)
    await expect(list(page)).toHaveText([/Count parcels/])
    await pick(page, home)
    await expect(list(page)).toHaveText([/Plant a tree/])
  })
})

test.describe('Send as a clear account', () => {
  test('Comment, Finish review: each place says who sends, and GitLab gets it from that person', async () => {
    const fake = twoLists()
    const { page } = await two(fake)
    await openReview(page)
    const field = await comment(page, 'worker.ts')
    await expect(page.locator('.composer header')).toHaveText(/You, as @robin$/)
    await field.fill('Why 20?')
    await picture(page, 'accounts-comment')
    await button(page, 'Send now').click()
    await expect(page.locator('.thread', { hasText: 'Why 20?' })).toBeVisible()
    await (await comment(page, 'limits.ts')).fill('Why here?')
    await button(page, 'Add to review').click()
    await expect(page.locator('main .pending')).toContainText('You, as @robin')
    const panel = await finish(page)
    await expect(panel).toContainText('Sends as @robin')
    await expect(panel.getByRole('button', { name: 'Comment', exact: true })).toBeVisible()
    await picture(page, 'accounts-finish')
    await panel.getByRole('button', { name: 'Approve as @robin' }).click()
    await expect(panel).toBeHidden()
    const writes = fake.writes()
    expect(writes.length).toBeGreaterThan(2)
    expect([...new Set(writes.map((w) => w.user))]).toEqual(['robin'])
    expect(fake.state.approvals.by).toMatchObject([{ id: robin.id }])
  })

  test('Merge: the dialog names the account, and GitLab gets it from that person', async () => {
    const fake = twoLists()
    fake.change((s) => {
      s.mr.author = home
      Object.assign(s.mr, { detailed_merge_status: 'mergeable', has_conflicts: false, blocking_discussions_resolved: true, head_pipeline: { id: 10477, status: 'success' } })
    })
    const { page } = await two(fake)
    await pick(page, home)
    await openReview(page)
    await page.locator('.checks-card summary').click()
    await page.getByRole('button', { name: 'Merge', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Merge this merge request' })
    await expect(dialog).toContainText('Merges as @robin-home')
    await picture(page, 'accounts-merge')
    await dialog.getByRole('button', { name: 'Merge now' }).click()
    await expect.poll(() => fake.state.mr.state).toBe('merged')
    expect(fake.writes().map((w) => w.user)).toEqual(['robin-home'])
  })

  test('Same merge request as both accounts, in one page: what is not sent stays with its writer', async () => {
    const fake = twoLists()
    const { page } = await two(fake)
    await openReview(page)
    await (await comment(page, 'worker.ts')).fill('Not ready, says robin')
    await expect(page.locator('.rail .file', { hasText: 'worker.ts' })).toContainText('Not sent')
    await button(page, 'Merge requests').click()
    await pick(page, home)
    await openReview(page)
    await toFiles(page)
    await expect(page.locator('.rail')).not.toContainText(/Pending|Not sent/)
    await (await comment(page, 'worker.ts')).fill('Fine, says home')
    await expect(page.locator('.composer header')).toHaveText(/You, as @robin-home$/)
    await button(page, 'Send now').click()
    await expect(page.locator('.thread', { hasText: 'Fine, says home' })).toBeVisible()
    expect(fake.writes().map((w) => w.user)).toEqual(['robin-home'])
    await button(page, 'Merge requests').click()
    await pick(page, robin)
    await openReview(page)
    await openFile(page, 'worker.ts')
    await expect(page.getByRole('textbox', { name: 'Comment on line 5' }).or(page.locator('main .composer')).first()).toBeVisible()
    await expect(page.locator('.rail .file', { hasText: 'worker.ts' })).toContainText('Not sent')
  })
})

test.describe('Which account opens a link', () => {
  test('The account on the screen has access: it opens with that account, also when the other one can too', async () => {
    const fake = twoLists()
    const { page } = await two(fake)
    const since = fake.log().length
    await openReview(page)
    await expect(who(page)).toHaveText('@robin')
    expect(askers(fake, since)).toEqual(['robin'])
  })

  test('Another account has access, Back to the list: the user chooses, that account sends, and the list stays', async () => {
    const fake = twoLists()
    fake.change((s) => (s.closed = { robin: ['parcels/api', garden.path] }))
    const { page } = await two(fake)
    const since = fake.log().length
    await openLink(page)
    await expect(refuses(page)).toContainText(`@robin cannot open ${other12}`)
    await expect(refuses(page)).toContainText('@robin-home can.')
    await expect(refuses(page).getByRole('button')).toHaveText(['Open as @robin-home', 'Back'])
    await expect(who(page)).toHaveText('@robin')
    expect(fake.log().slice(since).filter((l) => l.user === 'robin-home')).toHaveLength(1)
    await picture(page, 'accounts-no-access')
    await button(page, 'Open as @robin-home').click()
    await expect(page.locator('.files-tab')).toBeVisible()
    await expect(who(page)).toHaveText('@robin-home')
    await expect(bar(page, home)).toBeVisible()
    await (await comment(page, 'queue.ts')).fill('Fine, says home')
    await button(page, 'Send now').click()
    await expect(page.locator('.thread', { hasText: 'Fine, says home' })).toBeVisible()
    expect(fake.writes().map((w) => w.user)).toEqual(['robin-home'])
    await button(page, 'Merge requests').click()
    await expect(who(page)).toHaveText('@robin')
    await expect(bar(page, robin)).toBeVisible()
    await expect(recent(page).locator('li')).toHaveCount(0)
  })

  test('Back while it opens: the answer that comes later changes nothing on the screen', async () => {
    const fake = twoLists()
    fake.change((s) => (s.closed = { robin: ['parcels/api', garden.path] }))
    const { page } = await two(fake)
    await openLink(page)
    await expect(button(page, 'Open as @robin-home')).toBeVisible()
    fake.change((s) => (s.hold = 'merge_requests/12'))
    await button(page, 'Open as @robin-home').click()
    await expect(button(page, 'Opening')).toBeVisible()
    await button(page, 'Back').click()
    await expect(refuses(page)).toHaveCount(0)
    await goSettings(page)
    await expect(row(page, robin)).toBeVisible()
    // Every change of the page is seen, also one that is gone a moment later.
    await page.evaluate(() => {
      ;(window as any).opened = false
      new MutationObserver(() => ((window as any).opened ||= !!document.querySelector('.files-tab'))).observe(document.body, { subtree: true, childList: true })
    })
    const recentOfHome = () => page.evaluate(async (key) => (await (window as any).cairn.recent(key)).value.length, homeKey)
    expect(await recentOfHome()).toBe(0)
    fake.change((s) => (s.hold = undefined))
    // Main puts it in the recent list right before it answers. So after this, the window has the answer.
    await expect.poll(recentOfHome).toBe(1)
    await expect(row(page, robin)).toBeVisible()
    await expect(who(page)).toHaveText('@robin')
    await goList(page)
    await expect(bar(page, robin)).toBeVisible()
    // The link is still in the field, and it also filters the list.
    await page.getByLabel('Link to a merge request').fill('')
    await expect(list(page)).toHaveText([/Count parcels/])
    expect(await page.evaluate(() => (window as any).opened)).toBe(false)
  })

  test('Several other accounts have access, No account has access: a button for each that can, or every name that was tried', async () => {
    const fake = twoLists()
    fake.change((s) => (s.closed = { robin: ['parcels/api'] }))
    const run = await two(fake)
    const { page } = run
    await add(run, sam)
    await goList(page)
    await openLink(page)
    await expect(refuses(page)).toContainText('@robin-home and @sam can.')
    await expect(refuses(page).getByRole('button')).toHaveText(['Open as @robin-home', 'Open as @sam', 'Back'])
    await button(page, 'Back').click()
    fake.change((s) => (s.closed = { robin: ['parcels/api'], 'robin-home': ['parcels/api'], sam: ['parcels/api'] }))
    await openLink(page)
    await expect(refuses(page)).toContainText('It does not exist, or @robin, @robin-home and @sam have no access.')
    await expect(refuses(page).getByRole('button')).toHaveText(['Back'])
    await test.step('Choosing another account takes the question away', async () => {
      await pick(page, home)
      await expect(refuses(page)).toHaveCount(0)
      await pick(page, robin)
      await expect(refuses(page)).toHaveCount(0)
    })
  })

  test('An account that cannot answer: cairn names it, and does not say that it has no access', async () => {
    const fake = twoLists()
    fake.change((s) => (s.closed = { robin: ['parcels/api'] }))
    const { page, oauth } = await two(fake)
    oauth.end(home)
    await openLink(page)
    await expect(refuses(page)).toContainText('cairn could not look as @robin-home.')
    await expect(refuses(page)).toContainText('It does not exist, or @robin has no access.')
    await expect(refuses(page).getByRole('button')).toHaveText(['Back'])
    await button(page, 'Back').click()
    await test.step('One login ends: the choice and Settings say it, and @robin reads on', async () => {
      await name(page).click()
      await expect(page.getByRole('group', { name: 'Accounts', exact: true }).getByRole('button', { name: /@robin-home/ })).toContainText('sign in again')
      await page.keyboard.press('Escape')
      await goSettings(page)
      await expect(row(page, home)).toContainText('the login has ended')
      await expect(row(page, home).getByRole('button', { name: 'Sign in again as @robin-home' })).toBeVisible()
      await goList(page)
      // The link is still in the field, and it also filters the list.
      await page.getByLabel('Link to a merge request').fill('')
      await expect(list(page)).toHaveText([/Count parcels/])
    })
  })

  test('Not a question of access: without a connection, or when the login ended, no other account is asked', async () => {
    const fake = twoLists()
    const { page, oauth } = await two(fake)
    fake.change((s) => (s.faults = [{ match: 'merge_requests/12', times: 9999, act: 'drop' }]))
    const since = fake.log().length
    await openLink(page)
    await expect(page.getByRole('alert').first()).toBeVisible()
    await expect(refuses(page)).toHaveCount(0)
    fake.change((s) => (s.faults[0].match = 'never'))
    oauth.end(robin)
    await openLink(page)
    await expect(button(page, 'Sign in again as @robin').first()).toBeVisible()
    await expect(refuses(page)).toHaveCount(0)
    expect(askers(fake, since)).toEqual(['robin'])
  })
})

test('Login ends while reading, Sign in again as someone else: the page and its text stay with @robin', async () => {
  const fake = twoLists()
  const run = await two(fake)
  const { page, oauth } = run
  await openReview(page)
  const field = await comment(page, 'worker.ts')
  await field.fill('Why 20, asks robin')
  oauth.end(robin)
  await button(page, 'Refresh').click()
  const banner = page.locator('.banner')
  await expect(banner).toContainText('has ended')
  await expect(field).toHaveValue('Why 20, asks robin')
  const since = fake.log().length
  oauth.browser = home
  await signIn(run, banner.getByRole('button', { name: 'Sign in again as @robin' }))
  await expect(banner).toContainText('This is @robin-home. @robin must still sign in.')
  await expect(field).toHaveValue('Why 20, asks robin')
  await expect(who(page)).toHaveText('@robin')
  await picture(page, 'accounts-someone-else')
  // Only the question who this is.
  expect(fake.log().slice(since).map((l) => `${l.user} ${l.path}`)).toEqual(['robin-home user'])
  oauth.browser = robin
  await signIn(run, banner.getByRole('button', { name: 'Sign in again as @robin' }))
  await expect(banner).toHaveCount(0)
  await button(page, 'Send now').click()
  await expect(page.locator('.thread', { hasText: 'Why 20, asks robin' })).toBeVisible()
  expect(fake.writes().map((w) => w.user)).toEqual(['robin'])
})

test.describe('Sign out', () => {
  test('What signing out leaves, Sign out with words, Sign out of the account on the screen: the words say what stays and whose list it is', async () => {
    const fake = twoLists()
    const { page, oauth } = await two(fake)
    await openReview(page)
    for (const file of ['worker.ts', 'limits.ts']) await (await comment(page, file)).fill(`Not ready yet, in ${file}`)
    await expect(button(page, /sign out/i)).toHaveCount(0)
    await button(page, 'Merge requests').click()
    await expect(button(page, /sign out/i)).toHaveCount(0)
    await goSettings(page)
    await expect(button(page, 'Sign out')).toHaveCount(2)
    await expect(row(page, robin)).toContainText('2 texts that you did not send stay on this computer until you sign in again.')
    await expect(row(page, home)).not.toContainText('did not send')
    const [out, check] = await Promise.all(['Sign out', 'Check connection'].map((n) => row(page, robin).getByRole('button', { name: n }).boundingBox()))
    // Not next to each other, so a click that misses does not sign out.
    expect(check!.x - (out!.x + out!.width)).toBeGreaterThan(100)
    await signOut(page)
    await expect(row(page, robin).getByRole('status')).toHaveText('@robin is signed out. The list is now of @robin-home.')
    await expect(row(page, robin).getByRole('button')).toHaveText(['Sign in again as @robin', 'Remove everything of this account'])
    await expect(row(page, robin)).toContainText('2 texts that you did not send stay')
    await expect(row(page, home)).toContainText('gitlab.com, signed in')
    expect(oauth.revoked.length).toBeGreaterThan(0)
    // One account is left, so no name in the band.
    await expect(name(page)).toHaveCount(0)
    await picture(page, 'accounts-signed-out-of-one')
    await goList(page)
    await expect(bar(page, home)).toBeVisible()
    await expect(list(page)).toHaveCount(2)
  })

  test('Signing out fails: the row stays signed in and says what went wrong', async () => {
    const { app, page } = await start(newFolder(), twoLists())
    await goSettings(page)
    await app.evaluate(({ ipcMain }) => {
      ipcMain.removeHandler('signOut')
      ipcMain.handle('signOut', () => ({ ok: false, problem: { kind: 'other', message: 'Something went wrong in cairn itself.' } }))
    })
    await row(page, robin).getByRole('button', { name: 'Sign out' }).click()
    await expect(row(page, robin).getByRole('status')).toHaveText('Something went wrong in cairn itself.')
    await expect(row(page, robin)).toContainText('gitlab.com, signed in')
    await expect(row(page, robin).getByRole('button', { name: 'Sign out' })).toBeEnabled()
  })

  test('Sign out of one account: the other one stays on the screen, and the texts come back with the login', async () => {
    const fake = twoLists()
    const run = await two(fake)
    const { page, oauth } = run
    await pick(page, home)
    await openReview(page)
    await (await comment(page, 'worker.ts')).fill('Not ready, says home')
    await button(page, 'Merge requests').click()
    await pick(page, robin)
    await signOut(page, home.username)
    await expect(row(page, home).getByRole('status')).toHaveText('@robin-home is signed out.')
    await expect(row(page, home)).toContainText('1 text that you did not send stays on this computer')
    await expect(bar(page, robin)).toBeVisible()
    oauth.browser = home
    await signIn(run, button(page, 'Sign in again as @robin-home'))
    await expect(row(page, home)).toContainText('gitlab.com, signed in')
    await pick(page, home)
    await goList(page)
    await openReview(page)
    await toFiles(page)
    await expect(page.locator('.rail .file', { hasText: 'worker.ts' })).toContainText('Not sent')
  })
})

test('Switch account from Search anything: the other account by its name, and not in a merge request', async () => {
  const { page } = await two(twoLists())
  const switchTo = async (user: User) => {
    await page.keyboard.press('ControlOrMeta+k')
    await page.getByRole('combobox', { name: 'Search anything' }).fill(user.username)
    await expect(page.getByRole('listbox', { name: 'Results' }).locator('.sa-name')).toHaveText([`Switch to @${user.username}`])
    await page.keyboard.press('Enter')
    await expect(who(page)).toHaveText(`@${user.username}`)
  }
  await switchTo(home)
  await switchTo(robin)
  await openReview(page)
  await page.keyboard.press('ControlOrMeta+k')
  await page.getByRole('combobox', { name: 'Search anything' }).fill('switch')
  await expect(page.getByRole('listbox', { name: 'Results' }).getByRole('group', { name: 'Actions' })).toHaveCount(0)
})

test('Settings over a review, another account added there: the review stays of its own account, with its text', async () => {
  const fake = twoLists()
  const run = await start(newFolder(), fake)
  const { page } = run
  await openReview(page)
  const field = await comment(page, 'worker.ts')
  await field.fill('Why 20?')
  await page.keyboard.press('ControlOrMeta+k')
  await page.getByRole('combobox', { name: 'Search anything' }).fill('settings')
  await page.keyboard.press('Enter')
  await button(page, 'Add another account').click()
  run.oauth.browser = home
  await signIn(run, button(page, 'Open in the browser'))
  await expect(page.getByText(`@${home.username} is signed in.`)).toBeVisible()
  await button(page, 'Back to the review').click()
  await expect(who(page)).toHaveText('@robin')
  await expect(bar(page, robin)).toBeVisible()
  await expect(field).toHaveValue('Why 20?')
  const since = fake.log().length
  await button(page, 'Refresh').click()
  await expect.poll(() => askers(fake, since)).toEqual(['robin'])
})
