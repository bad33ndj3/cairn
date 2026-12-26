import { expect } from '@playwright/test'
import { newFolder, openFile, start, test } from './app'
import { createFake, link } from './fake-gitlab'

/** An address inside cairn, as somebody can write it in a merge request. With `?account=`, the page would start as another account. */
const targets = [
  'cairn://app/index.html',
  'cairn://app/index.html?account=gitlab_gitlab.com_3',
  'index.html?account=gitlab_gitlab.com_3',
  '//app/index.html',
  'javascript:location.reload()',
]
const written = `${targets.map((to, i) => `[link${i}](${to}) <a href="${to}">raw${i}</a>`).join('\n\n')}

<meta http-equiv="refresh" content="0;url=cairn://app/index.html">

<form action="cairn://app/index.html"><button>Go on</button></form>
`

test('The text of a merge request cannot load the page again, and no address opens another page or account', async () => {
  const fake = createFake({ 'docs/a.md': { old: '# A\n', new: `# A\n\n${written}` } }, written)
  const { page, app } = await start(newFolder(), fake)
  await app.evaluate(({ BrowserWindow, shell }) => {
    const self = globalThis as unknown as { loads: string[] }
    self.loads = []
    shell.openExternal = async () => {}
    BrowserWindow.getAllWindows()[0].webContents.on('did-start-navigation', (event) => event.isMainFrame && !event.isSameDocument && self.loads.push(event.url))
  })
  const loads = () => app.evaluate(() => (globalThis as unknown as { loads: string[] }).loads)
  await page.getByLabel('Link to a merge request').fill(link)
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  await expect(page.locator('.files-tab')).toBeVisible()

  // The description, and then the same text in a file.
  const clickAll = async () => {
    let clicks = 0
    for (const name of targets.flatMap((_, i) => [`link${i}`, `raw${i}`])) {
      const at = page.getByText(name, { exact: true }).first()
      if (!(await at.isVisible())) continue
      for (const how of [{}, { button: 'middle' }, { modifiers: ['Meta'] }] as const) {
        await at.click(how as Parameters<typeof at.click>[0])
        clicks++
      }
    }
    return clicks
  }
  expect(await clickAll()).toBeGreaterThan(5)
  await openFile(page, 'a.md')
  await expect(page.getByText('link3', { exact: true })).toBeVisible()
  // A file shows most of them as plain text, so there is less to click.
  expect(await clickAll()).toBeGreaterThan(0)
  expect(await loads()).toEqual([])

  // The same without a click, in case a text finds another way. Only main can stop these.
  await page.evaluate(() => document.body.setAttribute('data-same-page', ''))
  for (const to of ['cairn://app/index.html?account=gitlab_gitlab.com_3', 'cairn://app/other.html', 'cairn://other/index.html', 'https://example.com/']) {
    const stopped = app.evaluate(({ BrowserWindow }) => new Promise((done) =>
      BrowserWindow.getAllWindows()[0].webContents.once('will-navigate', (event) => done({ to: event.url, stopped: event.defaultPrevented }))))
    await page.evaluate((url) => void (location.href = url), to)
    expect(await stopped).toEqual({ to, stopped: true })
  }
  expect(await page.evaluate(() => document.body.hasAttribute('data-same-page'))).toBe(true)
  expect(fake.writes()).toEqual([])
})
