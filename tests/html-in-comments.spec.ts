import { expect, type Locator, type Page } from '@playwright/test'
import { newFolder, openFile, outside, picture, start, test } from './app'
import { createFake, discussion, link, people, type Fake, type Files } from './fake-gitlab'
import { botComment, hostileHtml, hostileScripts, leftOutMarks } from './rule-load'

const launch = async (fake: Fake) => {
  const run = await start(newFolder(), fake)
  await run.page.getByLabel('Link to a merge request').fill(link)
  await run.page.getByRole('button', { name: 'Open', exact: true }).click()
  await run.page.getByTestId('conversation').waitFor()
  return run
}
const withComment = (body: string, files: Files = { 'docs/a.md': { new: '# A\n' } }) => {
  const fake = createFake(files)
  fake.change((s) => void s.discussions.push(discussion(people.sam, body)))
  return fake
}
const find = async (page: Page, words: string, result: string) => {
  await page.keyboard.press('ControlOrMeta+f')
  await page.getByRole('textbox', { name: 'Find on this page' }).fill(words)
  await expect(page.locator('.find [role="status"]')).toHaveText(result)
}
/** The words of the current match are on the screen. */
const seen = (page: Page) => expect.poll(() => page.evaluate(() => {
  const [range] = [...((CSS.highlights.get('cairn-find-now') as unknown as Set<StaticRange>) ?? [])]
  if (!range) return false
  const live = document.createRange()
  live.setStart(range.startContainer, range.startOffset)
  live.setEnd(range.endContainer, range.endOffset)
  const [box, frame] = [live.getBoundingClientRect(), document.querySelector('.reader, .page')!.getBoundingClientRect()]
  return box.height > 0 && box.top >= frame.top && box.bottom <= frame.bottom
})).toBe(true)
const isOpen = (details: Locator) => details.evaluate((e: HTMLDetailsElement) => e.open)

test('Comment of a review bot: a folded part that opens with the keyboard, small text, and no word lost', async () => {
  const { page } = await launch(withComment(botComment))
  const text = page.locator('.thread .text')
  const details = text.locator('details')
  await expect(details.locator('summary')).toHaveText('Details')
  expect(await isOpen(details)).toBe(false)
  await expect(text.getByText('Another point.')).toBeHidden()
  await expect(text).not.toContainText(/<\/?(details>|summary|sub)|bot-review/)
  await details.locator('summary').scrollIntoViewIfNeeded()
  await picture(page, 'html-comment-closed')
  await details.locator('summary').focus()
  await page.keyboard.press('Enter')
  await expect(text.getByText('Another point.')).toBeVisible()
  // The end tag is broken. So the block goes on to the end of the comment, and the tag is text in it.
  await expect(details.getByText('</detailsreed.')).toBeVisible()
  await expect(details.locator('sub')).toHaveCount(2)
  await expect(details.getByRole('link', { name: 'job log' })).toBeVisible()
  await picture(page, 'html-comment-open')
  await page.keyboard.press('Space')
  await expect(text.getByText('Another point.')).toBeHidden()
  // News from GitLab draws the page again. What the reader opened stays open.
  await page.keyboard.press('Space')
  await page.locator('.status-bar').getByRole('button', { name: /Refresh/ }).click()
  await expect(page.locator('.status-bar .sb-check')).toHaveAttribute('data-check', 'confirmed')
  await expect(text.getByText('Another point.')).toBeVisible()
})

test('Blocks in small text: each line has room, and a sentence with small words keeps its height', async () => {
  const { page } = await launch(withComment('<sub>\n\nCoverage may be incomplete.\n\n- A tool was denied.\n- One file was not read.\n\n</sub>\n\nPlain words.\n\nWords<sup>2</sup> and<sub>3</sub>.'))
  const text = page.locator('.thread .text')
  const height = async (part: Locator) => (await part.boundingBox())!.height
  await expect(text.locator('sub li')).toHaveCount(2)
  const [first, second] = await text.locator('sub li').evaluateAll((all) => all.map((e) => e.getBoundingClientRect().top))
  expect(second - first).toBeGreaterThan(12)
  expect(await height(text.locator('sub p').first())).toBeGreaterThan(12)
  expect(Math.abs((await height(text.locator('p', { hasText: /^Words/ }))) - (await height(text.locator('p', { hasText: 'Plain words.' }))))).toBeLessThan(2)
  await picture(page, 'html-small-blocks')
})

