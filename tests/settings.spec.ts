import { expect, type Page } from '@playwright/test'
import { close, newFolder, picture, signIn, signOut, start, test, openFile, toFiles } from './app'
import { createFake, fifty, link, people, type Files } from './fake-gitlab'
import { sample } from './sample'

// The settings page and the first run. Invented data only; the login is the one of the fake GitLab.
const screen = { CAIRN_WIDTH: '1440', CAIRN_HEIGHT: '900' }
const band = (page: Page) => page.locator('header.band')
const settings = (page: Page) => page.locator('main.settings')
const part = (page: Page, name: string) => settings(page).getByRole('region', { name, exact: true })
const goSettings = async (page: Page) => {
  await band(page).getByRole('button', { name: 'Settings', exact: true }).click()
  await expect(settings(page).getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible()
}
const goList = (page: Page) => band(page).getByRole('button', { name: 'Merge requests', exact: true }).click()
const theme = (page: Page, name: string) => part(page, 'Theme').getByRole('button', { name: new RegExp(`^${name}`) })
const css = (page: Page, selector: string, property: string) => page.locator(selector).first().evaluate((e, p) => getComputedStyle(e).getPropertyValue(p).trim(), property)
const root = (page: Page) => page.evaluate(() => ({ theme: document.documentElement.dataset.theme, text: document.documentElement.dataset.text }))
const files: Files = { 'src/send.ts': { old: 'const tries = 1\n', new: 'const tries = 8\n' }, 'docs/plan.md': { old: '# Plan\n', new: '# Plan\n\nSend again.\n' } }

test.describe('Choose a theme', () => {
  test('Open settings, Pick a theme, Theme after a restart: Light at once, Lavender after a restart', async () => {
    const at = newFolder()
    const fake = createFake(sample)
    let run = await start(at, fake, screen)
    let { page } = run
    await goSettings(page)
    await expect(band(page).getByRole('button', { name: 'Settings', exact: true })).toHaveAttribute('aria-current', 'page')
    await expect(part(page, 'Theme').locator('strong')).toHaveText(['Lavender', 'Black', 'Light'])
    await expect(theme(page, 'Black')).toHaveAttribute('aria-pressed', 'true')
    expect(await root(page)).toEqual({ theme: 'oled', text: 'normal' })
    await picture(page, 'settings-and-first-run-settings-oled')
    await theme(page, 'Light').click()
    await expect(theme(page, 'Light')).toHaveAttribute('aria-pressed', 'true')
    await expect(theme(page, 'Black')).toHaveAttribute('aria-pressed', 'false')
    expect(await root(page)).toEqual({ theme: 'light', text: 'normal' })
    expect(await css(page, 'body', 'background-color')).toBe('rgb(251, 251, 250)')
    expect(await css(page, 'header.band', 'background-color')).toBe('rgb(255, 255, 255)')
    expect(await css(page, ':root', 'color-scheme')).toBe('light')
    await picture(page, 'settings-and-first-run-settings-light')
    await theme(page, 'Lavender').click()
    expect(await css(page, 'body', 'background-color')).toBe('rgb(30, 27, 41)')
    await picture(page, 'settings-and-first-run-settings-lavender')
    // The list has the theme too.
    await goList(page)
    await expect(band(page).getByRole('button', { name: 'Merge requests', exact: true })).toHaveAttribute('aria-current', 'page')
    expect(await css(page, 'body', 'background-color')).toBe('rgb(30, 27, 41)')
    await page.waitForTimeout(300)
    await close(run.app)
    run = await start(at, fake, screen)
    page = run.page
    expect(await root(page)).toEqual({ theme: 'lavender', text: 'normal' })
    expect(await css(page, 'body', 'background-color')).toBe('rgb(30, 27, 41)')
  })

  test('Unknown stored theme and text size: the old dark gives Black, and a size cairn does not know gives Normal', async () => {
    const { page } = await start(newFolder(), createFake(sample), screen)
    await page.evaluate(() => {
      localStorage.setItem('theme', 'dark')
      localStorage.setItem('textSize', 'huge')
    })
    await page.reload()
    expect(await root(page)).toEqual({ theme: 'oled', text: 'normal' })
    expect(await css(page, 'body', 'background-color')).toBe('rgb(0, 0, 0)')
    await goSettings(page)
    await expect(theme(page, 'Black')).toHaveAttribute('aria-pressed', 'true')
    await expect(part(page, 'Text size').getByRole('button', { name: 'Normal' })).toHaveAttribute('aria-pressed', 'true')
  })
})

test.describe('Text size', () => {
  test('Larger text, Text size after a restart: all text and code lines grow at once, and stay', async () => {
    const at = newFolder()
    const fake = createFake(files)
    let run = await start(at, fake, screen)
    let { page } = run
    await goSettings(page)
    const example = part(page, 'Text size').locator('.text-example')
    expect(await example.evaluate((e) => getComputedStyle(e).fontSize)).toBe('16px')
    await part(page, 'Text size').getByRole('button', { name: 'Larger' }).click()
    expect(await root(page)).toEqual({ theme: 'oled', text: 'larger' })
    expect(Number.parseFloat(await css(page, 'body', 'font-size'))).toBeCloseTo(18, 1)
    expect(Number.parseFloat(await example.evaluate((e) => getComputedStyle(e).fontSize))).toBeCloseTo(20.57, 1)
    await picture(page, 'settings-and-first-run-settings-larger')
    await page.waitForTimeout(300)
    await close(run.app)
    run = await start(at, fake, screen)
    page = run.page
    expect(await root(page)).toEqual({ theme: 'oled', text: 'larger' })
    // Code grows with the text: 14 px and lines of 20 px become about 18 and 25.7 px, the same on both sides.
    await page.getByLabel('Link to a merge request').fill(link)
    await page.getByRole('button', { name: 'Open', exact: true }).click()
    await openFile(page, 'send.ts')
    const code = page.locator('[data-line]').first()
    await code.waitFor()
    const [size, height] = await code.evaluate((e) => [getComputedStyle(e).fontSize, getComputedStyle(e).lineHeight].map(Number.parseFloat))
    expect(size).toBeCloseTo(18, 1)
    expect(height).toBeCloseTo(25.71, 1)
  })
})

test.describe('Review choices', () => {
  test('Choice made on the page, Choice made while reading: one choice for the page and the review', async () => {
    const { page } = await start(newFolder(), createFake(files), screen)
    await goSettings(page)
    await expect(part(page, 'Code changes').getByRole('button', { name: 'Side by side' })).toHaveAttribute('aria-pressed', 'true')
    await part(page, 'Open files in').getByRole('button', { name: 'File tree' }).click()
    await goList(page)
    await page.getByLabel('Link to a merge request').fill(link)
    await page.getByRole('button', { name: 'Open', exact: true }).click()
    await page.locator('.top').waitFor()
    // In a merge request the band has the way back, not the places.
    await expect(band(page).getByRole('button', { name: 'Settings', exact: true })).toHaveCount(0)
    await toFiles(page)
    await expect(page.getByRole('button', { name: 'File tree' })).toHaveAttribute('aria-pressed', 'true')
    await page.getByRole('button', { name: 'Reading order', exact: true }).click()
    await openFile(page, 'send.ts')
    await page.getByRole('button', { name: 'Inline' }).click()
    await expect(page.getByRole('button', { name: 'Inline' })).toHaveAttribute('aria-pressed', 'true')
    await band(page).getByRole('button', { name: 'Merge requests', exact: true }).click()
    await goSettings(page)
    await expect(part(page, 'Code changes').getByRole('button', { name: 'Inline' })).toHaveAttribute('aria-pressed', 'true')
    await expect(part(page, 'Open files in').getByRole('button', { name: 'Reading order' })).toHaveAttribute('aria-pressed', 'true')
  })
})

test.describe('Account and skill', () => {
  test('Check the connection, Connection fails, Copy: the name of the user, then what is wrong, and the skill on the clipboard', async () => {
    const run = await start(newFolder(), createFake(sample), screen)
    const { page, app } = run
    await goSettings(page)
    const account = part(page, 'Accounts')
    await expect(account).toContainText("Uses cairn's own login in your browser.")
    await expect(account).not.toContainText('glab')
    await expect(account).not.toContainText('GitHub')
    await account.getByRole('button', { name: 'Check connection' }).click()
    await expect(account.getByRole('status')).toHaveText(`The connection works. Signed in as ${people.robin.name} (@${people.robin.username}).`)
    run.oauth.end()
    await account.getByRole('button', { name: 'Check connection' }).click()
    await expect(account.getByRole('status')).toContainText('ended')
    await expect(account.getByRole('status')).not.toContainText('The connection works')

    await app.evaluate(({ clipboard }) => clipboard.writeText(''))
    const copy = part(page, 'Reading order from your agent').getByRole('button', { name: 'Copy skill' })
    await copy.click()
    await expect(copy).toHaveClass(/copied/)
    await expect(part(page, 'Reading order from your agent').getByRole('status')).toHaveText('The skill is on the clipboard.')
    const copied = await app.evaluate(({ clipboard }) => clipboard.readText())
    expect(copied).toMatch(/^---\nname: reading-order\n/)
    expect(copied).toContain('# Reading order')
    await expect(copy).not.toHaveClass(/copied/, { timeout: 3000 })
  })
})

test.describe('Projects', () => {
  test('No list yet, Turn off a project, Turn it on again: its rows leave at the next check and come back', async () => {
    const fake = createFake(sample)
    fake.change((s) => (s.others = fifty()))
    const at = newFolder()
    let run = await start(at, fake, screen)
    let { page } = run
    // The projects are the ones of the first list.
    await expect(page.locator('.overview .mr-row')).toHaveCount(50)
    await goSettings(page)
    const projects = part(page, 'Projects')
    await expect(projects.getByRole('checkbox')).toHaveCount(14)
    const api = projects.getByRole('checkbox', { name: /^parcels\/api / })
    await expect(api).toBeChecked()
    await expect(projects.locator('li', { hasText: 'parcels/api' })).toContainText('4 open')
    await api.uncheck()
    await expect(api).not.toBeChecked()
    await part(page, 'Reading order from your agent').scrollIntoViewIfNeeded()
    await picture(page, 'settings-and-first-run-projects')
    await goList(page)
    const rows = page.locator('.overview .mr-row')
    // cairn stores the choice before it makes this shorter list.
    await expect(rows).toHaveCount(46)
    await close(run.app)
    // The choice stays after a restart.
    run = await start(at, fake, screen)
    page = run.page
    await expect(page.locator('.overview .mr-row')).toHaveCount(46)
    await goSettings(page)
    await expect(part(page, 'Projects').getByRole('checkbox', { name: /^parcels\/api / })).not.toBeChecked()
    await part(page, 'Projects').getByRole('checkbox', { name: /^parcels\/api / }).check()
    await goList(page)
    await expect(page.locator('.overview .mr-row')).toHaveCount(50)
  })

  test('No list yet: the page says when the projects show up', async () => {
    const { page } = await start(newFolder(), createFake(sample), screen, { signedOut: true })
    await goSettings(page)
    await expect(part(page, 'Projects')).toContainText('Your projects show up here after the first check of your merge requests.')
    await expect(part(page, 'Accounts')).toContainText('not signed in')
  })
})

test('Which cairn this is: the last part of the page shows the tag or the commit of the build', async () => {
  const { page } = await start(newFolder(), createFake(sample), screen)
  await goSettings(page)
  const version = part(page, 'Version')
  await version.scrollIntoViewIfNeeded()
  await expect(version.locator('strong')).toHaveText(/^(v\d+\.\d+\.\d+|Commit [0-9a-f]{8})$/)
  await expect(version).toContainText(/release/)
  // The same as "Check for Updates…" in the menu of a Mac. The build of a test has no feed, so it asks nothing.
  await version.getByRole('button', { name: 'Check for updates' }).click()
  await expect(page.getByRole('status', { name: 'Updates' })).toContainText('This build of cairn gets no updates.')
  await picture(page, 'settings-and-first-run-version')
})

test.describe('First run', () => {
  test('First start, Signed in, Signed out: the card connects to GitLab, and comes back after signing out', async () => {
    const run = await start(newFolder(), createFake(sample), screen, { signedOut: true })
    const { page } = run
    const card = page.getByRole('region', { name: 'Connect to GitLab' })
    await expect(card).toBeVisible()
    await expect(card).toContainText('cairn shows your merge requests and sends your comments. It does that as you, with your own login.')
    await expect(card).not.toContainText('glab')
    await expect(card.getByRole('button', { name: 'Sign in with GitLab' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Sign in with GitLab' })).toHaveCount(1)
    // The field and Recently opened stay below it, as before.
    await expect(page.getByLabel('Link to a merge request')).toBeEditable()
    await expect(page.getByRole('region', { name: 'Recently opened' })).toBeVisible()
    await picture(page, 'settings-and-first-run-first-run')
    await signIn(run, card.getByRole('button', { name: 'Sign in with GitLab' }))
    await expect(page.locator('.status-bar').getByText('gitlab.com · @robin')).toBeVisible()
    await expect(card).toHaveCount(0)
    await expect(page.getByRole('region', { name: 'Merge requests that need you' })).toBeVisible()
    await signOut(page)
    await expect(page.getByText('You are signed out.')).toBeVisible()
    await goList(page)
    await expect(card).toBeVisible()
    await expect(card).toContainText('You are signed out.')
  })

  test('Recently opened while signed out: the title is not cut', async () => {
    const { page } = await start(newFolder(), createFake(sample), screen)
    await page.getByLabel('Link to a merge request').fill(link)
    await page.getByRole('button', { name: 'Open', exact: true }).click()
    await expect(page.getByTestId('conversation')).toBeVisible()
    await goList(page)
    await signOut(page)
    await expect(page.getByText('You are signed out.')).toBeVisible()
    await goList(page)
    const title = page.locator('.recently .recent-title')
    await expect(title).toHaveText('Send failed parcels again !12')
    await picture(page, 'recent-signed-out')
    expect(await title.evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0)
  })
})
