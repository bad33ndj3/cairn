import { expect, type Page } from '@playwright/test'
import { close, newFolder, openFile, picture, start, test, toFiles } from './app'
import { createFake, discussion, link, people, sha, type Fake, type Files } from './fake-gitlab'
import { openStore } from '../src/main/store'
import { keyOf, parseLink } from '../src/shared/link'

// Reading, deciding and coming back: the screen offers the next step. Invented data only.
const code = (name: string, ...own: string[]) => Array.from({ length: 120 }, (_, i) => own.find((l) => l.startsWith(`${i + 1} `))?.replace(/^\d+ /, '') ?? `  ${name}(${i + 1})`).join('\n') + '\n'
const files: Files = {
  'docs/guide.md': { old: '# Parcels\n\nA parcel is sent once.\n', new: '# Parcels\n\nA parcel is sent 8 times.\n' },
  'src/limits.ts': { old: code('limit'), new: code('limit', '4   most(8)') },
  'src/worker.ts': { old: code('step'), new: code('step', '20   retry(20)') },
}
const second: Files = { ...files, 'src/worker.ts': { old: code('step'), new: code('step', '20   retry(20)', '24   lock(24)') } }
const reviewed = () => {
  const fake = createFake(files)
  fake.decide('requested changes')
  return fake
}

const open = async (page: Page) => {
  await page.getByLabel('Link to a merge request').fill(link)
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  await page.locator('.top').waitFor()
}
const launch = async (fake: Fake) => {
  const at = newFolder()
  const run = await start(at, fake)
  await open(run.page)
  return { ...run, at }
}
/** Starts cairn again, and opens the merge request from "Recently opened". */
const launchIn = async (at: string, fake: Fake, clock = false) => {
  const run = await start(at, fake)
  if (clock) await run.page.clock.install()
  await run.page.getByRole('button', { name: /Send failed parcels again/ }).last().click()
  return run
}
/** The line of the place that this computer has for a file. */
const placeIn = (folder: string, name: string) => {
  const store = openStore(folder)
  try {
    return store.progress(keyOf(parseLink(link)!))?.places[name]?.startLine ?? 0
  } finally {
    store.close()
  }
}
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true })
const bar = (page: Page) => page.getByRole('region', { name: 'Since your review' })
const banner = (page: Page) => page.locator('.banner', { hasText: 'There is a newer version of this merge request' })
const card = (page: Page) => page.getByRole('region', { name: 'Reading order' })
const path = (page: Page) => page.locator('.sheet-head .path')
const line = (page: Page, words: string) => page.locator('[data-line]', { hasText: words }).first()
/** `mouse.wheel` comes back before the page has the event. An answer of GitLab can then win, and for cairn the user did nothing. */
const wheel = async (page: Page, by: number) => {
  await page.evaluate(() => {
    ;(window as any).wheeled = false
    addEventListener('wheel', () => ((window as any).wheeled = true), { once: true })
  })
  await page.mouse.wheel(0, by)
  await page.waitForFunction(() => (window as any).wheeled)
}

