import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { expect, type Locator, type Page } from '@playwright/test'
import { firstAccount } from '../src/shared/account'
import { close, newFolder, oauthOf, picture, start, test } from './app'
import { facePath, facePng, faceUrl } from './faces'
import { createFake, discussion, link, type Files } from './fake-gitlab'

// The picture of a person takes the place of the letter. All people and pictures are invented.
const files: Files = { 'src/worker.ts': { old: 'const a = 1\n', new: 'const a = 2\n' } }
const robin = { id: 1, name: 'Robin', username: 'robin', avatar_url: faceUrl(1) }
const sam = { id: 2, name: 'Sam', username: 'sam', avatar_url: faceUrl(2, 'sam.png') }
const kim = { id: 3, name: 'Kim', username: 'kim', avatar_url: 'https://secure.gravatar.com/avatar/00000000000000000000000000000000?s=80&d=identicon' }
const lee = { id: 4, name: 'Lee', username: 'lee', avatar_url: faceUrl(4) }
const vic = { id: 5, name: 'Vic', username: 'vic', avatar_url: faceUrl(5) }

const world = async () => {
  const fake = createFake(files, 'Why we do this.')
  fake.change((s) => {
    s.me = robin
    s.mr.author = sam
    s.discussions.push(discussion(sam, 'Is this the right number?', fake.position('src/worker.ts', { new_line: 1 })))
    s.discussions[0].notes.push(discussion(robin, 'Yes, it is.').notes[0])
    for (const who of [kim, lee, vic, sam, sam]) s.discussions.push(discussion(who, `A comment of ${who.name}.`))
  })
  const oauth = await oauthOf(fake)
  oauth.faces = {
    [facePath(1)]: { body: facePng([38, 92, 140], [244, 208, 178]) },
    [facePath(2, 'sam.png')]: { body: facePng([222, 178, 70], [92, 58, 44]) },
    // It says that it is a picture.
    [facePath(4)]: { headers: { 'Content-Type': 'image/png' }, body: '<svg xmlns="http://www.w3.org/2000/svg"><circle r="9"/></svg>' },
    [facePath(5)]: { status: 302, headers: { Location: 'https://example.org/vic.png' } },
  }
  return { fake, oauth }
}
const talk = (page: Page) => page.getByTestId('conversation')
const comment = (page: Page, name: string) => talk(page).getByRole('article', { name: `Comment of ${name}` })
const face = (page: Page, name: string) => comment(page, name).first().locator('.avatar')
const open = async (page: Page) => {
  await page.getByLabel('Link to a merge request').fill(link)
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  await talk(page).waitFor()
}
const again = (page: Page) => page.getByRole('button', { name: /Send failed parcels again/ }).last().click()
const confirmed = (page: Page) => expect(page.locator('.status-bar .sb-check')).toHaveAttribute('data-check', 'confirmed')
const places = (page: Page) => talk(page).locator('.avatar, .avatar + *, .comment, .thread').evaluateAll((all) => all.map((e) => JSON.stringify(e.getBoundingClientRect())))
const drawn = (avatar: Locator) => avatar.locator('img').evaluate((e: HTMLImageElement) => e.complete && e.naturalWidth)

