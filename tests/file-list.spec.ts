import { expect, type Page } from '@playwright/test'
import { close, newFolder, picture, start, test, toFiles } from './app'
import { createFake, link, sha, type Fake, type Files } from './fake-gitlab'

// The file list as a trail of stones: the 9-file sample, the long-path sample and no reading order. Invented data only.
const lines = (n: number, word: string) => Array.from({ length: n }, (_, i) => `${word} ${i + 1}`).join('\n') + '\n'
const change = 'openspec/changes/retry-webhooks'
const nine: Files = {
  [`${change}/proposal.md`]: { new: '# Retry webhooks\n\nWhy we do this.\n' },
  [`${change}/specs/webhooks/spec.md`]: { new: '# Webhooks\n\n## Requirement: Dead webhooks\n\nA webhook is dead after 8 attempts.\n' },
  [`${change}/design.md`]: { new: '# Design\n\nThe flow after a failed attempt.\n' },
  [`${change}/tasks.md`]: { new: '# Tasks\n\n- [ ] 1.1 Retry\n' },
  'migrations/0031_dead_webhooks.sql': { new: 'ALTER TABLE webhooks ADD dead boolean;\n' },
  'internal/delivery/retry.go': { old: lines(6, '// retry'), new: lines(9, '// retry') },
  'internal/delivery/worker.go': { old: lines(6, '// work'), new: lines(9, '// work') },
  'internal/delivery/retry_test.go': { old: lines(4, '// test'), new: lines(4, '// tested') },
  'go.sum': { old: lines(2, 'sum'), new: lines(6, 'sum') },
}
const reasons = {
  proposal: 'Why we do this, and what is out of scope.',
  spec: 'Defines when a webhook counts as dead.',
  design: 'The flow after a failed attempt.',
  worker: 'Two workers can fetch the same row, so a webhook can be sent twice. This reason is long on purpose, so that it needs more than two lines in a list of 360 pixels.',
}
const block = (paths: Record<string, string>, head = sha('head')) => `Webhooks are sent again.\n\n<!-- cairn:v1 head=${head} -->\n${[
  `1. **medium** \`${paths.proposal}\`: ${reasons.proposal}`,
  `2. **high** \`${paths.spec}\`: ${reasons.spec}`,
  `3. **medium** \`${paths.design}\`: ${reasons.design}`,
  `4. **high** \`${paths.sql}\`: Adds the dead state.`,
  `5. **high** \`${paths.worker}\`: ${reasons.worker}`,
  `6. **skip** \`${paths.sum}\`: Generated.`,
].join('\n')}\n<!-- /cairn -->\n`
const ninePaths = { proposal: `${change}/proposal.md`, spec: `${change}/specs/webhooks/spec.md`, design: `${change}/design.md`, sql: 'migrations/0031_dead_webhooks.sql', worker: 'internal/delivery/worker.go', sum: 'go.sum' }

// The long-path sample of the artboard.
const longChange = 'openspec/changes/2026-12-retry-failed-webhooks-for-about-four-hours'
const workers = 'services/hooks-api/internal/delivery/workers/background'
const longPaths = {
  proposal: `${longChange}/proposal-for-retrying-failed-webhook-deliveries.md`,
  spec: `${longChange}/specs/webhooks/delivery/webhook-delivery-and-retry-requirements.spec.md`,
  design: `${longChange}/design-of-the-exponential-backoff-flow.md`,
  sql: 'services/hooks-api/db/migrations/20261219103000_add_dead_state_and_retry_at_to_webhook_deliveries.sql',
  worker: `${workers}/worker_with_exponential_backoff_and_dead_letter_handling.go`,
  sum: 'services/hooks-api/go.sum',
}
const long: Files = {
  [longPaths.proposal]: nine[`${change}/proposal.md`],
  [longPaths.spec]: nine[`${change}/specs/webhooks/spec.md`],
  [longPaths.design]: nine[`${change}/design.md`],
  [`${longChange}/tasks.md`]: nine[`${change}/tasks.md`],
  [longPaths.sql]: nine['migrations/0031_dead_webhooks.sql'],
  [`${workers}/exponential_backoff_retry_schedule.go`]: nine['internal/delivery/retry.go'],
  [longPaths.worker]: nine['internal/delivery/worker.go'],
  [`${workers}/worker_with_exponential_backoff_and_dead_letter_handling_test.go`]: nine['internal/delivery/retry_test.go'],
  [longPaths.sum]: nine['go.sum'],
}

const launch = async (fake: Fake, width = 1440, theme = 'Black') => {
  const run = await start(newFolder(), fake, { CAIRN_WIDTH: String(width) })
  await run.app.evaluate(({ BrowserWindow }, width) => BrowserWindow.getAllWindows()[0].setContentSize(width, 900), width)
  if (theme !== 'Black') {
    await run.page.locator('.band').getByRole('button', { name: 'Settings' }).click()
    await run.page.getByRole('region', { name: 'Theme', exact: true }).getByRole('button', { name: new RegExp(`^${theme}`) }).click()
    await run.page.locator('.band').getByRole('button', { name: 'Merge requests' }).click()
  }
  await run.page.getByLabel('Link to a merge request').fill(link)
  await run.page.getByRole('button', { name: 'Open', exact: true }).click()
  await run.page.getByTestId('conversation').waitFor()
  return run
}
const rail = (page: Page) => page.locator('.rail')
const rows = (page: Page) => rail(page).locator('.file')
const row = (page: Page, path: string) => rail(page).locator(`.file[data-path="${path}"]`)
const tip = (page: Page) => page.getByRole('tooltip')
const stone = (page: Page, path: string) => row(page, path).locator('.stone').getAttribute('class')

test.describe('the file list', () => {
  test('Nine files with a reading order, Stones, Viewed file with high risk, and Head of the list', async () => {
    const { page } = await launch(createFake(nine, block(ninePaths)))
    await toFiles(page)
    await expect(rows(page)).toHaveCount(9)
    await expect(rail(page).locator('.rail-high')).toHaveText('3 high')
    await expect(rail(page).locator('.progress')).toHaveText('0 of 9 viewed')
    // Six rows give their reason, the other three their folder under their own heading.
    expect(await rail(page).locator('.second.why').allTextContents()).toEqual([reasons.proposal, reasons.spec, reasons.design, 'Adds the dead state.', reasons.worker, 'Generated.'])
    const rest = page.getByRole('region', { name: 'Not in the reading order, not explained' })
    expect(await rest.locator('.second').allTextContents()).toEqual([change, 'internal/delivery', 'internal/delivery'])
    expect(await rest.locator('.name').allTextContents()).toEqual(['tasks.md', 'retry.go', 'retry_test.go'])
    expect(await rail(page).locator('.risk').allTextContents()).toEqual(['high', 'high', 'high', 'skip'])

    await page.getByRole('button', { name: 'Viewed, next' }).click()
    await expect(row(page, ninePaths.spec)).toHaveAttribute('aria-current', 'page')
    expect(await stone(page, ninePaths.proposal)).toContain('stone-viewed')
    expect(await stone(page, ninePaths.spec)).toContain('stone-current')
    expect(await stone(page, ninePaths.sql)).toContain('stone-high')
    expect(await stone(page, ninePaths.sum)).toContain('stone-skip')
    expect(await stone(page, ninePaths.design)).toContain('stone-plain')
    await expect(rail(page).locator('.progress')).toHaveText('1 of 9 viewed')
    await page.getByRole('button', { name: 'Viewed, next' }).click()
    await expect(row(page, ninePaths.spec)).toHaveClass(/walked/)
    await picture(page, 'file-list-nine')

    // A viewed file with high risk is filled, and still says high.
    await row(page, ninePaths.worker).click()
    await page.getByRole('button', { name: 'Viewed, next' }).click()
    expect(await stone(page, ninePaths.worker)).toContain('stone-viewed')
    await expect(row(page, ninePaths.worker).locator('.risk')).toHaveText('high')
  })

  test('Stone of the open file, Open and viewed file, and Open file in the tree', async () => {
    const { page } = await launch(createFake(nine, block(ninePaths)))
    await toFiles(page)
    const look = (path: string, list = '.rail') => page.locator(`${list} .file[data-path="${path}"]`).evaluate((el) => {
      const own = getComputedStyle(el), dot = el.querySelector('.stone'), bar = getComputedStyle(el, '::before')
      const stone = dot && getComputedStyle(dot)
      return {
        height: el.getBoundingClientRect().height, fill: own.backgroundColor, edge: own.boxShadow, weight: getComputedStyle(el.querySelector('.name')!).fontWeight,
        ring: stone?.boxShadow.split('0px 0px 0px').length, hollow: stone ? stone.backgroundColor !== stone.borderTopColor : undefined, size: dot?.getBoundingClientRect().width,
        bar: [bar.content, bar.width, bar.backgroundColor], accent: stone?.borderTopColor,
      }
    })
    const clear = 'rgba(0, 0, 0, 0)'
    const name = await row(page, ninePaths.spec).getAttribute('aria-label') ?? await row(page, ninePaths.spec).innerText()
    const closed = await look(ninePaths.spec)
    expect(closed).toMatchObject({ fill: clear, edge: 'none', weight: '400', ring: 1, size: 10 })

    // The open file: a ring around its stone and a bold name. No fill, no line at the left, and the row is not higher.
    await row(page, ninePaths.spec).click()
    await expect(row(page, ninePaths.spec)).toHaveAttribute('aria-current', 'page')
    await page.mouse.move(700, 500)
    const open = await look(ninePaths.spec)
    expect(open).toMatchObject({ fill: clear, edge: 'none', weight: '600', ring: 3, hollow: true, size: 10, height: closed.height })
    expect(await row(page, ninePaths.spec).getAttribute('aria-label') ?? await row(page, ninePaths.spec).innerText()).toBe(name)
    // Hover is the only fill, on the open file too.
    await row(page, ninePaths.spec).hover()
    expect((await look(ninePaths.spec)).fill).not.toBe(clear)
    await picture(page, 'file-list-open-file')

    // Open and viewed: the stone stays filled inside its ring.
    await page.getByRole('button', { name: 'Viewed, next' }).click()
    await row(page, ninePaths.spec).click()
    await page.mouse.move(700, 500)
    await expect(row(page, ninePaths.spec)).toHaveClass(/viewed/)
    expect(await look(ninePaths.spec)).toMatchObject({ fill: clear, edge: 'none', ring: 3, hollow: false, height: closed.height })

    // The tree has no stones: a bar of 2 pixels in the accent colour stands before the open file.
    await page.getByRole('button', { name: 'File tree', exact: true }).click()
    const tree = await look(ninePaths.spec, '.tree'), other = await look(ninePaths.proposal, '.tree')
    expect(tree).toMatchObject({ fill: clear, edge: 'none', weight: '600', height: other.height })
    expect(tree.bar).toEqual(['""', '2px', open.accent])
    expect(other.bar[0]).toBe('none')
    await picture(page, 'file-tree-open-file')
    await page.getByRole('button', { name: 'Reading order', exact: true }).click()
  })

  test('Long path, Tooltip on keyboard focus, and Click with the mouse', async () => {
    const { page } = await launch(createFake(long, block(longPaths)))
    await page.getByRole('button', { name: /^Start with 1\./ }).click()
    const worker = row(page, longPaths.worker)
    await expect(worker.locator('.name')).toHaveText('worker_with_exp…er_handling.go')
    const sql = row(page, longPaths.sql)
    await expect(sql.locator('.name')).toHaveText('20261219103000_…deliveries.sql')
    await expect(row(page, `${workers}/exponential_backoff_retry_schedule.go`).locator('.second')).toHaveText('…ernal/delivery/workers/background')
    // Nothing overflows the list.
    for (const r of await rows(page).all()) expect(await r.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true)

    await worker.hover()
    await expect(tip(page)).toHaveText(`${longPaths.worker}\n${reasons.worker}`)
    await picture(page, 'file-list-long-hover')
    await page.mouse.move(900, 600)
    await expect(tip(page)).toHaveCount(0)

    // With the keyboard: the row names the tooltip as its description, and Escape closes it.
    await row(page, longPaths.spec).focus()
    await page.keyboard.press('Tab')
    await expect(row(page, longPaths.design)).toBeFocused()
    await expect(tip(page)).toContainText(longPaths.design)
    await expect(row(page, longPaths.design)).toHaveAccessibleDescription(new RegExp(longPaths.design.replace(/[.]/g, '\\.')))
    await picture(page, 'file-list-long-focus')
    await page.keyboard.press('Escape')
    await expect(tip(page)).toHaveCount(0)
    await expect(row(page, longPaths.design)).toBeFocused()

    // A click opens the file and leaves no tooltip.
    await sql.click()
    await expect(page.locator('.sheet-head .path')).toHaveText(longPaths.sql)
    await page.mouse.move(900, 600)
    await expect(tip(page)).toHaveCount(0)
  })

  test('No reading order: cairn order with folders, and a folded card that leads to the skill', async () => {
    const { page, app } = await launch(createFake(nine, 'Webhooks are sent again.'))
    await toFiles(page)
    await expect(rows(page)).toHaveCount(9)
    await expect(rail(page).locator('.second.why')).toHaveCount(0)
    expect(await rail(page).locator('.second.folder').allTextContents()).toEqual([change, '…spec/changes/retry-webhooks/specs', change, change, 'repository root', 'internal/delivery', 'internal/delivery', 'internal/delivery', 'migrations'])
    await expect(rail(page).locator('.rail-high')).toHaveCount(0)
    const card = rail(page).locator('.no-order')
    const line = card.locator('summary')
    const skill = page.getByRole('button', { name: 'Get the skill' })
    await expect(line).toHaveAccessibleName('No reading order')
    // Not a live region: opening the card would read all of it aloud.
    expect(await card.evaluate((e) => e.closest('[role="status"], [role="alert"], [aria-live]'))).toBeNull()
    // Folded: one line, as high as a control, and Tab goes past the button to the first file, which is open.
    await expect(skill).toBeHidden()
    expect((await card.boundingBox())!.height).toBe(32)
    await picture(page, 'file-list-no-order')
    await line.focus()
    await page.keyboard.press('Tab')
    await expect(rows(page).first()).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    await expect(line).toBeFocused()
    // Enter, Space and a click on the line open it and fold it again.
    for (const press of [() => page.keyboard.press('Enter'), () => page.keyboard.press('Space'), () => line.click()]) {
      await press()
      await expect(skill).toBeVisible()
      await press()
      await expect(skill).toBeHidden()
    }
    await page.keyboard.press('Enter')
    await expect(card).toContainText("There is no reading order in the description. Files are in cairn's order: OpenSpec first, then by path. Your coding agent can add a reading order.")
    await page.keyboard.press('Tab')
    await expect(skill).toBeFocused()
    await picture(page, 'file-list-no-order-open')
    await app.evaluate(({ shell }) => ((shell as any).openExternal = async (url: string) => ((globalThis as any).opened = url)))
    await skill.click()
    await expect.poll(() => app.evaluate(() => (globalThis as any).opened)).toBe('https://github.com/bad33ndj3/cairn/tree/main/skills/reading-order')
    // The choice is not kept: on another page the card starts folded, beside the conversation too.
    await page.locator('.tabs').getByRole('button', { name: /^Conversation/ }).click()
    await expect(page.locator('.talk-side .no-order > summary')).toBeVisible()
    await expect(skill).toBeHidden()
    await toFiles(page)
    await expect(line).toBeVisible()
    await expect(skill).toBeHidden()
  })

  for (const theme of ['Black', 'Light', 'Lavender'])
    test(`No reading order in ${theme}: the card fits beside the conversation and beside a file, wide and narrow`, async () => {
      const { page, app } = await launch(createFake(nine, 'Webhooks are sent again.'), 1440, theme)
      const card = page.locator('.no-order')
      const check = async (name: string) => {
        await expect(card).not.toHaveAttribute('open')
        expect((await card.boundingBox())!.height).toBe(32)
        await picture(page, `no-order-${theme.toLowerCase()}-${name}-folded`)
        await card.locator('summary').click()
        await expect(card.getByRole('button', { name: 'Get the skill' })).toBeVisible()
        expect(await card.locator('..').evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0)
        await expect(card.locator('.chevron')).toHaveCSS('rotate', '90deg')
        await picture(page, `no-order-${theme.toLowerCase()}-${name}-open`)
      }
      for (const width of [1440, 1000]) {
        await app.evaluate(({ BrowserWindow }, width) => BrowserWindow.getAllWindows()[0].setContentSize(width, 900), width)
        await expect.poll(() => page.evaluate(() => innerWidth)).toBe(width)
        await page.locator('.tabs').getByRole('button', { name: /^Conversation/ }).click()
        await expect(page.getByTestId('conversation')).toBeVisible()
        await check(`conversation-${width}`)
        await toFiles(page)
        await check(`file-${width}`)
      }
    })

  test('Order written for an older commit: a card above the list, and the order still shows', async () => {
    const fake = createFake(nine, block(ninePaths))
    fake.push('second', nine)
    const { page } = await launch(fake)
    // On the conversation the card stands under the button that starts this order.
    const start = page.getByRole('button', { name: /^Start with 1\./ })
    const talkCard = page.locator('.talk-side').getByRole('status', { name: 'Outdated reading order' })
    expect((await talkCard.boundingBox())!.y).toBeGreaterThan((await start.boundingBox())!.y)
    await toFiles(page)
    const card = rail(page).getByRole('status', { name: 'Outdated reading order' })
    await expect(card).toContainText(`This order was written for ${sha('head').slice(0, 8)}`)
    await expect(card).toContainText('There is 1 newer commit, so it can be out of date.')
    expect((await card.boundingBox())!.y).toBeLessThan((await rows(page).first().boundingBox())!.y)
    await expect(rows(page).first().locator('.name')).toHaveText('proposal.md')
    await expect(rows(page).first().locator('.second')).toHaveText(reasons.proposal)
    await picture(page, 'file-list-outdated')
    await page.getByRole('button', { name: 'Hide', exact: true }).click()
    await expect(page.getByRole('status', { name: 'Outdated reading order' })).toBeVisible()
  })

  for (const width of [1440, 1000, 700])
    test(`Viewed, next in one place at ${width} pixels: the same for every kind of file, with the list open and hidden`, async () => {
      const { page, app } = await launch(createFake(nine, block(ninePaths)), width)
      await page.getByRole('button', { name: /^Start with 1\./ }).click()
      if (width < 1200) await page.getByRole('button', { name: /^Files, 0 of 9 viewed$/ }).click()
      const head = page.locator('.sheet-head')
      const at = async (name: string) => {
        const button = head.getByRole('button', { name, exact: true })
        const box = await button.count() ? await button.boundingBox() : null
        return box && [box.x, box.y]
      }
      const places: Record<string, (number[] | null)[]> = { 'Viewed, next': [], Keys: [], 'Open in GitLab': [] }
      // A document, a new file of code, a changed file of code and a file that is skipped.
      for (const path of [ninePaths.proposal, ninePaths.sql, ninePaths.worker, ninePaths.sum]) {
        await row(page, path).click()
        await expect(row(page, path)).toHaveAttribute('aria-current', 'page')
        await expect(head.getByRole('button', { name: 'Viewed, next', exact: true })).toBeVisible()
        if (path !== ninePaths.sum) await expect(head.getByRole('button', { name: 'Keys', exact: true })).toBeVisible()
        for (const name in places) places[name].push(await at(name))
      }
      // A file that is folded, like go.sum, has no Keys. Nothing else moves for that.
      expect(places.Keys.map((box) => !!box)).toEqual([true, true, true, false])
      for (const name in places) expect(new Set(places[name].filter(Boolean).map(String)).size, `${name}: ${places[name].join(' | ')}`).toBe(1)
      // The group stands at the right end of the first row of the bar, in this order.
      const bar = (await head.boundingBox())!, last = (await head.getByRole('button', { name: 'Viewed, next', exact: true }).boundingBox())!
      expect(Math.round(last.x + last.width)).toBe(Math.round(bar.x + bar.width) - 24)
      expect(last.y).toBe(bar.y + 12)
      await row(page, ninePaths.worker).click()
      await expect(head.getByRole('button', { name: 'Keys', exact: true })).toBeVisible()
      expect(await head.locator('.bar-fixed button').allTextContents()).toEqual(['Keys', 'Open in GitLab', 'Viewed, next'])
      // What only code has stands before the group, and the keyboard reaches it first.
      expect(await head.locator('.bar-extra button').allTextContents()).toEqual(['Side by side', 'Inline', 'Next change'])
      await picture(page, `file-bar-${width}`)
      // Hiding the list moves the page, not the group.
      const open = await at('Viewed, next')
      await rail(page).getByRole('button', { name: 'Hide', exact: true }).click()
      await expect(rail(page)).toBeHidden()
      expect(await at('Viewed, next')).toEqual(open)
      await close(app)
    })

  test('Wide window and Narrow window: 360 pixels and two lines, 280 pixels and one line', async () => {
    for (const [width, list, most] of [[1440, 360, 2], [1000, 280, 1]] as const) {
      const { page, app } = await launch(createFake(nine, block(ninePaths)), width)
      await page.getByRole('button', { name: /^Start with 1\./ }).click()
      if (width < 1200) await page.getByRole('button', { name: /^Files, 0 of 9 viewed$/ }).click()
      expect(Math.round((await rail(page).boundingBox())!.width)).toBe(list)
      // The switch and Hide stay on one line. The switch has its edge around both buttons, so the middles are compared, not the tops.
      const middles = await rail(page).locator('.rail-head button').evaluateAll((all) => all.map((b) => b.getBoundingClientRect().top + b.getBoundingClientRect().height / 2))
      expect(new Set(middles).size).toBe(1)
      // And the switch is as high as Hide, edge included.
      expect(await rail(page).locator('.rail-head :is(.seg, .hide-files)').evaluateAll((all) => all.map((b) => b.getBoundingClientRect().height))).toEqual([32, 32])
      const reason = row(page, ninePaths.worker).locator('.second')
      const height = await reason.evaluate((e) => e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight))
      expect(Math.round(height)).toBe(most)
      await picture(page, `file-list-${width}`)
      await close(app)
    }
  })
})