test.describe('Coming back in a file', () => {
  /** The user stopped in limits.ts. cairn closed, `since` happened, and the user opens the merge request again. `act` comes before the answer of GitLab. */
  const back = async (fake: Fake, since: () => void, act?: (page: Page) => Promise<unknown>) => {
    const { page, app, at } = await launch(fake)
    await openFile(page, 'limits.ts')
    await expect(line(page, 'most(8)')).toBeVisible()
    await expect(page.locator('.status-bar .sb-check')).toHaveAttribute('data-check', 'confirmed')
    await close(app)
    since()
    fake.change((s) => void (s.hold = 'merge_requests/12'))
    const run = await launchIn(at, fake)
    await expect(path(run.page)).toHaveText('src/limits.ts')
    await expect(line(run.page, 'most(8)')).toBeVisible()
    await act?.(run.page)
    fake.change((s) => void (s.hold = undefined))
    return run.page
  }
  const push = (fake: Fake, files = second) => () => fake.push('second', files, { title: 'Lock the job' })

  test('A push in another file, and the user did nothing yet: the newest version is there, and one click opens the changed file', async () => {
    const fake = reviewed()
    const page = await back(fake, push(fake))
    await expect(banner(page).or(bar(page))).toBeVisible()
    await picture(page, 'next-step-1-come-back')
    await expect(bar(page)).toContainText('1 new commit since your review')
    await expect(banner(page)).toHaveCount(0)
    await expect(path(page)).toHaveText('src/limits.ts')
    await expect(line(page, 'most(8)')).toBeVisible()
    await bar(page).getByRole('button', { name: 'Next changed file: worker.ts' }).click()
    await expect(path(page)).toHaveText('src/worker.ts')
    await expect(button(page, 'Since your review')).toHaveAttribute('aria-pressed', 'true')
    await expect(line(page, 'lock(24)')).toBeVisible()
    await expect(bar(page).getByRole('button', { name: /^Next changed file/ })).toHaveCount(0)
    expect(fake.writes()).toEqual([])
  })

  const stays: [string, Files, ((fake: Fake) => void) | undefined, ((page: Page) => Promise<unknown>) | undefined][] = [
    ['the open file has other text', { ...second, 'src/limits.ts': { old: code('limit'), new: code('limit', '4   most(8)', '90   least(1)') } }, undefined, undefined],
    ['the open file has other text far from its changes', { ...second, 'src/limits.ts': { old: code('limit', '90   least(1)'), new: code('limit', '4   most(8)', '90   least(1)') } }, undefined, undefined],
    ['the open file has a new comment', second, (fake) => fake.change((s) => void s.discussions.push(discussion(people.sam, 'Is 8 enough?', fake.position('src/limits.ts', { new_line: 4 })))), undefined],
    ['the user scrolled', second, undefined, async (page) => {
      await line(page, 'most(8)').hover()
      await wheel(page, 300)
    }],
    ['the user clicked on a line', second, undefined, (page) => line(page, 'most(8)').click()],
  ]
  for (const [why, files, more, act] of stays)
    test(`The version stays when ${why}`, async () => {
      const fake = reviewed()
      const page = await back(fake, () => {
        push(fake, files)()
        more?.(fake)
      }, act)
      await expect(banner(page)).toBeVisible()
      await expect(path(page)).toHaveText('src/limits.ts')
    })

  for (const [name, row, words] of [['src/many.ts', '[data-line]', 'after(60)'], ['docs/long.md', '.doc .row', 'Paragraph 30 ']] as const)
    test(`The text does not move when the newest version comes in: ${name}`, async () => {
      const text = Array.from({ length: 60 }, (_, i) => `Paragraph ${i + 1} tells how a parcel goes from the shelf to the courier.\n`).join('\n')
      const long = (files: Files): Files => ({ ...files, 'src/many.ts': { old: code('before'), new: code('after') }, 'docs/long.md': { old: text, new: text.replace('Paragraph 2 ', 'Sentence 2 ') } })
      const fake = createFake(long(files))
      fake.decide('requested changes')
      const { page, app, at } = await launch(fake)
      const here = (page: Page) => page.locator(row, { hasText: words }).first()
      const top = async (page: Page) => (await here(page).boundingBox())!.y
      await openFile(page, name.split('/')[1])
      await page.locator(row).first().hover()
      await page.mouse.wheel(0, 900)
      await expect.poll(() => placeIn(at, name)).toBeGreaterThan(20)
      await close(app)
      push(fake, long(second))()
      fake.change((s) => void (s.hold = 'merge_requests/12'))
      const { page: again } = await launchIn(at, fake)
      await expect(here(again)).toBeInViewport()
      const before = await top(again)
      fake.change((s) => void (s.hold = undefined))
      await expect(bar(again)).toContainText('1 new commit since your review')
      await expect(banner(again)).toHaveCount(0)
      await expect(here(again)).toBeInViewport()
      await expect.poll(async () => Math.abs((await top(again)) - before)).toBeLessThan(2)
    })

  test('The version stays when there is text that is not sent', async () => {
    const fake = reviewed()
    fake.change((s) => void (s.faults = [{ method: 'POST', match: 'draft_notes', times: 100, act: 'drop' }]))
    const { page, app, at } = await launch(fake)
    await openFile(page, 'worker.ts')
    await line(page, 'retry(20)').click()
    await page.keyboard.press('c')
    await page.keyboard.type('Why 20?')
    await button(page, 'Add to review').click()
    await openFile(page, 'limits.ts')
    await expect(line(page, 'most(8)')).toBeVisible()
    await close(app)
    push(fake)()
    const run = await launchIn(at, fake)
    await expect(banner(run.page)).toBeVisible()
    await expect(path(run.page)).toHaveText('src/limits.ts')
  })

  test('GitLab is slow with the text of the newest version: the banner does not wait for it', async () => {
    const fake = reviewed()
    const { page, app, at } = await launch(fake)
    await openFile(page, 'limits.ts')
    await expect(line(page, 'most(8)')).toBeVisible()
    await close(app)
    push(fake)()
    fake.change((s) => void (s.hold = '/raw'))
    const run = await launchIn(at, fake)
    await expect(banner(run.page)).toBeVisible()
    await expect(run.page.locator('.status-bar')).not.toContainText('Stored')
    fake.change((s) => void (s.hold = undefined))
  })

  /** cairn has the news, and still waits for the text of the newest version. The clock stands still, so it waits until `slow`. */
  const comparing = async (prepare?: (fake: Fake) => void) => {
    const fake = reviewed()
    prepare?.(fake)
    const first = await launch(fake)
    await openFile(first.page, 'limits.ts')
    await expect(line(first.page, 'most(8)')).toBeVisible()
    await expect(first.page.locator('.status-bar .sb-check')).toHaveAttribute('data-check', 'confirmed')
    await close(first.app)
    push(fake)()
    fake.change((s) => void Object.assign(s.mr, { title: 'Send lost parcels again' }))
    fake.change((s) => void (s.hold = '/raw'))
    const { page, oauth } = await launchIn(first.at, fake, true)
    await expect.poll(() => oauth.api.some((r) => r.path.includes(`limits.ts/raw?ref=${sha('second')}`)), { intervals: [10] }).toBe(true)
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 200))
    // The answer of GitLab is on the screen, and cairn still compares. The user does not hear of the newer version yet.
    await expect(page.locator('.top')).toContainText('Send lost parcels again')
    await expect(banner(page)).toHaveCount(0)
    const slow = async () => {
      await page.clock.runFor(1000)
      await expect(banner(page)).toBeVisible()
    }
    return { fake, page, slow }
  }

  test('A thread that the user resolves while cairn compares the versions stays resolved', async () => {
    const { fake, page, slow } = await comparing((fake) => fake.change((s) => void s.discussions.push(discussion(people.sam, 'Is 8 enough?', fake.position('src/limits.ts', { new_line: 4 })))))
    await button(page, 'Resolve').click()
    await expect(page.getByText(/^Resolved ·/)).toBeVisible()
    await slow()
    await page.clock.resume()
    await expect(page.getByText(/^Resolved ·/)).toBeVisible()
    await expect(button(page, 'Resolve')).toHaveCount(0)
    fake.change((s) => void (s.hold = undefined))
    await button(page, 'Show the newer version').click()
    await expect(line(page, 'most(8)')).toBeVisible()
    await expect(page.getByText(/^Resolved ·/)).toBeVisible()
  })

  test('A comment that the user adds while cairn compares the versions stays on the screen', async () => {
    const { page, slow } = await comparing()
    await line(page, 'most(8)').click()
    await page.keyboard.press('c')
    await page.keyboard.type('Why 8?')
    await page.keyboard.press('ControlOrMeta+Enter')
    await expect(page.locator('main .pending')).toContainText('Why 8?')
    await slow()
    await expect(page.locator('main .pending')).toContainText('Why 8?')
  })

  test('A third version that comes while cairn compares the second is not lost', async () => {
    const fake = reviewed()
    const { page, app, at } = await launch(fake)
    await openFile(page, 'limits.ts')
    await expect(page.locator('.status-bar .sb-check')).toHaveAttribute('data-check', 'confirmed')
    await close(app)
    push(fake)()
    fake.change((s) => void (s.hold = 'merge_requests/12'))
    const run = await launchIn(at, fake, true)
    await expect(line(run.page, 'most(8)')).toBeVisible()
    // cairn looks again only some seconds after the page opened. The clock jumps past that, and then stands still, so the comparing does not give up.
    await run.page.clock.pauseAt(await run.page.evaluate(() => Date.now() + 6000))
    fake.change((s) => void (s.hold = '/raw'))
    await expect.poll(() => run.oauth.api.some((r) => r.path.includes(`limits.ts/raw?ref=${sha('second')}`))).toBe(true)
    fake.push('third', { ...second, 'src/worker.ts': { old: code('step'), new: code('step', '20   retry(20)', '24   lock(24)', '30   wait(30)') } }, { title: 'Wait between tries' })
    fake.change((s) => void Object.assign(s.mr, { title: 'Send lost parcels again' }))
    await run.page.evaluate(() => dispatchEvent(new Event('focus')))
    await run.page.clock.runFor(100)
    await expect(run.page.locator('.top')).toContainText('Send lost parcels again')
    fake.change((s) => void (s.hold = undefined))
    await expect(banner(run.page)).toBeVisible()
    await run.page.clock.resume()
    await button(run.page, 'Show the newer version').click()
    await expect(bar(run.page)).toContainText('2 new commits since your review')
    await bar(run.page).getByRole('button', { name: 'Next changed file: worker.ts' }).click()
    await expect(line(run.page, 'wait(30)')).toBeVisible()
  })

  const bytes = (end: number) => 'base64:' + Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0xff, end]).toString('base64')
  const pictures = (last: number): Files => ({
    ...files,
    // As text, these bytes are the same.
    'img/box.png': { old: bytes(0xf1), new: bytes(last) },
    'docs/box.md': { old: '# Box\n\n![A box](../img/box.png)\n', new: '# The box\n\n![A box](../img/box.png)\n' },
  })
  const rows: [name: string, where: string, prepare?: (fake: Fake) => void][] = [
    ['box.png', 'a picture'],
    ['box.md', 'Markdown with a picture'],
    // Without a diff, cairn does not know that it is a picture.
    ['box.png', 'a file without a diff from GitLab', (fake) => fake.change((s) => s.diffs.filter((d) => d.new_path === 'img/box.png').forEach((d) => Object.assign(d, { diff: '', too_large: true })))],
  ]
  for (const [name, where, prepare] of rows)
    test(`The version stays when the open file is ${where} that can be another one`, async () => {
      const fake = createFake(pictures(0xf2))
      fake.decide('requested changes')
      prepare?.(fake)
      const { page, app, at } = await launch(fake)
      await openFile(page, name)
      await expect(page.locator('.status-bar .sb-check')).toHaveAttribute('data-check', 'confirmed')
      await close(app)
      push(fake, pictures(0xf3))()
      prepare?.(fake)
      const run = await launchIn(at, fake)
      await expect(banner(run.page).or(bar(run.page))).toBeVisible()
      await expect(banner(run.page)).toBeVisible()
      await expect(path(run.page)).toContainText(name)
    })

  test('The user reads on before cairn knows what is new: the page stays, and the bar has the way to it', async () => {
    const fake = reviewed()
    const { page } = await launch(fake)
    await openFile(page, 'limits.ts')
    push(fake)()
    await page.locator('.status-bar').getByRole('button', { name: 'Refresh' }).click()
    await expect(banner(page)).toBeVisible()
    fake.change((s) => void (s.hold = '/versions'))
    await button(page, 'Show what is new since your review').click()
    await expect(banner(page)).toHaveCount(0)
    await expect(line(page, 'most(8)')).toBeVisible()
    await expect(bar(page)).toHaveCount(0)
    await line(page, 'most(8)').hover()
    await wheel(page, 200)
    fake.change((s) => void (s.hold = undefined))
    await expect(bar(page).getByRole('button', { name: 'Next changed file: worker.ts' })).toBeVisible()
    await expect(path(page)).toHaveText('src/limits.ts')
    await expect(line(page, 'most(8)')).toBeVisible()
  })

  test('The button for what is new opens the changed file, also from a file without news', async () => {
    const fake = reviewed()
    const { page } = await launch(fake)
    await openFile(page, 'limits.ts')
    push(fake)()
    await page.locator('.status-bar').getByRole('button', { name: 'Refresh' }).click()
    await expect(banner(page)).toBeVisible()
    await expect(path(page)).toHaveText('src/limits.ts')
    await button(page, 'Show what is new since your review').click()
    await expect(path(page)).toHaveText('src/worker.ts')
    await expect(line(page, 'lock(24)')).toBeVisible()
    await expect(button(page, 'Since your review')).toHaveAttribute('aria-pressed', 'true')
    await test.step('After that, a file without news stays open when the user chooses it', async () => {
      await button(page, 'All changes').click()
      await openFile(page, 'limits.ts')
      await button(page, 'Since your review').click()
      await expect(page.getByTestId('page')).toContainText('Nothing changed in this file since your review.')
      await expect(path(page)).toHaveText('src/limits.ts')
    })
  })
})