test('Table of a bot, a link and a picture: they are those of cairn, and a website is asked for first', async () => {
  const danger = `<table>\n  <thead>\n    <tr>\n      <th width="5%"></th>\n      <th width="95%" data-danger-table="true" data-kind="Warning">1 Warning</th>\n    </tr>\n  </thead>\n  <tbody>\n    <tr>\n      <td>1</td>\n      <td data-sticky="false">\n\n  Say **why** in \`CHANGELOG.md\`.\n  </td>\n    </tr>\n  </tbody>\n</table>\n\n<p align="right" data-meta="made_by_a_bot">\n  Made by <a href="https://bot.example.com/">a bot</a> <img src="https://bot.example.com/a.png" width="20" alt="mark">\n</p>`
  const { page } = await launch(withComment(danger))
  const text = page.locator('.thread .text')
  await expect(text.getByRole('columnheader', { name: '1 Warning' })).toBeVisible()
  await expect(text.locator('td strong')).toHaveText('why')
  await expect(text.locator('.html')).toHaveCount(0)
  await expect(text.getByRole('link', { name: 'a bot' })).toHaveAttribute('title', 'https://bot.example.com/ (opens in your browser)')
  await expect(text.getByRole('button', { name: 'Load it from bot.example.com' })).toBeVisible()
  await picture(page, 'html-table')
})

