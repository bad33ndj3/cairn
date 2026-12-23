import { expect, type Page } from '@playwright/test'
import { newFolder, outside, picture, runs, start, test } from './app'
import { createFake, link, type Fake } from './fake-gitlab'

const fence = (source: string) => `\`\`\`mermaid\n${source}\n\`\`\``
const flow = 'flowchart LR\n  shop[The shop] -->|sends a parcel| depot[Depot]\n  subgraph Town hall\n    desk["Front<br/>desk"]\n  end\n  depot --> desk'
const sequence = 'sequenceDiagram\n  participant S as Shop\n  participant C as Courier\n  S->>C: Take this parcel\n  C-->>S: Done'
const page1 = (source: string) => `# Parcels\n\n${fence(source)}\n\nThe end.\n`
/** The lines of the diagram in `page1`, with its fences. */
const linesOf = (source: string) => ({ start: 3, end: 4 + source.split('\n').length })

const openPage = async (fake: Fake, env: Record<string, string> = {}) => {
  const run = await start(newFolder(), fake, env)
  await run.page.getByLabel('Link to a merge request').fill(link)
  await run.page.getByRole('button', { name: 'Open', exact: true }).click()
  await run.page.locator('.file', { hasText: 'a.md' }).click()
  await expect(run.page.getByAltText(/^Diagram/).first()).toBeVisible()
  return run
}
const part = (page: Page, name: string) => page.getByRole('button', { name: `Comment on ${name}`, exact: true })
const field = (page: Page) => page.getByRole('textbox', { name: /Comment on/ })
const notes = (fake: Fake) => fake.state.discussions.map((d) => d.notes[0])
/** Where a part lies over the image, as a share of the image. Also how much the image is scaled. */
const place = (page: Page, name: string) => part(page, name).evaluate((button) => {
  const image = button.parentElement!.querySelector('img')!
  const all = image.getBoundingClientRect()
  const box = button.getBoundingClientRect()
  return { x: (box.left - all.left) / all.width, y: (box.top - all.top) / all.height, width: box.width / all.width, height: box.height / all.height, scale: all.width / Number(image.getAttribute('width')) }
})
/** Where Mermaid drew a box of a flowchart, read from the numbers in the image itself. */
const drawn = async (page: Page, id: string) => {
  const svg = decodeURIComponent((await page.getByAltText(/^Diagram/).first().getAttribute('src'))!.split(',')[1])
  const [, wide, high] = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg)!.map(Number)
  const [, x, y, left, top, width, height] = new RegExp(`data-ast="n:${id}" transform="translate\\(([\\d.]+),([\\d.]+)\\)"><rect x="(-[\\d.]+)" y="(-[\\d.]+)" width="([\\d.]+)" height="([\\d.]+)"`).exec(svg)!.map(Number)
  return { x: (x + left) / wide, y: (y + top) / high, width: width / wide, height: height / high }
}
const sameBox = (a: Record<string, number>, b: Record<string, number>) => {
  for (const side of ['x', 'y', 'width', 'height']) expect(a[side], side).toBeCloseTo(b[side], 2)
}