test.describe('Pictures of people', () => {
  test('Pictures of people: a letter first, then the picture in the same place, with one request for each person', async () => {
    const { fake, oauth } = await world()
    let go!: () => void
    oauth.holdFaces = new Promise<void>((done) => (go = done))
    const { app, page } = await start(newFolder(), fake)
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1440, 900))
    await open(page)
    await confirmed(page)
    await test.step('While GitLab thinks about the pictures: every letter, and everything works', async () => {
      await expect.poll(() => oauth.faceLog.length).toBe(2)
      await expect(face(page, 'Sam')).toHaveText('S')
      await expect(talk(page).locator('.avatar img')).toHaveCount(0)
      await picture(page, 'faces-letters')
    })
    const before = await places(page)
    go()
    await test.step('The picture takes the place of the letter, and nothing moves', async () => {
      await expect(face(page, 'Sam').locator('img')).toBeVisible()
      await expect(face(page, 'Robin').locator('img')).toBeVisible()
      await expect(talk(page).getByRole('region', { name: 'Description' }).or(talk(page)).locator('.avatar img').first()).toBeVisible()
      expect(await drawn(face(page, 'Sam'))).toBe(64)
      expect(await places(page)).toEqual(before)
    })
    await test.step('No picture to show: Gravatar, an SVG and a redirect to another host keep their letter', async () => {
      await expect.poll(() => oauth.faceLog.length).toBe(4)
      for (const name of ['Kim', 'Lee', 'Vic']) await expect(face(page, name)).toHaveText(name[0])
    })
    await test.step('Only decoration: a screen reader hears the name', async () => {
      await expect(talk(page).locator('.avatar:not([aria-hidden="true"])')).toHaveCount(0)
      await expect(talk(page).getByRole('img')).toHaveCount(0)
      await expect(comment(page, 'Sam').first()).toContainText('Sam')
    })
    await test.step('News draws the same picture, without a new one', async () => {
      await face(page, 'Sam').locator('img').evaluate((e) => ((e as any).__same = true))
      fake.change((s) => void s.discussions.push(discussion(sam, 'One more.')))
      await page.locator('.status-bar').getByRole('button', { name: 'Refresh' }).click()
      await expect(comment(page, 'Sam').filter({ hasText: 'One more.' }).locator('.avatar img')).toBeVisible()
      expect(await face(page, 'Sam').locator('img').evaluate((e) => (e as any).__same)).toBe(true)
    })
    await test.step('A pending comment has the picture of the user', async () => {
      await talk(page).getByRole('button', { name: 'Write a comment' }).click()
      await page.keyboard.type('Looks good.')
      await page.keyboard.press('ControlOrMeta+Enter')
      await expect(talk(page).locator('.pending .avatar img')).toBeVisible()
    })
    for (const theme of ['oled', 'light', 'lavender']) {
      await page.evaluate((theme) => void (document.documentElement.dataset.theme = theme), theme)
      await talk(page).evaluate((e) => e.scrollTo(0, 0))
      await picture(page, `faces-${theme}`)
    }
    // One for each person with a picture on gitlab.com, without the login. The other hosts are checked after every test.
    expect(oauth.faceLog.map((r) => r.path).sort()).toEqual([1, 2, 4, 5].map((id) => `${facePath(id, id === 2 ? 'sam.png' : undefined)}?width=64`))
    for (const { authorization, cookie } of oauth.faceLog) expect([authorization, cookie]).toEqual([undefined, undefined])
  })

  test('Pictures without internet: they show again after a restart, are not asked again today, and go after signing out', async () => {
    const { fake, oauth } = await world()
    const at = newFolder()
    await test.step('The first visit', async () => {
      const { app, page } = await start(at, fake)
      await open(page)
      await confirmed(page)
      await expect(face(page, 'Sam').locator('img')).toBeVisible()
      await expect.poll(() => oauth.faceLog.length).toBe(4)
      await close(app)
    })
    await test.step('Pictures seen today: the next visit asks for none', async () => {
      const { app, page } = await start(at, fake, {}, { keepLogin: true })
      const before = fake.log().length
      await again(page)
      await confirmed(page)
      await expect(face(page, 'Sam').locator('img')).toBeVisible()
      expect(fake.log().slice(before).filter((l) => l.path.includes('merge_requests/12/discussions'))).toEqual([])
      expect(oauth.faceLog).toHaveLength(4)
      await close(app)
    })
    fake.change((s) => void (s.cut = true))
    const { page } = await start(at, fake, {}, { keepLogin: true })
    await again(page)
    await expect(page.getByRole('alert')).toContainText('You read the version of')
    await expect(face(page, 'Sam').locator('img')).toBeVisible()
    await expect(face(page, 'Robin').locator('img')).toBeVisible()
    await expect(face(page, 'Kim')).toHaveText('K')
    await picture(page, 'faces-offline')
    expect(oauth.faceLog).toHaveLength(4)
    await test.step('Pictures after signing out', async () => {
      const rows = () => {
        const db = new DatabaseSync(join(at, 'cairn.db'), { readOnly: true })
        try {
          return db.prepare('SELECT person FROM face').all().length
        } finally {
          db.close()
        }
      }
      expect(rows()).toBe(4)
      await page.evaluate((account) => window.cairn.signOut(account), firstAccount)
      await expect(face(page, 'Sam')).toHaveText('S')
      await expect(talk(page).locator('.avatar img')).toHaveCount(0)
      expect(rows()).toBe(0)
    })
  })
})
