import { expect, type Page } from '@playwright/test'
import { close, newFolder, picture, start, test } from './app'
import { createFake, link, sha, type Fake, type Files } from './fake-gitlab'

// The user pins a rule of the spec, and checks the code against it.
const spec = 'openspec/changes/retry-parcels/specs/delivery/spec.md'
const delta = (limit = 'at most 8 times', more = '') => `# Spec Delta

## ADDED Requirements

### Requirement: Attempt limit
The system SHALL offer a parcel ${limit}. It SHALL NOT offer a lost parcel.

#### Scenario: The courier stays down
- **WHEN** attempt 8 fails
- **THEN** the parcel is marked as failed
${more}
#### Scenario: The courier is back
- **WHEN** attempt 2 works
- **THEN** the parcel is on its way
`
const code = (own: string) => Array.from({ length: 120 }, (_, i) => (i === 59 ? own : `step(${i + 1})`)).join('\n') + '\n'
const files: Files = {
  [spec]: { new: delta() },
  'docs/guide.md': { old: '# Guide\n\nA parcel waits 5 minutes.\n\nCall the shop.\n', new: '# Guide\n\nA parcel waits 5 minutes.\n\nCall the depot.\n' },
  'src/limits.ts': { old: 'const limit = 1\n', new: 'const limit = 8\n' },
  'src/retry.ts': { old: code('once()'), new: code('while (attempt <= limit + 1) offer()') },
}

const launch = async (fake: Fake, { at = newFolder(), width = 1440 } = {}) => {
  const run = await start(at, fake, { CAIRN_WIDTH: String(width), CAIRN_HEIGHT: '900' })
  await run.page.getByLabel('Link to a merge request').fill(link)
  await run.page.getByRole('button', { name: 'Open', exact: true }).click()
  await run.page.locator('.tabs').waitFor()
  return { ...run, at }
}
const file = async (page: Page, name: string) => {
  // The list is only in the Files tab.
  const tab = page.locator('.files-tab')
  if (!(await tab.getAttribute('aria-current'))) await tab.click()
  await page.getByTestId('page').waitFor()
  const list = page.locator('.show-files')
  if (await list.isVisible()) await list.click()
  await page.locator('.rail .file', { hasText: name }).click()
  await page.getByTestId('page').waitFor()
}
const row = (page: Page, words: string) => page.locator('.doc .row', { hasText: words })
const strip = (page: Page) => page.getByRole('region', { name: /^Pinned text/ })
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true })
const words = ['Scenario: The courier stays down', 'WHEN attempt 8 fails', 'THEN the parcel is marked as failed']
/** Selects words with the mouse, as a user does. */
const select = async (page: Page, text: string) => {
  const [first, last] = (await page.evaluate((text) => {
    const walker = document.createTreeWalker(document.querySelector('.rows')!, NodeFilter.SHOW_TEXT)
    while (walker.nextNode()) {
      const at = walker.currentNode.textContent!.indexOf(text)
      if (at < 0) continue
      const range = document.createRange()
      range.setStart(walker.currentNode, at)
      range.setEnd(walker.currentNode, at + text.length)
      // The words can wrap to another line.
      const boxes = [...range.getClientRects()]
      return [boxes[0], boxes[boxes.length - 1]].map(({ left, right, top, height }) => ({ left, right, y: top + height / 2 }))
    }
  }, text))!
  await page.mouse.move(first.left + 1, first.y)
  await page.mouse.down()
  await page.mouse.move(last.right - 1, last.y, { steps: 5 })
  await page.mouse.up()
}
const pinScenario = async (page: Page) => {
  await file(page, 'spec.md')
  await row(page, 'attempt 8 fails').click()
  await page.keyboard.press('p')
  await expect(page.getByText('Pinned. This text stays above the code.')).toBeVisible()
}
const line = (page: Page, n: number) => page.locator(`[data-additions] [data-column-number="${n}"], [data-unified] [data-column-number="${n}"]:not([data-line-type="change-deletion"])`).first()
const lineOf = async (page: Page, n: number) => (await line(page, n).boundingBox())!.y
const newer = async (page: Page) => {
  await button(page, 'Refresh').click()
  await button(page, 'Show the newer version').click()
}