test.describe('Part of a diagram', () => {
  test('a click on a box of a flowchart starts a comment with its name as quote, on the lines of the diagram', async () => {
    const fake = createFake({ 'a.md': { new: page1(flow) } })
    const { page } = await openPage(fake)
    await part(page, 'The shop').hover()
    await expect(part(page, 'The shop')).not.toHaveCSS('box-shadow', 'none')
    await picture(page, 'diagram-part-hover')
    await part(page, 'The shop').click()
    await expect(field(page)).toBeFocused()
    await expect(field(page)).toHaveAccessibleName(`Comment on lines ${linesOf(flow).start} to ${linesOf(flow).end}`)
    await expect(page.locator('.composer .quote')).toHaveText('The shop')
    await field(page).fill('Which shop?')
    await picture(page, 'diagram-part-comment')
    // Nothing goes out before the user sends it.
    expect(fake.writes()).toEqual([])
    await page.getByRole('button', { name: 'Send now', exact: true }).click()
    await expect(page.locator('.thread', { hasText: 'Which shop?' })).toBeVisible()
    const { start, end } = linesOf(flow)
    expect(notes(fake)).toMatchObject([{ body: '> The shop\n\nWhich shop?', position: { new_path: 'a.md', new_line: end, line_range: { start: { new_line: start }, end: { new_line: end } } } }])
    // The words on a line, a label of two lines and a group are parts too. Each makes its own comment.
    for (const name of ['sends a parcel', 'Front desk', 'Town hall']) await expect(part(page, name)).toBeVisible()
    await part(page, 'sends a parcel').click()
    await expect(page.locator('.composer .quote')).toHaveText('sends a parcel')
    // The diagram is still one image, drawn in a frame that can do nothing else.
    await expect(page.locator('.diagram svg, .diagram foreignObject, .diagram iframe')).toHaveCount(0)
    expect(await page.getByAltText(/^Diagram/).evaluate((e) => e.tagName)).toBe('IMG')
    await expect(page.locator('iframe.draws')).toHaveAttribute('sandbox', 'allow-scripts')
  })

  test('a sequence diagram: a participant and a message', async () => {
    const fake = createFake({ 'a.md': { new: page1(sequence) } })
    const { page } = await openPage(fake)
    await expect(page.locator('.part')).toHaveCount(4)
    await part(page, 'Take this parcel').click()
    await expect(page.locator('.composer .quote')).toHaveText('Take this parcel')
    await field(page).fill('Before noon?')
    await page.getByRole('button', { name: 'Add to review' }).click()
    await expect(page.getByText('Pending').first()).toBeVisible()
    await part(page, 'Courier').click()
    await field(page).fill('Which one?')
    await page.getByRole('button', { name: 'Send now', exact: true }).click()
    await expect(page.locator('.thread', { hasText: 'Which one?' })).toBeVisible()
    const { start, end } = linesOf(sequence)
    expect(notes(fake)).toMatchObject([{ body: '> Courier\n\nWhich one?', position: { new_line: end, line_range: { start: { new_line: start } } } }])
  })

  test('class, state, entity and mind map diagrams have parts too', async () => {
    const kinds = { Parcel: 'classDiagram\n  class Parcel {\n    +weight\n  }', Waiting: 'stateDiagram-v2\n  [*] --> Waiting', DEPOT: 'erDiagram\n  SHOP ||--o{ DEPOT : fills', Couriers: 'mindmap\n  root((Parcels))\n    Couriers', Old: 'graph TD\n  Old --> New' }
    const { page } = await openPage(createFake({ 'a.md': { new: Object.values(kinds).map(fence).join('\n\n') } }))
    for (const name of Object.keys(kinds)) await expect(part(page, name)).toBeVisible()
  })

  test('with the keyboard: one Tab stop, the arrow keys, Enter, and the focus comes back', async () => {
    const fake = createFake({ 'a.md': { new: page1(sequence) } })
    const { page } = await openPage(fake)
    const diagram = page.locator('.row', { has: page.locator('.diagram') })
    await diagram.focus()
    await page.keyboard.press('Tab')
    await expect(part(page, 'Shop')).toBeFocused()
    await expect(page.getByRole('group', { name: /^Parts of the diagram/ })).toBeVisible()
    await expect(page.locator('.part[tabindex="0"]')).toHaveCount(1)
    await page.keyboard.press('ArrowRight')
    await expect(part(page, 'Courier')).toBeFocused()
    await page.keyboard.press('End')
    await expect(part(page, 'Done')).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(part(page, 'Done')).toBeFocused()
    await page.keyboard.press('Home')
    await page.keyboard.press('ArrowUp')
    await expect(part(page, 'Shop')).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    await expect(part(page, 'Take this parcel')).toBeFocused()
    await expect(part(page, 'Take this parcel')).toHaveCSS('outline-style', 'solid')
    // The part that was left is the one Tab stop now.
    await expect(page.locator('.part[tabindex="0"]')).toHaveAccessibleName('Comment on Take this parcel')
    await page.keyboard.press('Enter')
    await expect(field(page)).toBeFocused()
    await expect(page.locator('.composer .quote')).toHaveText('Take this parcel')
    await page.keyboard.press('Escape')
    await expect(field(page)).toHaveCount(0)
    await expect(part(page, 'Take this parcel')).toBeFocused()
    await page.getByRole('button', { name: 'Keys' }).click()
    await expect(page.getByRole('dialog', { name: 'Keys' })).toContainText('In a diagram')
    await page.keyboard.press('Escape')
    await part(page, 'Take this parcel').focus()
    // With words, Escape keeps them and the focus still goes back.
    await page.keyboard.press(' ')
    await page.keyboard.type('Before noon?')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('button', { name: /Before noon\?.*Not sent/ })).toBeVisible()
    await expect(part(page, 'Take this parcel')).toBeFocused()
    // The whole diagram, as before: `c` has no quote.
    await page.keyboard.press('c')
    await expect(field(page)).toBeFocused()
    await expect(field(page)).toHaveValue('')
    await expect(page.locator('.composer:has(textarea) .quote')).toHaveCount(0)
    expect(fake.writes()).toEqual([])
  })

  test('the whole diagram with the mouse, as before', async () => {
    const { page } = await openPage(createFake({ 'a.md': { new: page1(flow) } }))
    await page.locator('.row', { has: page.locator('.diagram') }).hover({ position: { x: 5, y: 5 } })
    await page.getByRole('button', { name: 'Comment on this block' }).click()
    await expect(field(page)).toBeFocused()
    await expect(page.locator('.composer .quote')).toHaveCount(0)
  })

  test('a narrow window and a resize: every part stays on its box', async () => {
    const long = `flowchart LR\n  ${['shop[The shop]', 'depot[Depot]', 'van[The van]', 'street[Street]', 'door[The door]', 'bell[Bell]', 'hall[Hall]', 'desk[Desk]'].join(' --> ')}`
    const { page, app } = await openPage(createFake({ 'a.md': { new: page1(long) } }), { CAIRN_WIDTH: '1440' })
    const resize = (width: number) => app.evaluate(({ BrowserWindow }, w) => BrowserWindow.getAllWindows()[0].setContentSize(w, 900), width)
    const wide = await place(page, 'Bell')
    sameBox(wide, await drawn(page, 'bell'))
    await resize(620)
    await expect.poll(async () => (await place(page, 'Bell')).scale).toBeLessThan(wide.scale * 0.9)
    for (const [name, id] of [['The shop', 'shop'], ['Bell', 'bell'], ['Desk', 'desk']]) sameBox(await place(page, name), await drawn(page, id))
    // The image and its parts fit in the page.
    expect(await page.locator('.diagram').evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0)
    await part(page, 'Bell').hover()
    await picture(page, 'diagram-part-narrow')
    await part(page, 'Bell').click()
    await expect(page.locator('.composer .quote')).toHaveText('Bell')
    await resize(1440)
    await expect.poll(async () => (await place(page, 'Bell')).scale).toBeCloseTo(wide.scale, 2)
    sameBox(await place(page, 'Bell'), wide)
  })

  for (const theme of ['Light', 'Lavender']) {
    test(`in ${theme}: the parts lie on the new drawing`, async () => {
      const { page } = await start(newFolder(), createFake({ 'a.md': { new: page1(flow) } }))
      await page.locator('.band').getByRole('button', { name: 'Settings' }).click()
      await page.getByRole('region', { name: 'Theme', exact: true }).getByRole('button', { name: new RegExp(`^${theme}`) }).click()
      await page.locator('.band').getByRole('button', { name: 'Merge requests' }).click()
      await page.getByLabel('Link to a merge request').fill(link)
      await page.getByRole('button', { name: 'Open', exact: true }).click()
      await page.locator('.file', { hasText: 'a.md' }).click()
      sameBox(await place(page, 'Depot'), await drawn(page, 'depot'))
      await part(page, 'Depot').hover()
      const accent = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim())
      const rgb = accent.slice(1).match(/../g)!.map((hex) => parseInt(hex, 16)).join(', ')
      await expect(part(page, 'Depot')).toHaveCSS('box-shadow', new RegExp(`rgb\\(${rgb}\\)`))
      await picture(page, `diagram-part-${theme.toLowerCase()}`)
    })
  }

  test('a hostile name is only text: it stays in the quote and starts no quick action', async () => {
    const name = '/close <img src=x onerror=document.title=1> `x` ]] > y<br/>/approve<br/># big'
    const fake = createFake({ 'a.md': { new: page1(`flowchart LR\n  bad["${name}"] --> good[Good]`) } })
    const { page, app } = await openPage(fake)
    const hostile = page.locator('.part').first()
    await expect(hostile).toHaveAttribute('data-part', '/close <img src=x onerror=document.title=1> `x` ]] > y /approve # big')
    await hostile.click()
    await expect(page.locator('.composer .quote')).toContainText('/close <img src=x onerror=document.title=1>')
    await field(page).fill('Mine')
    await page.getByRole('button', { name: 'Send now', exact: true }).click()
    await expect(page.locator('.thread', { hasText: 'Mine' })).toBeVisible()
    const lines = notes(fake)[0].body.split('\n')
    // One quote line, an empty line, and the words of the user.
    expect(lines).toHaveLength(3)
    expect(lines[0]).toBe('> /close \\<img src=x onerror=document.title=1\\> \\`x\\` \\]\\] \\> y /approve \\# big')
    expect(lines.slice(1)).toEqual(['', 'Mine'])
    // What comes back from GitLab is shown as words too.
    await expect(page.locator('.thread')).toContainText('/close <img src=x')
    await expect(page.locator('.doc img[onerror], .doc script, .thread img')).toHaveCount(0)
    expect(await page.title()).toBe('cairn')
    expect(await outside(app)).toEqual([])
  })

  test('a chart, a broken diagram, a diagram in a comment and a file that is not changed have no parts', async () => {
    const pie = 'pie title Parcels\n  "Sent" : 8\n  "Lost" : 1'
    const fake = createFake({ 'a.md': { new: `${page1(pie)}\n${fence('flowchart LR\n  A --> [')}\n\nSee \`docs/b.md\`.\n` } }, `Look:\n\n${fence(flow)}\n`, { 'docs/b.md': page1(flow) })
    const { page } = await openPage(fake)
    await expect(page.getByAltText(/^Diagram/)).toBeVisible()
    await expect(page.getByText('This diagram has an error')).toBeVisible()
    await expect(page.locator('.diagram-text pre')).toContainText('A --> [')
    await expect(page.locator('.part')).toHaveCount(0)
    await expect(page.getByRole('group', { name: /^Parts of the diagram/ })).toHaveCount(0)
    // The whole diagram still takes a comment.
    await page.locator('.row', { has: page.locator('.diagram') }).locator('.block').click({ position: { x: 5, y: 5 } })
    await page.keyboard.press('c')
    await expect(field(page)).toBeFocused()
    await page.keyboard.press('Escape')
    // GitLab takes no comments on a file that the merge request does not change.
    await page.getByRole('link', { name: 'docs/b.md' }).click()
    await expect(page.getByAltText(/^Diagram/)).toBeVisible()
    await expect(page.locator('.legend')).toContainText('does not change this file')
    await expect(page.locator('.part')).toHaveCount(0)
    await page.locator('.tab', { hasText: 'Conversation' }).click()
    await expect(page.getByTestId('conversation').getByAltText(/^Diagram/)).toBeVisible()
    await expect(page.locator('.part')).toHaveCount(0)
    expect(fake.writes()).toEqual([])
    expect(runs).toHaveLength(1)
  })
})
