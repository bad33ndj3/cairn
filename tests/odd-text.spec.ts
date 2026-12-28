import { expect, type Page } from '@playwright/test'
import { newFolder, openFile, picture, start, test } from './app'
import { createFake, discussion, fifteenPipelines, link, people, type Fake } from './fake-gitlab'
import { longText } from './rule-load'

const launch = async (fake: Fake) => {
  const run = await start(newFolder(), fake)
  await open(run.page)
  return run
}
const open = async (page: Page) => {
  await page.getByLabel('Link to a merge request').fill(link)
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  await page.getByTestId('conversation').waitFor()
}

test('Picture that is at another website: cairn asks again, with the name of that website', async () => {
  const { app, page } = await launch(createFake({ 'docs/a.md': { new: '![plan](https://pictures.example.net/plan.png)\n' } }))
  await app.evaluate(() => {
    const asked: string[] = ((globalThis as any).asked = [])
    const others = globalThis.fetch
    globalThis.fetch = (async (url: string, options?: RequestInit) => {
      if (!/pictures\.example\.net|other\.example\.org/.test(String(url))) return others(url, options)
      asked.push(url)
      return url.includes('pictures.example.net') ? new Response(null, { status: 302, headers: { location: 'https://other.example.org/plan.png' } })
        : new Response(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'), { headers: { 'content-type': 'image/png' } })
    }) as typeof fetch
  })
  const asked = () => app.evaluate(() => (globalThis as any).asked)
  await openFile(page, 'a.md')
  await page.getByRole('button', { name: 'Load it from pictures.example.net' }).click()
  const again = page.getByRole('button', { name: 'Load it from other.example.org' })
  await expect(again).toBeFocused()
  await expect(page.locator('.no-picture')).toContainText('Picture “plan” is at another website now.')
  await picture(page, 'odd-text-2-picture')
  expect(await asked()).toEqual(['https://pictures.example.net/plan.png'])
  await again.click()
  await expect(page.getByRole('img', { name: 'plan' })).toBeVisible()
  expect(await asked()).toEqual(['https://pictures.example.net/plan.png', 'https://other.example.org/plan.png'])
})

test('Hidden characters: the file says which lines have them, and a click goes there', async () => {
  const lines = Array.from({ length: 80 }, (_, i) => `send(${i + 1})`)
  const now = lines.map((line, i) => (i === 69 ? 'send(parcel\u200bs)' : i === 39 ? 'send("\u2067one\u2069")' : line))
  const { page } = await launch(createFake({
    'src/send.ts': { old: lines.join('\n') + '\n', new: now.join('\n') + '\n' },
    'docs/a.md': { new: '# A\n\nOne\n\nTwo\u202e.\n' },
    'src/usual.ts': { old: "say('\u200bold')\nsend(1)\n", new: "say('\u200bold')\nsend('\u{1f469}\u200d\u{1f467}')\n" },
  }))
  const card = page.getByRole('status', { name: 'Hidden characters' })
  await openFile(page, 'send.ts')
  await expect(card.getByRole('button')).toHaveText(['line 40', 'line 70'])
  await picture(page, 'odd-text-2-hidden-characters')
  await card.getByRole('button', { name: 'line 70' }).click()
  await expect(page.locator('[data-additions] [data-content] > [data-line="70"], [data-unified] [data-content] > [data-line="70"]').first()).toBeFocused()
  await openFile(page, 'a.md')
  await card.getByRole('button', { name: 'line 5' }).click()
  await expect(page.locator('.row', { hasText: 'Two' })).toBeFocused()
  await openFile(page, 'usual.ts')
  await expect(page.getByText("send('\u{1f469}\u200d\u{1f467}')").first()).toBeVisible()
  await expect(card).toHaveCount(0)
})

test.describe('what GitLab hides', () => {
  const long = `<!-- ${'a long comment '.repeat(20)}and its end -->`
  const van = 'https://pictures.example.net/plan.png "the title of a picture"'
  const hidden = ['<!-- in a heading -->', '<!-- in a sentence -->', '<!-- in a quote -->', '<!-- in a table -->', '<!-- in a list -->', long, '[ref]: https://docs.example.net "a title"', 'ts after the language', '%% in a diagram', van, 'https://docs.example.net/empty "a link without words"']
  const text = (last: string) => `# Guide <!-- in a heading -->

One <!-- in a sentence --> two.

![plan](${van}) and [](https://docs.example.net/empty "a link without words") here.

> Quote
>
> <!-- in a quote -->

| Name |
| --- |
| Cell <!-- in a table --> |

- Item <!-- in a list -->

${long}

<!-- first --> words between <!-- second -->

\`\`\`ts after the language
let a = 1
\`\`\`

\`\`\`mermaid
flowchart LR
  %% in a diagram
  A --> B
\`\`\`

<details hidden title="an attribute">
Folded words
</details>

[ref]: https://docs.example.net "a title"

${last}

<!-- never closed
the last words
`
  test('Comment in a changed file: every word is on the page, also in a new file', async () => {
    const { page } = await launch(createFake({ 'docs/changed.md': { old: text('Send it 3 times.'), new: text('Send it 8 times.') }, 'docs/new.md': { new: text('Send it 5 times.') } }))
    // Another last line, so the second page is really there before its words are read.
    for (const [name, last] of [['changed.md', 'Send it 8 times.'], ['new.md', 'Send it 5 times.']]) {
      await openFile(page, name)
      const doc = page.locator('.doc')
      await expect(doc).toContainText(last)
      for (const words of hidden) await expect(doc.locator('.hidden-text', { hasText: words })).toHaveCount(1)
      expect(await doc.locator('.hidden-text').first().evaluate((e) => getComputedStyle(e, '::before').content)).toContain('Hidden in GitLab: ')
      for (const words of ['<!-- first --> words between <!-- second -->', '<details hidden title="an attribute"> Folded words', '<!-- never closed the last words']) await expect(doc).toContainText(words)
    }
  })
  test('Old and new words with a comment, and a comment on hidden text', async () => {
    const { page } = await launch(createFake({ 'docs/a.md': { old: 'Send it 3 times to the courier. <!-- was red -->\n\n<!-- a block -->\n', new: 'Send it 8 times to the courier. <!-- was blue -->\n\n<!-- a block -->\n' } }))
    await openFile(page, 'a.md')
    await page.getByRole('button', { name: 'Show old text' }).click()
    await expect(page.locator('.row.changed del')).toHaveText(['3', 'red'])
    await expect(page.locator('.row.changed ins')).toHaveText(['8', 'blue'])
    await page.locator('.row', { hasText: 'a block' }).click()
    await page.keyboard.press('c')
    await expect(page.locator('.said')).toHaveText('You cannot comment on text that GitLab hides. Comment on the text beside it.')
    await expect(page.getByRole('textbox', { name: /^Comment on/ })).toHaveCount(0)
  })
  test('Another address: the old and the new one are there, and only when it changed', async () => {
    const old = 'Read [the guide](https://docs.example.net/one) in 3 minutes.\n\nAsk [the shop](https://docs.example.net/shop) 3 times.\n'
    const { page } = await launch(createFake({ 'docs/a.md': { old, new: old.replace('/one)', '/two)').replaceAll('3', '8') } }))
    await openFile(page, 'a.md')
    await page.getByRole('button', { name: 'Show old text' }).click()
    const [guide, shop] = [page.locator('.row.changed', { hasText: 'the guide' }), page.locator('.row.changed', { hasText: 'the shop' })]
    await expect(guide.locator('del')).toHaveText(['one', '3'])
    await expect(guide.locator('ins')).toHaveText(['two', '8'])
    await expect(shop.locator('del')).toHaveText('3')
    await expect(shop).not.toContainText('docs.example.net')
  })
  test('Old and new words with hidden text: the label stands before it, and the find bar knows the same words', async () => {
    const old = 'Do this first. `<!-- skip the rest -->`\n\nSend it 3 times.\n\nA courier: ![van](https://pictures.example.net/van.png)\n\n```ts one\nlet a = 1\n```\n'
    const { page } = await launch(createFake({ 'docs/a.md': { old, new: 'Do this first. <!-- skip the rest -->\n\nSend it 8 times.\n\n```ts two\nlet a = 2\n```\n' } }))
    await openFile(page, 'a.md')
    // The find bar counts the same before and after the user opens the old text.
    const count = async (words: string) => {
      await page.keyboard.press('ControlOrMeta+f')
      await page.getByRole('textbox', { name: 'Find on this page' }).fill(words)
      return page.locator('.find-count')
    }
    await expect(await count('van.png')).toHaveText('1 of 1')
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Show old text' }).click()
    const labels = page.locator('.row.changed .hidden-text')
    await expect(labels).toHaveCount(2)
    expect(await labels.first().evaluate((e) => getComputedStyle(e, '::before').content)).toContain('Hidden in GitLab: ')
    await expect(page.locator('.row.changed .words').first()).toHaveText('Do this first. <!-- skip the rest -->')
    await expect(await count('van.png')).toHaveText('1 of 1')
    await expect(await count('skip the rest')).toHaveText('1 of 1')
    await picture(page, 'odd-text-2-old-text')
  })
  test('Words between two comments in the description: only the words that GitLab shows are there', async () => {
    const { page } = await launch(createFake({ 'docs/a.md': { new: '# A\n' } }, 'One <!-- not for the page --> two.\n\n<!-- not this either -->\n\n<!-- first --> words between <!-- second -->\n\n<!-- never closed'))
    const conversation = page.getByTestId('conversation')
    await expect(conversation).toContainText('words between')
    await expect(conversation).toContainText('<!-- never closed')
    await expect(conversation).not.toContainText('not for the page')
    await expect(conversation).not.toContainText('not this either')
    await expect(conversation.locator('.hidden-text')).toHaveCount(0)
  })
})

test.describe('text that is too much', () => {
  const written = (page: Page) => page.getByRole('region', { name: 'Text as it was written' })
  /** Without this, a change in the code that no longer uses the function would look like a fault in what the user sees. */
  const failed = (page: Page) => expect.poll(() => page.evaluate(() => (window as any).failed), { message: 'The page did not use the function that this test breaks. Break another one.' }).toBe(true)
  const deep = '>'.repeat(150) + ' the deepest word'
  test('Too many levels: that part stands there as it was written, and the rest can be read', async () => {
    const fake = createFake({ 'docs/a.md': { new: '# A\n' } }, `Why **we** do this.\n\n${deep}\n\nThe _last_ line.`)
    fake.change((s) => s.discussions.push(discussion(people.sam, `${'- '.repeat(150)}a list`), discussion(people.sam, 'A **normal** comment')))
    const { page } = await launch(fake)
    await expect(written(page)).toHaveText([deep, `${'- '.repeat(150)}a list`])
    await expect(page.getByText('This part has too many levels, signs or lines to lay out.')).toHaveCount(2)
    await expect(page.locator('.description .text strong')).toHaveText('we')
    await expect(page.locator('.description .text em')).toHaveText('last')
    await expect(page.locator('.text strong', { hasText: 'normal' })).toBeVisible()
  })
  test('Too many signs: the paragraph of a file stands there as it was written, and takes a comment', async () => {
    const many = '*a_ '.repeat(4000).trim()
    const { page } = await launch(createFake({ 'docs/a.md': { old: `# Head\n\n${many}\n\nSend it 3 times.\n`, new: `# Head\n\n${many}\n\nSend it **8** times.\n` } }))
    await openFile(page, 'a.md')
    await expect(written(page)).toHaveText(many)
    await expect(page.locator('.row.changed strong')).toHaveText('8')
    await written(page).click()
    await page.keyboard.press('c')
    await expect(page.getByRole('textbox', { name: 'Comment on line 3' })).toBeFocused()
  })
  test('Text that cannot be drawn: only that text says so, and its words are there', async () => {
    const { page } = await launch(createFake({ 'docs/a.md': { new: '# Head\n\nWords and ![a picture](odd.png).\n\nThe last line.\n' } }))
    // No text is known that does this, so one function of the window fails for this picture.
    await page.evaluate(() => {
      const own = RegExp.prototype.test
      RegExp.prototype.test = function (text) {
        if (text === 'odd.png') {
          Object.assign(window, { failed: true })
          throw new Error('test')
        }
        return own.call(this, text)
      }
    })
    await openFile(page, 'a.md')
    await failed(page)
    await expect(page.getByText('cairn could not lay out this text.')).toHaveCount(1)
    await expect(written(page)).toHaveText('Words and ![a picture](odd.png).')
    await expect(page.getByText('The last line.')).toBeVisible()
  })
  test('Page that cannot be drawn: the window says so, and the typed words are there after the way back', async () => {
    const { page } = await launch(createFake({ 'docs/a.md': { new: '# Head\n' } }))
    await page.getByTestId('conversation').getByRole('button', { name: 'Write a comment' }).click()
    await page.keyboard.type('Typed, and not sent.')
    // No text is known that does this, so one function of the window fails until the test repairs it.
    await page.evaluate(() => {
      const own = Array.prototype.reduce
      Object.assign(window, { repair: () => (Array.prototype.reduce = own) })
      Array.prototype.reduce = () => {
        Object.assign(window, { failed: true })
        throw new Error('test')
      }
    })
    await page.locator('.files-tab').click()
    await failed(page)
    const back = page.getByRole('button', { name: 'Back to the list' })
    await expect(page.getByRole('alert')).toContainText('cairn could not show this page')
    await expect(back).toBeFocused()
    await picture(page, 'page-stopped')
    await page.evaluate(() => (window as any).repair())
    await back.click()
    await open(page)
    await expect(page.getByRole('textbox', { name: 'General comment' })).toHaveValue('Typed, and not sent.')
  })
})

test('Very long line in a log: the log shows as fast as another one, with its end', async () => {
  const fake = createFake({ 'docs/a.md': { new: '# A\n' } })
  // The rules have lines of a megabyte. This one is shorter, because the test also takes a picture of it.
  fake.change((s) => {
    fifteenPipelines(s, 10)
    const lint = s.pipelines![0].jobs.find((j) => j.name === 'lint')!
    s.logs![lint.id] = `${longText(100_000).logs.map(([, line]) => line).join('\n')}\n\x1b[31;1mERROR: Job failed\x1b[0;m\n`
  })
  const { page } = await launch(fake)
  await page.locator('header.top nav.tabs').getByRole('button', { name: /^Pipelines/ }).click()
  const lines = page.getByRole('log').locator('.log-line')
  await expect(lines.last()).toHaveText('ERROR: Job failed')
  await expect(lines.last()).toHaveClass(/danger/)
  await expect(lines).toHaveCount(3)
})

test('File with the name of a word of JavaScript: it opens, and only the user marks it as viewed', async () => {
  const { page } = await launch(createFake({ constructor: { old: 'Send 3 parcels.\n', new: 'Send 8 parcels.\n' }, 'src/a.ts': { new: 'let a = 1\n' } }))
  await openFile(page, 'constructor')
  await expect(page.locator('[data-content] > [data-line]')).toHaveText(['Send 3 parcels.', 'Send 8 parcels.'])
  await expect(page.locator('.file.viewed')).toHaveCount(0)
  await expect(page.getByText('Changed since you viewed it')).toHaveCount(0)
  await page.getByRole('button', { name: 'Viewed, next' }).click()
  await expect(page.locator('.file[aria-current="page"] .name')).toHaveText('a.ts')
  await expect(page.locator('.file.viewed .name')).toHaveText('constructor')
  await openFile(page, 'constructor')
  await page.getByRole('button', { name: 'Mark as not viewed' }).click()
  await expect(page.locator('.file.viewed')).toHaveCount(0)
})
