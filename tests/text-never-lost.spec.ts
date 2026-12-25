import { expect, type Page } from '@playwright/test'
import { newFolder, openFile, start, test } from './app'
import { createFake, link, type Fake, type Files } from './fake-gitlab'

const ten = (word: string) => Array.from({ length: 10 }, (_, i) => `${word}(${i + 1})\n`).join('')
const files: Files = { 'src/a.ts': { old: ten('a'), new: ten('a').replace('a(5)', 'b(5)') }, 'src/b.ts': { old: ten('b'), new: ten('b').replace('b(5)', 'c(5)') } }

const launch = async (fake: Fake) => {
  const run = await start(newFolder(), fake)
  await run.page.getByLabel('Link to a merge request').fill(link)
  await run.page.getByRole('button', { name: 'Open', exact: true }).click()
  await run.page.getByTestId('conversation').waitFor()
  return run
}
/** What people wrote, without the news of GitLab. */
const bodies = (fake: Fake) => fake.state.discussions.flatMap((d) => d.notes.filter((n: any) => !n.system).map((n: any) => n.body))

test('Typing while a comment is on its way: the new words stay in the field', async () => {
  const fake = createFake(files)
  const { page } = await launch(fake)
  await page.getByTestId('conversation').getByRole('button', { name: 'Write a comment' }).click()
  await page.keyboard.type('First words.')
  fake.change((s) => void (s.hold = 'merge_requests/12/notes'))
  await page.keyboard.press('ControlOrMeta+Shift+Enter')
  const field = page.getByRole('textbox', { name: 'General comment' })
  await expect(field).not.toBeEditable()
  // The user reads on, and comes back to the field.
  await openFile(page, 'a.ts')
  await page.getByRole('button', { name: 'Conversation' }).click()
  await expect(field).toBeEditable()
  await field.click()
  await page.keyboard.press('End')
  await page.keyboard.type(' And more.')
  fake.change((s) => void (s.hold = undefined))
  // The first words are on the page as a comment, so the answer of GitLab came.
  await expect(page.getByTestId('conversation').locator('article', { hasText: 'First words.' }).first()).toBeVisible()
  await expect(field).toHaveValue('First words. And more.')
  expect(bodies(fake)).toEqual(['First words.'])
})