test.describe('Words in a folded part', () => {
  test('Find them: the part opens, also in a comment that is not drawn yet, and the count stays', async () => {
    const fake = createFake({ 'docs/a.md': { new: '# A\n' } }, '<details><summary>More</summary>\n\nThe lighthouse is closed.\n\n<details><summary>Deeper</summary>\n\nThe submarine too.\n\n</details>\n\n</details>')
    fake.change((s) => {
      s.discussions = Array.from({ length: 60 }, (_, i) => discussion(people.sam, `Question ${i}. ${'Some words about it. '.repeat(20)}`))
      s.discussions.push(discussion(people.sam, botComment.replace('Another point', 'Another harbour')))
    })
    const { page } = await launch(fake)
    // The line of a folded part is there already, so that one stays folded.
    await find(page, 'more', '1 of 1')
    await seen(page)
    expect(await isOpen(page.locator('.description details').first())).toBe(false)
    await find(page, 'lighthouse', '1 of 1')
    await seen(page)
    expect(await isOpen(page.locator('.description details').first())).toBe(true)
    expect(await isOpen(page.locator('.description details').last())).toBe(false)
    await find(page, 'submarine', '1 of 1')
    await seen(page)
    await expect(page.locator('main .thread').last()).toHaveAttribute('data-later')
    await find(page, 'another harbour', '1 of 1')
    await seen(page)
  })
  test('In a second summary: only the first one is always there, so the part opens', async () => {
    const { page } = await launch(withComment('<details><summary>One</summary><summary>needle</summary>hay</details>'))
    await find(page, 'needle', '1 of 1')
    await seen(page)
    expect(await isOpen(page.locator('.thread details'))).toBe(true)
  })

  const code = Array.from({ length: 60 }, (_, i) => `send(${i + 1})`).join('\n') + '\n'
  const files: Files = { 'src/send.ts': { new: code }, 'docs/plan.md': { new: Array.from({ length: 40 }, (_, i) => `Line ${i + 1} of the plan.`).join('\n\n') + '\n' } }
  test('Beside a file: the card grows and shrinks with it, below a line of code and beside a block of text', async () => {
    const fake = createFake(files)
    fake.change((s) => void s.discussions.push(discussion(people.sam, botComment, fake.position('src/send.ts', { new_line: 5 })), discussion(people.sam, botComment, fake.position('docs/plan.md', { new_line: 5 }))))
    const { page } = await launch(fake)
    for (const name of ['send.ts', 'plan.md']) {
      await openFile(page, name)
      const card = page.locator('.reader .thread, .doc .thread').first()
      const summary = card.locator('summary')
      await expect(summary).toBeVisible()
      const height = async () => (await card.boundingBox())!.height
      const [folded, top] = [await height(), (await summary.boundingBox())!.y]
      const below = name === 'send.ts' ? page.getByText('send(6)', { exact: true }).first() : undefined
      const next = below && (await below.boundingBox())!.y
      await summary.click()
      await expect(card.getByText('Another point.')).toBeVisible()
      await expect.poll(height).toBeGreaterThan(folded + 100)
      expect(Math.abs((await summary.boundingBox())!.y - top)).toBeLessThan(2)
      // The next line of code goes down with the card, so nothing lies over it.
      if (below) await expect.poll(async () => Math.round((await below.boundingBox())!.y - next!)).toBe(Math.round((await height()) - folded))
      await summary.click()
      await expect.poll(height).toBe(folded)
    }
  })
  test('In a long conversation: what is open stays open far away and back, and the thread below keeps its place', async () => {
    const fake = createFake({ 'docs/a.md': { new: '# A\n' } })
    fake.change((s) => (s.discussions = Array.from({ length: 80 }, (_, i) => discussion(people.sam, i % 2 ? `Question ${i}. ${'Some words. '.repeat(30)}` : botComment.replace('Bot review', `Bot review ${i}`)))))
    const { page } = await launch(fake)
    const card = (words: string) => page.locator('main .thread').filter({ hasText: words })
    const bot = card('Bot review 10 ·')
    await bot.scrollIntoViewIfNeeded()
    await bot.locator('summary').click()
    await expect(bot.getByText('Another point.')).toBeVisible()
    const height = (await bot.boundingBox())!.height
    await card('Question 79.').evaluate((e) => e.scrollIntoView({ block: 'center' }))
    await expect(card('Question 79.')).not.toHaveAttribute('data-later')
    await card('Question 11.').evaluate((e) => e.scrollIntoView({ block: 'center' }))
    await expect(bot.getByText('Another point.')).toBeVisible()
    expect((await bot.boundingBox())!.height).toBe(height)
    // A part that folds above the reader does not move the text.
    await card('Question 13.').evaluate((e) => e.scrollIntoView({ block: 'start' }))
    const y = async () => (await card('Question 13.').boundingBox())!.y
    const was = await y()
    await bot.locator('details').evaluate((e: HTMLDetailsElement) => void (e.open = false))
    await expect.poll(async () => (await bot.boundingBox())!.height).toBeLessThan(height)
    await expect.poll(async () => Math.abs((await y()) - was)).toBeLessThan(2)
  })
})

