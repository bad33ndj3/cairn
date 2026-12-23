import { expect } from '@playwright/test'
import { newFolder, picture, start, test } from './app'
import { createFake, link, sha } from './fake-gitlab'

const spec = (attempts: number) => `# Delivery

## Requirement: Retry limit

The courier may try at most ${attempts} times.

\`\`\`mermaid
flowchart LR
  Queue --> Courier
\`\`\`
`
const code = (attempts: number) => `const limit = ${attempts}\nconst route = "${'parcel '.repeat(24)}"\n`
for (const theme of ['Black', 'Light', 'Lavender']) {
  test(`Reading at 1440 pixels in ${theme}: the diagram and both layouts fit`, async () => {
    const fake = createFake({
      'docs/delivery/spec.md': { old: spec(3), new: spec(8) },
      'src/send.ts': { old: code(3), new: code(8) },
    }, `<!-- cairn:v1 head=${sha('head')} -->
1. **medium** \`docs/delivery/spec.md\`: Check the new retry limit.
2. **high** \`src/send.ts\`: Can two workers send the same parcel?
<!-- /cairn -->`)
    const { page } = await start(newFolder(), fake, { CAIRN_HEIGHT: '900' })
    if (theme !== 'Black') {
      await page.locator('.band').getByRole('button', { name: 'Settings' }).click()
      await page.getByRole('region', { name: 'Theme', exact: true }).getByRole('button', { name: new RegExp(`^${theme}`) }).click()
      await page.locator('.band').getByRole('button', { name: 'Merge requests' }).click()
    }
    await page.getByLabel('Link to a merge request').fill(link)
    await page.getByRole('button', { name: 'Open', exact: true }).click()
    await page.locator('.files-tab').click()
    await expect(page.locator('.colors')).toContainText('Changed')
    await expect(page.locator('.path')).toHaveText('docs/delivery/spec.md')
    await expect(page.locator('.rows .bar').first()).toHaveCSS('width', '3px')
    const diagram = page.getByAltText(/^Diagram/)
    await expect(diagram).toBeVisible()
    const ink = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--text').trim())
    expect(decodeURIComponent(await diagram.getAttribute('src') ?? '').toLowerCase()).toContain(ink.toLowerCase())
    const name = theme === 'Black' ? 'oled' : theme.toLowerCase()
    await picture(page, `reading-restyle-spec-${name}`)
    await page.getByRole('button', { name: 'Viewed, next' }).click()
    for (const [layout, selector] of [['Side by side', 'additions'], ['Inline', 'unified']]) {
      await page.getByRole('button', { name: layout }).click()
      const line = page.locator(`[data-${selector}] [data-content] > [data-line-type="change-addition"]`).first()
      await expect(line).toContainText('limit = 8')
      await expect(line).toHaveCSS('font-size', '14px')
      await expect(line).toHaveCSS('line-height', '20px')
      await expect(line).toHaveCSS('color-scheme', theme === 'Light' ? 'light' : 'dark')
      expect(await page.locator('.reader').evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0)
      await picture(page, `reading-restyle-${selector}-${name}`)
    }
    expect(fake.writes()).toEqual([])
  })
}