test.describe('After the decision', () => {
  /** Marks every file, and goes to the conversation. */
  const readAll = async (page: Page) => {
    await toFiles(page)
    for (let left = await page.locator('.rail .file:not(.viewed)').count(); left; left--) {
      await page.locator('.rail .file:not(.viewed)').first().click()
      await page.keyboard.press('v')
      await expect(page.locator('.rail .file:not(.viewed)')).toHaveCount(left - 1)
    }
    await page.getByTestId('conversation').waitFor()
  }
  const decide = async (page: Page, name: 'Approve' | 'Request changes' | 'Comment', words?: string) => {
    await page.locator('.top').getByRole('button', { name: /^Finish review/ }).click()
    const panel = page.getByRole('dialog', { name: 'Finish review' })
    if (words) await panel.getByRole('textbox').first().fill(words)
    await panel.getByRole('button', { name, exact: true }).click()
    await expect(panel).toBeHidden()
  }

  test('Approve with every file viewed: the card says it, and leads back to the list', async () => {
    const { page } = await launch(createFake(files))
    await readAll(page)
    await expect(card(page).getByRole('button')).toHaveText('Finish review')
    await decide(page, 'Approve')
    await expect(page.locator('.top .turn')).toHaveText('You approved this')
    await picture(page, 'next-step-2-after-approve')
    await expect(card(page)).toContainText('You approved this.')
    await expect(card(page).getByRole('button')).toHaveText('Back to merge requests')
    await expect(card(page).getByRole('button')).toHaveClass('btn-primary')
    await card(page).getByRole('button').click()
    await expect(page.getByRole('region', { name: 'Recently opened' })).toBeVisible()
  })

  test('Beside Merge, the way back is a plain button', async () => {
    const fake = createFake(files)
    fake.change((s) => {
      Object.assign(s.mr, { detailed_merge_status: 'mergeable', has_conflicts: false, blocking_discussions_resolved: true, head_pipeline: { id: 10477, status: 'success' } })
      s.approvals = { ...s.approvals, required: 1, by: [people.sam] }
    })
    const { page } = await launch(fake)
    await readAll(page)
    await decide(page, 'Approve')
    await expect(card(page).getByRole('button')).toHaveText('Back to merge requests')
    await expect(page.getByRole('button', { name: 'Merge', exact: true })).toHaveClass('btn-merge')
    await expect(card(page).getByRole('button')).toHaveClass('btn')
  })

  test('Request changes and Comment lead back too, and new commits bring "Finish review" back', async () => {
    const fake = createFake(files)
    const { page } = await launch(fake)
    await readAll(page)
    await decide(page, 'Comment', 'Two questions.')
    await expect(card(page)).toContainText('You sent your comments. Waiting for Sam.')
    await expect(card(page).getByRole('button')).toHaveText('Back to merge requests')
    await decide(page, 'Request changes', 'Please lock the job.')
    await expect(card(page)).toContainText('You requested changes. Waiting for Sam.')
    await expect(card(page).getByRole('button')).toHaveText('Back to merge requests')
    await test.step('The author pushes while the page is open', async () => {
      fake.push('second', second)
      await page.locator('.status-bar').getByRole('button', { name: 'Refresh' }).click()
      await expect(banner(page)).toBeVisible()
      await expect(card(page).getByRole('button')).toHaveText('Finish review')
    })
    await test.step('Also after reading the new file', async () => {
      await button(page, 'Show the newer version').click()
      await expect(bar(page)).toContainText('1 new commit since your review')
      await readAll(page)
      await expect(card(page).getByRole('button')).toHaveText('Finish review')
    })
  })

  test('GitLab does not have the reviewed version anymore: "Finish review" stays', async () => {
    const fake = reviewed()
    fake.push('second', second)
    fake.change((s) => void (s.versions[1].state = 'without_files'))
    const { page } = await launch(fake)
    await expect(bar(page)).toContainText('cairn cannot tell what is new')
    await readAll(page)
    await expect(page.locator('.top .turn')).toHaveText('You reviewed this. Waiting for Sam.')
    await expect(card(page).getByRole('button')).toHaveText('Finish review')
  })

  test('A pending comment after the decision: "Finish review" is back', async () => {
    const { page } = await launch(createFake(files))
    await readAll(page)
    await decide(page, 'Approve')
    await expect(card(page).getByRole('button')).toHaveText('Back to merge requests')
    await page.getByTestId('conversation').getByRole('button', { name: 'Write a comment' }).click()
    await page.keyboard.type('One more thing.')
    await button(page, 'Add to review').click()
    await expect(card(page)).toContainText('You have 1 pending comment.')
    await expect(card(page).getByRole('button')).toHaveText('Finish review')
  })
})