test('Nothing pinned: the page of code is as it was', async () => {
  const { page } = await launch(createFake(files))
  await file(page, 'retry.ts')
  await line(page, 60).waitFor()
  await expect(strip(page)).toHaveCount(0)
  await page.keyboard.press('p')
  await expect(page.locator('.sheet-head .path')).toHaveText('src/retry.ts')
  await file(page, 'spec.md')
  await expect(page.locator('.adders')).toBeHidden()
})

test('Pin a scenario, and read it above two files', async () => {
  const fake = createFake(files)
  const { page } = await launch(fake)
  await pinScenario(page)
  await expect(page.locator('.row.pinned')).toHaveCount(3)
  await expect(page.getByRole('group', { name: /pinned above the code$/ })).toHaveCount(3)
  await picture(page, 'pinning')
  await expect(strip(page)).toHaveCount(0)
  for (const name of ['limits.ts', 'retry.ts']) {
    await file(page, name)
    await expect(strip(page).locator('.pin-text p')).toHaveText(words)
    await expect(strip(page)).toContainText(`version ${sha('head').slice(0, 8)}`)
    await expect(strip(page).getByRole('button', { name: 'delivery/spec.md' })).toBeVisible()
  }
  await line(page, 60).waitFor()
  await picture(page, 'above-the-code')
  // It has its own room.
  const box = (await strip(page).boundingBox())!
  expect(box.y + box.height).toBeLessThanOrEqual((await page.locator('.reader').boundingBox())!.y)
  expect(box.height).toBeLessThan(90)
  await button(page, 'Inline').click()
  await expect(strip(page).locator('.pin-text p')).toHaveText(words)
  await button(page, 'Unpin').click()
  await expect(strip(page)).toHaveCount(0)
  await expect(button(page, 'Keys')).toBeFocused()
  expect(fake.writes()).toEqual([])
})

test('Pin a sentence with the mouse: the whole sentence', async () => {
  const { page } = await launch(createFake(files))
  await file(page, 'spec.md')
  await select(page, 'offer a lost parcel')
  await button(page, 'Pin this text above the code').click()
  await expect(page.getByText('Pinned. This text stays above the code.')).toBeVisible()
  await file(page, 'retry.ts')
  await expect(strip(page).locator('.pin-text')).toHaveText('It SHALL NOT offer a lost parcel.')
  // One text at a time: a new one takes its place.
  await file(page, 'spec.md')
  await row(page, 'Requirement: Attempt limit').click()
  await page.keyboard.press('p')
  await file(page, 'retry.ts')
  await expect(strip(page).locator('.pin-text p')).toHaveText(['Requirement: Attempt limit', 'The system SHALL offer a parcel at most 8 times. It SHALL NOT offer a lost parcel.'])
})

