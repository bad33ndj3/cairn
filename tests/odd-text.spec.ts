import { expect, type Page } from '@playwright/test'
import { newFolder, openFile, start, test } from './app'
import { createFake, link, type Fake } from './fake-gitlab'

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

test.describe('what GitLab hides', () => {
  const long = `<!-- ${'a long comment '.repeat(20)}and its end -->`
  const hidden = ['<!-- in a heading -->', '<!-- in a sentence -->', '<!-- in a quote -->', '<!-- in a table -->', '<!-- in a list -->', long, '[ref]: https://docs.example.net "a title"', 'ts after the language', '%% in a diagram']
  const text = (last: string) => `# Guide <!-- in a heading -->

One <!-- in a sentence --> two.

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
    const { page } = await launch(createFake({ 'docs/changed.md': { old: text('Send it 3 times.'), new: text('Send it 8 times.') }, 'docs/new.md': { new: text('Send it 8 times.') } }))
    for (const name of ['changed.md', 'new.md']) {
      await openFile(page, name)
      const doc = page.locator('.doc')
      await expect(doc).toContainText('Send it 8 times.')
      for (const words of hidden) await expect(doc).toContainText(`Hidden in GitLab: ${words}`)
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
  test('Words between two comments in the description: only the words that GitLab shows are there', async () => {
    const { page } = await launch(createFake({ 'docs/a.md': { new: '# A\n' } }, 'One <!-- not for the page --> two.\n\n<!-- not this either -->\n\n<!-- first --> words between <!-- second -->\n\n<!-- never closed'))
    const conversation = page.getByTestId('conversation')
    await expect(conversation).toContainText('words between')
    await expect(conversation).toContainText('<!-- never closed')
    await expect(conversation).not.toContainText('not for the page')
    await expect(conversation).not.toContainText('not this either')
    await expect(conversation).not.toContainText('Hidden in GitLab')
  })
})