test.describe('A file without news', () => {
  test('File that is not new: v goes to the next changed file, and marks nothing', async () => {
    const fake = reviewed()
    fake.push('second', second)
    const { page } = await launch(fake)
    await openFile(page, 'limits.ts')
    await button(page, 'Since your review').click()
    await expect(page.getByTestId('page')).toContainText('Nothing changed in this file since your review.')
    await picture(page, 'next-step-4-nothing-changed')
    await expect(page.locator('main .btn-primary')).toHaveText(['Next changed file: worker.ts'])
    await page.keyboard.press('v')
    await expect(path(page)).toHaveText('src/worker.ts')
    await expect(line(page, 'lock(24)')).toBeVisible()
    await button(page, 'All changes').click()
    await expect(page.locator('.rail .progress')).toHaveText('0 of 3 viewed')
  })
  test('A file without news that is viewed already: it stays viewed, and v goes on', async () => {
    const fake = reviewed()
    fake.push('second', second)
    const { page } = await launch(fake)
    await openFile(page, 'limits.ts')
    await page.keyboard.press('v')
    await openFile(page, 'limits.ts')
    await button(page, 'Since your review').click()
    await expect(page.getByTestId('page')).toContainText('Nothing changed in this file since your review.')
    await expect(page.locator('.sheet-head .viewed-label')).toHaveText('Viewed')
    await page.keyboard.press('v')
    await expect(path(page)).toHaveText('src/worker.ts')
    await button(page, 'All changes').click()
    await expect(page.locator('.rail .progress')).toHaveText('1 of 3 viewed')
  })
})