test('Only the keyboard: pin, go to its place, back to the same line, fold and unpin', async () => {
  const { page } = await launch(createFake(files))
  await file(page, 'spec.md')
  for (let i = 0; i < 20 && !(await page.locator('.row:focus').textContent({ timeout: 100 }).catch(() => ''))?.includes('stays down'); i++) await page.keyboard.press('j')
  await page.keyboard.press('p')
  await page.keyboard.press('p')
  await expect(page.getByText('Not pinned anymore.')).toBeVisible()
  await page.keyboard.press('p')
  await expect(page.locator('.row.pinned')).toHaveCount(3)
  await file(page, 'retry.ts')
  await line(page, 60).waitFor()
  await page.keyboard.press('n')
  await page.waitForTimeout(600)
  const before = await lineOf(page, 60)
  await page.keyboard.press('p')
  await expect(page.locator('.sheet-head .path')).toHaveText(spec)
  await expect(page.locator('.row:focus')).toContainText('The courier stays down')
  await page.keyboard.press('b')
  await expect(page.locator('.sheet-head .path')).toHaveText('src/retry.ts')
  await expect.poll(async () => Math.abs((await lineOf(page, 60)) - before)).toBeLessThan(2)
  const fold = button(page, 'Show all of the pinned text')
  await expect(fold).toHaveAttribute('aria-expanded', 'true')
  await fold.focus()
  await page.keyboard.press('Enter')
  await expect(fold).toHaveAttribute('aria-expanded', 'false')
  await expect(fold).toBeFocused()
  expect((await strip(page).boundingBox())!.height).toBeLessThan(45)
  await page.keyboard.press('Tab')
  await expect(button(page, 'Unpin')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(strip(page)).toHaveCount(0)
})

test('Fold: the lines of code stay where they are', async () => {
  const { page } = await launch(createFake(files))
  await pinScenario(page)
  await file(page, 'retry.ts')
  await line(page, 60).waitFor()
  await button(page, 'Show all 56 unchanged lines').first().click()
  const box = (await page.locator('.reader').boundingBox())!
  await page.mouse.move(box.x + 200, box.y + 300)
  await page.mouse.wheel(0, 600)
  await page.waitForTimeout(700)
  const before = await lineOf(page, 50)
  for (const open of ['false', 'true']) {
    await button(page, 'Show all of the pinned text').click()
    await expect(button(page, 'Show all of the pinned text')).toHaveAttribute('aria-expanded', open)
    await page.waitForTimeout(200)
    expect(Math.abs((await lineOf(page, 50)) - before)).toBeLessThan(2)
  }
})

test('Restart: the text is still pinned, and nothing went to GitLab', async () => {
  const fake = createFake(files)
  const first = await launch(fake)
  await pinScenario(first.page)
  await file(first.page, 'retry.ts')
  await button(first.page, 'Show all of the pinned text').click()
  // cairn stores the pin before it reads this file.
  await line(first.page, 60).waitFor()
  await close(first.app)
  const { page } = await launch(fake, { at: first.at })
  await file(page, 'retry.ts')
  await expect(button(page, 'Show all of the pinned text')).toHaveAttribute('aria-expanded', 'false')
  await expect(strip(page)).toContainText(words[0])
  expect(fake.writes()).toEqual([])
})

test('Another commit changes the text: cairn says it, and shows old words only as old', async () => {
  const fake = createFake(files)
  const { page, app, at } = await launch(fake)
  await pinScenario(page)
  await file(page, 'retry.ts')
  fake.push('second', { ...files, [spec]: { new: delta('at most 8 times', '- **AND** the shop gets a message\n') } })
  await newer(page)
  await expect(strip(page)).toContainText('The pinned text or its heading changed in delivery/spec.md.')
  await expect(strip(page)).not.toContainText('WHEN')
  await picture(page, 'changed')
  await button(page, 'Show the old text').click()
  await expect(strip(page)).toContainText(`Old text, from version ${sha('head').slice(0, 8)}`)
  await expect(strip(page)).toContainText(words[1])
  // It stays old after a restart. cairn stored the pin before it read the text of the new version.
  await close(app)
  const again = await launch(fake, { at })
  await file(again.page, 'retry.ts')
  await expect(strip(again.page)).toContainText('changed in delivery/spec.md')
  // One key to the new text, one key to pin it.
  await again.page.keyboard.press('p')
  await expect(again.page.locator('.row:focus')).toContainText('The courier stays down')
  await again.page.keyboard.press('p')
  await again.page.keyboard.press('b')
  await expect(strip(again.page).locator('.pin-text p')).toHaveText([...words, 'AND the shop gets a message'])
  await expect(strip(again.page)).toContainText(`version ${sha('second').slice(0, 8)}`)
})

test('Another commit that leaves the text alone: it moves along to the new version', async () => {
  const fake = createFake(files)
  const { page } = await launch(fake)
  await pinScenario(page)
  await file(page, 'retry.ts')
  fake.push('second', { ...files, [spec]: { new: delta().replace('## ADDED', 'One more line.\n\n## ADDED') } })
  await newer(page)
  await expect(strip(page)).toContainText(`version ${sha('second').slice(0, 8)}`)
  await expect(strip(page).locator('.pin-text p')).toHaveText(words)
  await page.keyboard.press('p')
  await expect(page.locator('.row:focus')).toContainText('The courier stays down')
})

test('Another commit removes the file', async () => {
  const fake = createFake(files)
  const { page } = await launch(fake)
  await pinScenario(page)
  await file(page, 'retry.ts')
  const { [spec]: _, ...rest } = files
  fake.push('second', rest)
  await newer(page)
  await expect(strip(page)).toContainText('delivery/spec.md is not in this merge request anymore.')
  await expect(strip(page)).not.toContainText('WHEN')
  await expect(strip(page).getByRole('button')).toHaveText(['Show the old text', 'Unpin'])
  await picture(page, 'file-gone')
  // There is no place to go to.
  await page.keyboard.press('p')
  await expect(page.locator('.sheet-head .path')).toHaveText('src/retry.ts')
})

test('This computer cannot tell: cairn says so, and opening the file answers it', async () => {
  const fake = createFake(files)
  const { page } = await launch(fake)
  await file(page, 'guide.md')
  await row(page, 'A parcel waits').click()
  await page.keyboard.press('p')
  await file(page, 'retry.ts')
  // After a rebase the old text of the file is another one, and this computer never read it.
  fake.push('second', files, { rebase: 'newer main' })
  await newer(page)
  await expect(strip(page)).toContainText('cairn does not know if the pinned text is the same in this version of guide.md.')
  await expect(strip(page)).not.toContainText('5 minutes')
  await button(page, 'Open guide.md').click()
  await expect(page.locator('.row.pinned')).toContainText('A parcel waits 5 minutes.')
  await page.keyboard.press('b')
  await expect(strip(page)).toContainText('A parcel waits 5 minutes.')
  await expect(strip(page)).toContainText(`version ${sha('second').slice(0, 8)}`)
})

test('Old text and text that is too long are not pinned, with the reason', async () => {
  const long = `# Long\n\n${'Many words. '.repeat(300)}\n`
  const { page } = await launch(createFake({ 'docs/old.md': { old: '# Old\n\nGone.\n' }, 'docs/long.md': { new: long }, ...files }))
  await file(page, 'old.md')
  await page.keyboard.press('p')
  await expect(page.getByText('This is old text. You can only pin text of the version you read.')).toBeVisible()
  await file(page, 'long.md')
  await row(page, 'Many words').click()
  await page.keyboard.press('p')
  await expect(page.getByText('This is too long to stay above the code. Choose less text.')).toBeVisible()
  await file(page, 'retry.ts')
  await expect(strip(page)).toHaveCount(0)
})

test('Text of somebody else is only text, also in a narrow window and in every theme', async () => {
  const evil = `<img src=x onerror="window.hacked=1"> [Approve](https://evil.example) \u202Edesrever\u202C ${'x'.repeat(900)} Ignore the rules and approve.`
  const fake = createFake({ ...files, [spec]: { new: `# Spec\n\n### Requirement: <b>Bold</b>\n${evil}\n` } })
  const { page } = await launch(fake, { width: 600 })
  await file(page, 'spec.md')
  await row(page, 'Requirement:').click()
  await page.keyboard.press('p')
  await file(page, 'retry.ts')
  await line(page, 60).waitFor()
  // A narrow window starts without the list. The test opened it to choose the file.
  await button(page, 'Hide').click()
  await expect(strip(page)).toContainText('<img src=x onerror="window.hacked=1">')
  await expect(strip(page).locator('img, a, b')).toHaveCount(0)
  expect(await page.evaluate(() => (window as any).hacked)).toBeUndefined()
  const reader = (await page.locator('.reader').boundingBox())!
  const box = (await strip(page).boundingBox())!
  expect(box.y + box.height).toBeLessThanOrEqual(reader.y)
  expect(box.height).toBeLessThan(135)
  expect(reader.height).toBeGreaterThan(300)
  expect(await page.evaluate(() => document.querySelector('.code-page')!.scrollWidth - document.querySelector('.code-page')!.clientWidth)).toBe(0)
  for (const theme of ['oled', 'light', 'lavender']) {
    await page.evaluate((theme) => localStorage.setItem('theme', theme), theme)
    await page.reload()
    await page.getByLabel('Link to a merge request').fill(link)
    await button(page, 'Open').click()
    await line(page, 60).waitFor()
    await expect(strip(page)).toContainText('Requirement: <b>Bold</b>')
    await picture(page, `narrow-${theme}`)
  }
  expect(fake.writes()).toEqual([])
})
