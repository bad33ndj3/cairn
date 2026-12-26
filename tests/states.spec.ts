import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, type Page } from '@playwright/test'
import electron from 'electron'
import { close, launchOptions, newFolder, oauthOf, picture, start, test, openFile } from './app'
import { createFake, fifty, link, people, project, type Fake } from './fake-gitlab'
import { description, sample } from './sample'

// Rows of BUILD.md section 5 that show on a screen: no access, offline and "too many requests". Invented data only.
const size = { CAIRN_WIDTH: '1440', CAIRN_HEIGHT: '900' }
const bar = (page: Page) => page.locator('footer.status-bar')
const missing = link.replace('/12', '/77')
const noAccess = (page: Page) => page.getByRole('main', { name: 'Cannot open the merge request' })
const open = async (page: Page, address = link) => {
  await page.getByLabel('Link to a merge request').fill(address)
  await page.getByRole('button', { name: 'Open', exact: true }).click()
}
const file = async (page: Page, name: string) => {
  await openFile(page, name)
  await page.locator('.doc .row').first().waitFor()
}
const looks = (fake: Fake) => fake.log().filter((l) => l.path.includes('merge_requests?state=opened')).length

test.describe('states and failures', () => {
  test('No access: a merge request that GitLab does not give takes the whole screen, and Back goes to where the user was', async () => {
    const fake = createFake(sample, description)
    const { page } = await start(newFolder(), fake, size)
    await test.step('From the start screen', async () => {
      await open(page, missing)
      const card = noAccess(page).getByRole('alert')
      await expect(card).toContainText(`You cannot open !77 in ${project.path}`)
      await expect(card).toContainText('It does not exist, or your account has no access.')
      await expect(noAccess(page).getByRole('button', { name: 'Back' })).toBeFocused()
      // The whole screen between the band and the status bar. What was behind it cannot be reached.
      const [screen, cover] = await Promise.all([page.locator('.screen').boundingBox(), noAccess(page).boundingBox()])
      expect(cover).toEqual(screen)
      await expect(page.locator('.screen-body')).toHaveAttribute('inert', '')
      await expect(page.locator('.banner')).toHaveCount(0)
      await picture(page, 'states-follow-up-no-access')
      await noAccess(page).getByRole('button', { name: 'Back' }).click()
      await expect(noAccess(page)).toHaveCount(0)
      await expect(page.getByLabel('Link to a merge request')).toHaveValue(missing)
      await expect(page.getByLabel('Link to a merge request')).toBeEditable()
    })
    await test.step('From Search anything inside a merge request', async () => {
      await open(page)
      await expect(page.getByTestId('conversation')).toContainText('Please read the spec first')
      await page.keyboard.press('ControlOrMeta+k')
      const field = page.getByRole('combobox', { name: 'Search anything' })
      await field.fill(missing)
      await page.keyboard.press('Enter')
      await expect(page.getByRole('dialog', { name: 'Search anything' })).toBeHidden()
      await expect(noAccess(page).getByRole('alert')).toContainText(`You cannot open !77 in ${project.path}`)
      await expect(noAccess(page).getByRole('button', { name: 'Back' })).toBeFocused()
      await noAccess(page).getByRole('button', { name: 'Back' }).click()
      await expect(page.getByTestId('conversation')).toContainText('Please read the spec first')
    })
    expect(fake.writes()).toEqual([])
  })

  test('No access blocks shortcuts while Back has focus', async () => {
    const fake = createFake(sample, description)
    const { page } = await start(newFolder(), fake, size)
    await open(page)
    await file(page, 'proposal.md')
    await page.keyboard.press('ControlOrMeta+k')
    await page.getByRole('combobox', { name: 'Search anything' }).fill(missing)
    await page.keyboard.press('Enter')
    const back = noAccess(page).getByRole('button', { name: 'Back' })
    await expect(back).toBeFocused()
    await page.keyboard.press('v')
    await page.keyboard.press('ControlOrMeta+k')
    await expect(back).toBeFocused()
    await back.click()
    await expect(page.locator('.file[aria-current="page"]')).toContainText('proposal.md')
    await expect(page.locator('.file.viewed')).toHaveCount(0)
    await page.keyboard.press('v')
    await expect(page.locator('.file.viewed .name')).toHaveText(['proposal.md'])
    expect(fake.writes()).toEqual([])
  })

  test('Offline: the status bar says so, reading goes on and a new comment stays on this computer', async () => {
    const fake = createFake(sample, description)
    const { page } = await start(newFolder(), fake, size)
    await open(page)
    await file(page, 'proposal.md')
    await file(page, 'design.md')
    await file(page, 'proposal.md')
    await test.step('The computer goes offline', async () => {
      // Chromium tells the window, and GitLab stops answering cairn's main process.
      await page.context().setOffline(true)
      fake.change((s) => (s.cut = true))
      await expect(bar(page).getByRole('status')).toHaveText('You are offline. You can read on.')
      await expect(bar(page)).toContainText('Pending comments stay on this computer.')
      await expect(page.locator('.banner')).toHaveCount(0)
    })
    await test.step('Reading goes on', async () => {
      // Marks still work, and the files read before stay readable.
      await page.getByRole('button', { name: 'Viewed, next' }).click()
      await expect(page.locator('.file.viewed .name')).toHaveText(['proposal.md'])
      await file(page, 'design.md')
      await expect(page.locator('.doc')).toContainText('The wait stands in the database')
      // A file that was never fetched says why it does not show.
      await openFile(page, 'tasks.md')
      await expect(page.getByRole('alert')).toContainText('This file needs a connection, because it was never fetched before.')
      await file(page, 'proposal.md')
    })
    await test.step('A new comment stays pending on this computer', async () => {
      await page.getByRole('button', { name: 'Conversation' }).click()
      await expect(page.getByTestId('conversation')).toContainText('Please read the spec first')
      await page.getByRole('button', { name: 'Write a comment' }).click()
      await page.keyboard.type('Read while offline')
      await page.keyboard.press('ControlOrMeta+Enter')
      await expect(page.locator('main .pending')).toContainText('Read while offline')
      // Offline the bar says where the comment is. With a connection that is in the tooltip.
      await expect(bar(page)).toContainText('1 pending comment, kept on this computer')
      await expect(bar(page).getByRole('status')).toHaveText('You are offline. You can read on.')
      await expect(page.locator('.banner')).toHaveCount(0)
      await picture(page, 'states-follow-up-offline')
    })
    await test.step('Back online', async () => {
      fake.change((s) => (s.cut = false))
      await page.context().setOffline(false)
      await expect(bar(page)).not.toContainText('You are offline')
    })
    expect(fake.writes()).toEqual([])
  })

  test('Too many requests: the list stays with its age, the line above it and the status bar say so, and cairn waits as long as GitLab asks', async () => {
    const fake = createFake(sample, description)
    fake.change((s) => {
      s.others = fifty().slice(0, 6)
      s.reviewers = [{ user: people.robin, state: 'unreviewed' }]
    })
    const { page } = await start(newFolder(), fake, size)
    const rows = page.locator('.overview .mr-row')
    await expect(rows.first()).toBeVisible()
    const count = await rows.count()
    await page.clock.install()
    // GitLab asks to wait two minutes: longer than cairn waits on its own.
    fake.change((s) => (s.faults = [{ match: 'merge_requests?state=opened', times: 1, act: 429, wait: 120 }]))
    const before = looks(fake)
    await bar(page).getByRole('button', { name: 'Refresh', exact: true }).click()
    await expect.poll(() => looks(fake)).toBeGreaterThan(before)
    const line = page.locator('.overview .list-line')
    const card = page.locator('.overview .state-card')
    await expect(card).toContainText('Too many requests')
    await expect(card.getByRole('button', { name: 'Retry' })).toBeEnabled()
    await expect(line).toHaveText(/^GitLab asks cairn to wait\. The list is from \d+ s ago\. cairn tries again by itself\.$/)
    await expect(bar(page).getByRole('status')).toHaveText('GitLab asks cairn to wait.')
    await expect(rows).toHaveCount(count)
    await expect(page.locator('.banner, [role="alert"]')).toHaveCount(0)
    await picture(page, 'states-follow-up-too-many')
    const asked = looks(fake)
    await page.clock.runFor(110_000)
    expect(looks(fake)).toBe(asked)
    await page.clock.runFor(11_000)
    await expect.poll(() => looks(fake)).toBeGreaterThan(asked)
    await expect(line).toHaveCount(0)
    await expect(bar(page).getByRole('status')).toHaveText('')
    await expect(rows).toHaveCount(count)
  })

  test.describe('Damaged database', () => {
    const damaged = async (fake: Fake) => {
      const folder = newFolder()
      const { app } = await start(folder, fake, size)
      await close(app)
      const file = join(folder, 'cairn.db')
      writeFileSync(file, 'These are not the words of a database. '.repeat(300))
      return { folder, file, before: readFileSync(file) }
    }
    test('cairn says where the file is, and starts with a new one after the user chose that', async () => {
      const fake = createFake(sample, description)
      const { folder, file, before } = await damaged(fake)
      const { app, page } = await start(folder, fake, size, { answers: ['Show the file', 'Start with a new file'] })
      await open(page)
      await expect(page.getByTestId('conversation')).toContainText('Please read the spec first')
      const asked = await app.evaluate(() => (globalThis as any).asked as Electron.MessageBoxOptions[])
      expect(asked).toHaveLength(2)
      // Return and Escape never start with a new file.
      expect(asked[0]).toMatchObject({ message: 'cairn cannot read what it stored on this computer', buttons: ['Quit', 'Show the file', 'Start with a new file'], defaultId: 0, cancelId: 0 })
      expect(asked[0].detail).toContain(file)
      // SQLite gives the same error for both.
      expect(asked[0].detail).toContain('damaged, or made by a newer cairn')
      expect(await app.evaluate(() => (globalThis as any).shown)).toEqual([file])
      expect(readFileSync(join(folder, 'damaged-1/cairn.db')).equals(before)).toBe(true)
    })
    test('Only the last changes are left: they stay, and the dialog names their file', async () => {
      const fake = createFake(sample, description)
      const { folder, file } = await damaged(fake)
      // As after "Show the file", when the user moves away only the file that Finder shows.
      renameSync(file, join(folder, 'moved.db'))
      const texts = Buffer.from('The last texts are in this file. '.repeat(300))
      writeFileSync(`${file}-wal`, texts)
      const { app, page } = await start(folder, fake, size, { answers: ['Show the file', 'Start with a new file'] })
      await open(page)
      expect(await app.evaluate(() => (globalThis as any).shown)).toEqual([`${file}-wal`])
      expect(readFileSync(join(folder, 'damaged-1/cairn.db-wal')).equals(texts)).toBe(true)
    })
    test('Quit leaves the file as it is', async () => {
      const fake = createFake(sample, description)
      const { folder, file, before } = await damaged(fake)
      // Not with Playwright: it wants a window, and there is none.
      const { executablePath, args, env } = launchOptions(folder, fake, await oauthOf(fake), size, { answers: ['Quit'] })
      const cairn = spawn(executablePath ?? (electron as unknown as string), args, { env: env as NodeJS.ProcessEnv })
      let said = ''
      cairn.stderr.on('data', (words) => (said += words))
      const [code] = await once(cairn, 'exit')
      expect(said).toContain('cairn: the stored file does not open')
      expect(code).toBe(0)
      expect(readFileSync(file).equals(before)).toBe(true)
      expect(readdirSync(folder).filter((name) => name.startsWith('damaged'))).toEqual([])
    })
  })
})