test.describe('The next change', () => {
  const gone = Array.from({ length: 60 }, (_, i) => `  step(${i + 1})\n`)
  const changed: Files = { 'src/worker.ts': { old: gone.join(''), new: gone.map((l, i) => (i === 9 || i === 10 ? l.replace('step', 'retry') : i === 39 ? '' : l)).join('') } }

  test('Side by side: n goes to the new line, and c comments on that line', async () => {
    const fake = createFake(changed)
    const { page } = await launch(fake)
    await openFile(page, 'worker.ts')
    await button(page, 'Side by side').click()
    await expect(line(page, 'retry(10)')).toBeVisible()
    await page.keyboard.press('n')
    await page.keyboard.press('c')
    await page.getByRole('textbox', { name: 'Comment on line 10' }).fill('Why again?')
    await button(page, 'Send now').click()
    await expect.poll(() => fake.state.discussions.length).toBe(1)
    expect(fake.state.discussions[0].notes[0].position).toMatchObject({ new_line: 10 })
    await test.step('A line that is only gone has no new line, so it stays the old one', async () => {
      await line(page, 'retry(10)').click()
      await page.keyboard.press('n')
      await page.keyboard.press('c')
      await expect(page.getByRole('textbox', { name: 'Comment on old line 40' })).toBeFocused()
    })
  })
})

