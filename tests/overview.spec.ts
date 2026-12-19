import { expect } from '@playwright/test'
import { newFolder, start, test } from './app'
import { createFake, other, people } from './fake-gitlab'
import { sample } from './sample'

test('the running app answers the overview: your review and your own merge request', async () => {
  const fake = createFake(sample)
  fake.change((s) => (s.others = [
    other(30, { reviewers: [{ user: people.robin, state: 'unreviewed' }], updated: '2026-01-07T10:00:00Z' }),
    other(31, { author: people.robin }),
  ]))
  const { page } = await start(newFolder(), fake)
  const answer = await page.evaluate(() => (window as any).cairn.overview())
  expect(answer.ok).toBe(true)
  expect(answer.value.items.map((i: any) => [i.ref.iid, i.group, i.next])).toEqual([[30, 'review', 'Start reading'], [31, 'yours', 'Open']])
  expect(fake.writes()).toEqual([])
})
