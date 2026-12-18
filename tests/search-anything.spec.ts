import { expect, type Page } from '@playwright/test'
import { newFolder, start, test } from './app'
import { createFake, link, sha, type Fake } from './fake-gitlab'
import { folder, sample } from './sample'

const launch = async (fake: Fake) => {
  const run = await start(newFolder(), fake)
  await run.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1440, 900))
  await run.page.waitForFunction(() => innerWidth === 1440)
  return run
}
const open = async (page: Page) => {
  await page.getByLabel('Link to a merge request').fill(link)
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  await page.getByTestId('conversation').waitFor()
}
/** The paths of the files that the main process asked from GitLab. */
const asked = (fake: Fake) => fake.log().filter((l) => l.path.includes('/raw?')).map((l) => decodeURIComponent(l.path.split('/files/')[1].split('/raw')[0]))

test.describe('Text in all files, in the running app', () => {
  test('searchText through the bridge: the counts go up to all files', async () => {
    const fake = createFake(sample)
    const { page } = await launch(fake)
    await open(page)
    const before = asked(fake)
    const ask = () => page.evaluate(([head]) => (window as any).cairn.searchText({ host: 'gitlab.com', project: 'parcels/api', iid: 12 }, head, 'parcel'), [sha('head')])
    const first = await ask()
    expect(first).toMatchObject({ ok: true, value: { files: 8, reading: true } })
    const counts = [first.value.searched]
    await expect.poll(async () => {
      const { value } = await ask()
      counts.push(value.searched)
      return value
    }).toMatchObject({ searched: 7, files: 8, reading: false, offline: 0, skipped: [{ path: 'docs/queue.png', reason: 'It is not text.' }] })
    expect(counts[0]).toBeLessThan(7)
    const { value } = await ask()
    expect(value.lines.map((l: any) => l.path)).toContain(`${folder}/proposal.md`)
    expect(value.lines.find((l: any) => l.path === 'docs/by-hand.md')).toMatchObject({ deleted: true, line: 3, text: 'Search the parcel and press Send.' })
    expect(value.total).toBe(value.lines.length)
    // Only the files that were not read before, and never the picture.
    expect(asked(fake).slice(before.length)).not.toContain('docs/queue.png')
    expect(fake.writes()).toEqual([])
    // The bridge checks the words.
    expect(await page.evaluate(([head]) => (window as any).cairn.searchText({ host: 'gitlab.com', project: 'parcels/api', iid: 12 }, head, 'x'.repeat(1001)), [sha('head')])).toMatchObject({ ok: false })
  })
})