test.describe('Read on with the keyboard', () => {
  const words = (n: number) => `# Part ${n}\n\n` + Array.from({ length: 60 }, (_, i) => `Paragraph ${i + 1} of part ${n} tells how a parcel goes from the shelf to the courier.\n`).join('\n')
  const long: Files = {
    'docs/one.md': { old: words(1), new: words(1).replace('Paragraph 2 ', 'Sentence 2 ') },
    'docs/two.md': { old: words(2), new: words(2).replace('Paragraph 2 ', 'Sentence 2 ') },
    'src/a.ts': { old: code('a'), new: Array.from({ length: 120 }, (_, i) => `  b(${i + 1})\n`).join('') },
    'src/b.ts': { old: code('b'), new: Array.from({ length: 120 }, (_, i) => `  c(${i + 1})\n`).join('') },
  }
  const box = (page: Page) => page.locator('main .reader, main [data-testid="page"]:not(:has(.reader))')
  const height = (page: Page) => box(page).evaluate((e) => e.scrollTop)
  const opens = async (page: Page, name: string) => {
    await expect(path(page)).toHaveText(name)
    await expect(page.locator(name.endsWith('.md') ? '.doc .row' : '[data-line]').first()).toBeVisible()
  }

  test('Space reads on in a file that just opened, in Markdown and in code', async () => {
    const { page } = await launch(createFake(long))
    await card(page).getByRole('button', { name: /^Start with/ }).click()
    for (const [i, name] of Object.keys(long).entries()) {
      if (i) await page.keyboard.press('v')
      await opens(page, name)
      expect(await height(page)).toBe(0)
      await page.keyboard.press('Space')
      await expect.poll(() => height(page), name).toBeGreaterThan(300)
    }
  })

  test('A file at its place of last time stays there, and Space reads on from it', async () => {
    const { page, at } = await launch(createFake(long))
    for (const name of ['docs/one.md', 'src/a.ts']) {
      await openFile(page, name.split('/')[1])
      await opens(page, name)
      await box(page).hover()
      await page.mouse.wheel(0, 700)
      await expect.poll(() => height(page)).toBe(700)
      // cairn knows the place a moment after the page stands still.
      await expect.poll(() => placeIn(at, name)).toBeGreaterThan(5)
      await page.getByRole('button', { name: /^Conversation/ }).click()
      await card(page).getByRole('button', { name: /^(Start with|Continue at)/ }).click()
      await opens(page, name)
      await expect(box(page)).toBeFocused()
      expect(Math.abs((await height(page)) - 700), name).toBeLessThan(2)
      await page.keyboard.press('Space')
      await expect.poll(() => height(page), name).toBeGreaterThan(1000)
      // This file is read, so the next round starts with another one.
      for (let i = 0; i < 2 && name.endsWith('.md'); i++) await page.keyboard.press('v')
    }
  })

  test('The focus stays where the user put it: in the search, in a list of files and in a panel', async () => {
    const fake = createFake(long)
    const { page } = await launch(fake)
    await openFile(page, 'two.md')
    await opens(page, 'docs/two.md')
    await test.step('A row of the list', async () => {
      fake.change((s) => void (s.hold = 'a.ts/raw'))
      await page.locator('.rail .file', { hasText: 'a.ts' }).click()
      await expect(page.locator('.rail .file', { hasText: 'a.ts' })).toBeFocused()
      fake.change((s) => void (s.hold = undefined))
      await opens(page, 'src/a.ts')
      await expect(page.locator('.rail .file', { hasText: 'a.ts' })).toBeFocused()
    })
    await test.step('The search, while a file comes in', async () => {
      fake.change((s) => void (s.hold = 'b.ts/raw'))
      await page.keyboard.press('v')
      await expect(path(page)).toHaveText('src/b.ts')
      await page.keyboard.press('ControlOrMeta+k')
      const field = page.getByRole('dialog', { name: 'Search anything' }).getByRole('combobox')
      await expect(field).toBeFocused()
      fake.change((s) => void (s.hold = undefined))
      await expect(page.locator('[data-line]').first()).toBeVisible()
      await expect(field).toBeFocused()
      await page.keyboard.press('Escape')
    })
    await test.step('An open panel, also after a click on its text', async () => {
      fake.change((s) => void (s.hold = 'one.md/raw'))
      await page.keyboard.press('v')
      await expect(path(page)).toHaveText('docs/one.md')
      await page.locator('.top').getByRole('button', { name: /^Finish review/ }).click()
      const panel = page.getByRole('dialog', { name: 'Finish review' })
      await panel.getByRole('heading', { name: 'Finish review' }).click()
      fake.change((s) => void (s.hold = undefined))
      await opens(page, 'docs/one.md')
      await expect(panel).toBeVisible()
      await expect(box(page)).not.toBeFocused()
    })
  })
})

test('Not on this computer: a merge request that was never opened says so when GitLab does not answer, and opens later', async () => {
  const fake = createFake(files)
  const { page } = await launch(fake)
  const never = link.replace('/12', '/77')
  const words = '!77 is not on this computer. You can open it when GitLab answers again.'
  fake.change((s) => (s.cut = true))
  await test.step('From Search anything', async () => {
    await page.keyboard.press('ControlOrMeta+k')
    const search = page.getByRole('dialog', { name: 'Search anything' })
    await search.getByRole('combobox').fill(never)
    await page.keyboard.press('Enter')
    await expect(search.getByRole('alert')).toContainText(words)
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    await expect(search).toBeHidden()
  })
  await test.step('From the start screen', async () => {
    await button(page, 'Merge requests').click()
    await page.getByLabel('Link to a merge request').fill(never)
    await button(page, 'Open').click()
    const said = page.locator('.start .banner', { hasText: words })
    await expect(said).toContainText('GitLab did not answer.')
    await picture(page, 'next-step-9-not-here')
    // !12 was opened before, so it is here.
    await page.getByLabel('Link to a merge request').fill(link)
    await button(page, 'Open').click()
    await expect(page.locator('.top')).toContainText('Send failed parcels again')
  })
})