test('Hostile HTML: nothing runs, nothing is asked, a script shows nothing, and the second lock holds', async () => {
  const placed = (parts: string[]) => [...parts, ...parts.map((html) => `<details open><summary>In a folded part</summary>\n\n${html}\n\n</details>`), ...parts.map((html) => `> <table><tr><td>\n>\n> ${html.replaceAll('\n', '\n> ')}\n>\n> </td></tr></table>`)]
  const all = [...placed(hostileScripts), ...placed(hostileHtml)]
  const fake = createFake({ 'docs/a.md': { new: '# A\n' } }, all.join('\n\n'))
  fake.change((s) => (s.discussions = all.map((html) => discussion(people.sam, `${html}\n\nThe last words.`))))
  const { app, page } = await launch(fake)
  const text = page.locator('.text')
  await page.locator('main .thread').last().scrollIntoViewIfNeeded()
  await expect(page.locator('main .thread').last()).toContainText('The last words.')
  const found = await page.evaluate(() => {
    const inside = [...document.querySelectorAll('.conversation *')].filter((e) => e.closest('.text'))
    return {
      tags: [...new Set(inside.map((e) => e.localName))].filter((tag) => /^(script|style|iframe|object|embed|svg|video|audio|form|input|link|meta|base|template)$/.test(tag)),
      attributes: [...new Set(inside.flatMap((e) => e.getAttributeNames()))].filter((name) => /^(on.*|style|srcdoc|id|action|formaction|autofocus)$/.test(name)),
      addresses: inside.flatMap((e) => [e.getAttribute('href'), e.getAttribute('src')]).filter((address) => address && !/^(#|https:)/.test(address)),
      head: document.querySelectorAll('base, meta[http-equiv], head style:not([data-vite-dev-id])').length,
    }
  })
  expect(found).toMatchObject({ tags: [], attributes: [], addresses: [] })
  // Click what looks like a link. An address that is not safe is only words.
  for (const words of ['script link', 'spaced link', 'coded link', 'Markdown link', 'data link']) {
    await expect(text.getByText(words, { exact: true }).first()).toBeAttached()
    await expect(text.getByRole('link', { name: words })).toHaveCount(0)
    await text.getByText(words, { exact: true }).first().click()
  }
  await text.getByText('Toggle', { exact: true }).first().click()
  expect(await page.evaluate(() => (window as any).ran)).toBeUndefined()
  expect(await outside(app)).toEqual([])

  await test.step('A complete script is not on the page, not in the search and not in what a reader copies', async () => {
    const page_ = await page.locator('.conversation').evaluate((e) => e.textContent!)
    const copied = await page.evaluate(() => {
      getSelection()!.selectAllChildren(document.querySelector('.conversation')!)
      return getSelection()!.toString()
    })
    expect(copied).toContain('The last words.')
    for (const mark of leftOutMarks) {
      expect(page_).not.toContain(mark)
      expect(copied).not.toContain(mark)
    }
    await find(page, 'leftout', 'No matches')
  })
  await test.step('The Content-Security-Policy stops what would get through all of that', async () => {
    const stopped = await page.evaluate(async () => {
      const found: string[] = []
      document.addEventListener('securitypolicyviolation', (event) => found.push(event.effectiveDirective))
      const script = Object.assign(document.createElement('script'), { textContent: 'window.ran = 1' })
      const box = document.createElement('div')
      box.innerHTML = '<img src="data:," onerror="window.ran = 1"><iframe srcdoc="a"></iframe><img src="https://bad.example/z.png">'
      document.body.append(script, box)
      for (let i = 0; i < 100 && found.length < 3; i++) await new Promise(requestAnimationFrame)
      script.remove()
      box.remove()
      return found
    })
    expect(stopped).toContain('script-src-elem')
    expect(stopped).toContain('script-src-attr')
    expect(stopped).toContain('img-src')
    expect(await page.evaluate(() => (window as any).ran)).toBeUndefined()
  })
})

test('HTML in a file: every tag and every script is text, in a changed file and in one that is not changed', async () => {
  const html = '<details><summary>Folded</summary>\n\nWords in it.\n\n</details>\n\n<script>say(1)</script>\n'
  const fake = createFake({ 'docs/a.md': { old: '# A\n', new: `# A\n\n${html}` } }, 'Read `docs/same.md` too.', { 'docs/same.md': `# Same\n\n${html}` })
  const { page } = await launch(fake)
  const check = async () => {
    const doc = page.locator('.doc')
    await expect(doc).toContainText('<details><summary>Folded</summary>')
    await expect(doc).toContainText('<script>say(1)</script>')
    await expect(doc.getByText('Words in it.')).toBeVisible()
    await expect(doc.locator('details, script')).toHaveCount(0)
  }
  await page.locator('.description a.path-link').click()
  await expect(page.locator('.doc h1')).toHaveText('Same')
  await check()
  await openFile(page, 'a.md')
  await expect(page.locator('.doc h1')).toHaveText('A')
  await check()
})
