import { expect, type Page } from '@playwright/test'
import { test, close, newFolder, start, openFile, toFiles } from './app'
import { createFake, discussion, link, people, sha, type Fake, type Files } from './fake-gitlab'
import { afterTenCommits } from './load'

// The user reviewed the first version. Then the author went on.
const lines = (...own: string[]) => Array.from({ length: 120 }, (_, i) => own.findLast((l) => l.startsWith(`${i + 1} `))?.replace(/^\d+ /, '') ?? `  step(${i + 1})`).join('\n') + '\n'
const part = (n: number) => `Part ${n} tells how a parcel goes from the shelf to the courier, and who looks after it on the way.\n\n`.repeat(3)
const guide = (send: string, end = 'Then it is dead.') => `# Parcels\n\n${part(1)}${send}\n\n${part(2)}${part(3)}${part(4)}${part(5)}${end}\n`
const delta = (times: string, wait = '5 minutes') => `# Spec Delta\n\n## ADDED Requirements\n\n### Requirement: Attempt limit\nThe system SHALL offer a parcel at most ${times}.\n\n### Requirement: Delay\nThe system SHALL wait ${wait}.\n`
const spec = 'openspec/changes/retry-parcels/specs/delivery/spec.md'
const old = { worker: lines(), guide: guide('A parcel is sent once.') }
const first: Files = {
  [spec]: { new: delta('8 times') },
  'docs/guide.md': { old: old.guide, new: guide('A parcel is sent 8 times.') },
  'src/limits.ts': { old: 'const limit = 1\n', new: 'const limit = 8\n' },
  'src/worker.ts': { old: old.worker, new: lines('20   retry(20)', '60   retry(60)', '100   retry(100)') },
}
const worker = (...own: string[]) => ({ old: old.worker, new: lines('20   retry(20)', '60   retry(60)', '100   retry(100)', ...own) })
const second: Files = { ...first, 'src/worker.ts': worker('61   lock(61)') }

const launch = async (fake: Fake, at = newFolder()) => {
  const run = await start(at, fake)
  await run.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1440, 900))
  await run.page.getByLabel('Link to a merge request').fill(link)
  await run.page.getByRole('button', { name: 'Open', exact: true }).click()
  await run.page.locator('.top').waitFor()
  return { ...run, at }
}
const reviewed = (files = first) => {
  const fake = createFake(files)
  fake.decide('requested changes')
  return fake
}
const bar = (page: Page) => page.getByRole('region', { name: 'Since your review' })
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true })
const choose = async (page: Page, name: 'Since your review' | 'All changes') => {
  await button(page, name).click()
  await expect(button(page, name)).toHaveAttribute('aria-pressed', 'true')
}
const names = (page: Page) => page.locator('.rail .file .name').allTextContents()
const file = (page: Page, name: string) => openFile(page, name)
const number = (page: Page, n: number) => page.locator(`[data-additions] [data-column-number="${n}"], [data-unified] [data-column-number="${n}"]:not([data-line-type="change-deletion"])`)
const changedLines = (page: Page) => page.locator('[data-line][data-line-type^="change"]').allTextContents().then((all) => all.map((t) => t.trim()).sort())
const marks = (page: Page, kind: string) => page.locator(`.row.${kind} > .block`)
const y = async (page: Page, at: ReturnType<Page['locator']>) => (await at.boundingBox())!.y
/** Scrolls as a user does. cairn only keeps a place that the user chose. */
const scroll = async (page: Page, by: number) => {
  const box = (await page.locator('.reader, [data-testid="page"]').last().boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.wheel(0, by)
  await page.waitForTimeout(700)
}
const thread = (page: Page, words: string) => page.locator('main .thread', { hasText: words })

test.describe('new since your review', () => {
  test('One new commit: the conversation says it, and offers those changes', async () => {
    const fake = reviewed()
    fake.push('second', second, { title: 'Lock the job' })
    const { page } = await launch(fake)
    await expect(page.getByTestId('conversation')).toBeVisible()
    await expect(bar(page)).toContainText(`1 new commit since your review · ${sha('second').slice(0, 8)} Lock the job · 1 file changed`)
    await expect(button(page, 'All changes')).toHaveAttribute('aria-pressed', 'true')
    await button(page, 'Since your review').click()
    await expect(page.getByTestId('page')).toBeVisible()
    await expect(page.getByTestId('page')).toContainText('worker.ts')
    expect(fake.writes()).toEqual([])
  })
  test('Nothing new: no message', async () => {
    const fake = reviewed()
    const { page } = await launch(fake)
    await expect.poll(() => fake.log().filter((l) => l.path.includes('/versions')).length).toBeGreaterThan(0)
    await page.waitForTimeout(300)
    await expect(bar(page)).toHaveCount(0)
  })
  test('Never reviewed: only all changes are there', async () => {
    const fake = createFake(first)
    fake.push('second', second)
    const { page } = await launch(fake)
    await page.waitForTimeout(500)
    await expect(bar(page)).toHaveCount(0)
    await toFiles(page)
    expect(await names(page)).toHaveLength(4)
    expect(fake.log().filter((l) => l.path.includes('/versions'))).toEqual([])
  })
  test('a review in cairn counts, also after a restart', async () => {
    const fake = createFake(first)
    const { page, app, at } = await launch(fake)
    await page.locator('.top').getByRole('button', { name: /^Finish review/ }).click()
    const panel = page.getByRole('dialog', { name: 'Finish review' })
    await panel.getByRole('textbox').first().fill('Please lock the job.')
    await panel.getByRole('button', { name: 'Request changes', exact: true }).click()
    await expect.poll(() => fake.state.reviewers.length).toBe(1)
    await expect(bar(page)).toHaveCount(0)
    fake.push('second', second, { title: 'Lock the job' })
    await close(app)
    await expect(bar((await launch(fake, at)).page)).toContainText('1 new commit since your review')
  })
  test('new commits arrive while the merge request is open: the page says it after taking them over', async () => {
    const fake = reviewed()
    const { page } = await launch(fake)
    fake.push('second', second, { title: 'Lock the job' })
    await button(page, 'Refresh').click()
    await button(page, 'Show the newer version').click()
    await expect(bar(page)).toContainText('1 new commit since your review')
  })
  test('the author changed an earlier commit: no new commit, but new changes', async () => {
    const fake = reviewed()
    const { written } = fake.state.about[sha('head')]
    fake.push('second', second, { squash: true })
    fake.change((s) => (s.about[sha('second')] = { title: 'head', written }))
    const { page } = await launch(fake)
    await expect(bar(page)).toContainText('The author changed earlier commits since your review · 1 file changed')
  })
  test('no answer from GitLab: the page works, and cairn tries again', async () => {
    const fake = reviewed()
    fake.push('second', second)
    fake.change((s) => s.faults.push({ match: '/versions', times: 1, act: 500 }))
    const { page } = await launch(fake)
    await expect(bar(page)).toContainText('cairn cannot tell what is new since your review.')
    await toFiles(page)
    expect(await names(page)).toHaveLength(4)
    await button(page, 'Try again').click()
    await expect(bar(page)).toContainText('1 new commit since your review')
  })
})

test.describe('two views of the changes', () => {
  test('Since your review: only the files that changed, in the reading order, with only the new changes', async () => {
    const order = `<!-- cairn:v1 head=${sha('second')} -->\n1. **high** \`src/worker.ts:61\`: Is this lock right?\n2. **low** \`src/limits.ts\`: One number.\n3. **low** \`docs/guide.md\`: The words.\n<!-- /cairn -->`
    const fake = createFake(first, order)
    fake.decide('requested changes')
    fake.push('second', { ...second, 'docs/guide.md': { old: old.guide, new: guide('A parcel is sent 8 times.', 'Then a person looks at it.') }, [spec]: { new: delta('8 times', '10 minutes') } })
    const { page } = await launch(fake)
    await toFiles(page)
    expect(await names(page)).toEqual(['worker.ts', 'limits.ts', 'guide.md', expect.stringContaining('spec.md')])
    await choose(page, 'Since your review')
    expect(await names(page)).toEqual(['worker.ts', 'guide.md', expect.stringContaining('spec.md')])
    await expect(page.locator('.rail .progress')).toHaveText('0 of 3 viewed')
    await expect(page.locator('.rail .file').nth(1)).toContainText('3')
    // Code.
    await expect.poll(() => changedLines(page)).toEqual(['lock(61)', 'step(61)'])
    await expect(page.getByTestId('page')).toContainText('Compared with the text that you reviewed.')
    // Markdown.
    await file(page, 'guide.md')
    await expect(marks(page, 'changed')).toHaveCount(1)
    await expect(marks(page, 'changed')).toContainText('a person looks at it')
    await expect(page.locator('.row.added')).toHaveCount(0)
    // The changes of a spec are compared with the changes as they were, not with the current spec.
    await file(page, 'spec.md')
    await expect(marks(page, 'changed')).toHaveCount(1)
    await page.getByRole('button', { name: 'Show the old text' }).click()
    await expect(marks(page, 'changed').locator('ins')).toHaveText('10')
    await choose(page, 'All changes')
    await toFiles(page)
    expect(await names(page)).toHaveLength(4)
    await file(page, 'worker.ts')
    await expect.poll(() => changedLines(page)).toContain('retry(20)')
  })
  test('Switch while reading: the same file stays open at the same line or block', async () => {
    const many = Array.from({ length: 70 }, (_, i) => `${i + 20}   retry(${i + 20})`)
    const fake = reviewed({ ...first, 'src/worker.ts': worker(...many) })
    fake.push('second', { 'src/worker.ts': worker(...many, '110   lock(110)'), 'docs/guide.md': { old: old.guide, new: guide('A parcel is sent 8 times.', 'Then a person looks at it.') } })
    const { page } = await launch(fake)
    await file(page, 'worker.ts')
    await number(page, 20).waitFor()
    await scroll(page, 900)
    const top = (await page.locator('.reader').boundingBox())!
    /** A line that is on the screen, a quarter from the top: the place that cairn keeps. */
    let n = 20
    for (; n < 110; n++) if ((await number(page, n).count()) && (await y(page, number(page, n))) > top.y + top.height / 4) break
    expect(n).toBeGreaterThan(22)
    const before = await y(page, number(page, n))
    for (const view of ['Since your review', 'All changes'] as const) {
      await choose(page, view)
      await page.waitForTimeout(500)
      expect(Math.abs((await y(page, number(page, n))) - before)).toBeLessThan(30)
    }
    await file(page, 'guide.md')
    await marks(page, 'changed').last().waitFor()
    await scroll(page, 5000)
    for (const view of ['Since your review', 'All changes'] as const) {
      await choose(page, view)
      await page.waitForTimeout(500)
      await expect(page.locator('.page .kind, .doc').first()).toBeAttached()
      await expect(page.locator('.block', { hasText: 'Then a person looks at it.' }).last()).toBeInViewport()
    }
  })
  test('Switch while reading: from old lines that are only in one view, to the nearest line', async () => {
    const rows = Array.from({ length: 80 }, (_, i) => `  gone(${i + 1})`).join('\n')
    const base = lines('40   step(40)\n' + rows)
    const own = lines('41   kept(41)')
    const fake = reviewed({ 'src/worker.ts': { old: base, new: own } })
    fake.push('second', { 'src/worker.ts': { old: base, new: own.replace('step(110)', 'last(110)') } })
    const { page } = await launch(fake)
    await file(page, 'worker.ts')
    await number(page, 40).waitFor()
    await scroll(page, 1200)
    await expect(number(page, 40)).not.toBeInViewport()
    await choose(page, 'Since your review')
    await expect(number(page, 41)).toBeInViewport()
    await expect(page.locator('[data-line]', { hasText: 'gone(' })).toHaveCount(0)
  })
  test('File that is not new: cairn says it, and offers the next file that changed', async () => {
    const fake = reviewed()
    fake.push('second', second)
    const { page } = await launch(fake)
    await file(page, 'limits.ts')
    await choose(page, 'Since your review')
    await expect(page.getByTestId('page')).toContainText('Nothing changed in this file since your review.')
    expect(await names(page)).toEqual(['worker.ts'])
    await button(page, 'All changes in this file').click()
    await expect.poll(() => changedLines(page)).toEqual(['const limit = 1', 'const limit = 8'])
    await choose(page, 'Since your review')
    await button(page, 'Next changed file: worker.ts').click()
    await expect.poll(() => changedLines(page)).toEqual(['lock(61)', 'step(61)'])
    await expect(button(page, 'Since your review')).toHaveAttribute('aria-pressed', 'true')
  })
  test('After a rebase: changes of the target branch are not new', async () => {
    const fake = reviewed()
    const target = { worker: old.worker.replace('step(3)', 'main(3)'), guide: old.guide.replace('Part 2 tells', 'Part 2 of main tells'), limits: 'const limit = 1\nconst main = 1\n' }
    const rebased: Files = {
      [spec]: first[spec],
      'docs/guide.md': { old: target.guide, new: first['docs/guide.md'].new!.replace('Part 2 tells', 'Part 2 of main tells') },
      'src/limits.ts': { old: target.limits, new: target.limits.replace('limit = 1', 'limit = 8') },
      'src/worker.ts': { old: target.worker, new: first['src/worker.ts'].new!.replace('step(3)', 'main(3)') },
    }
    fake.push('rebased', rebased, { rebase: 'newer main' })
    fake.push('third', { ...rebased, 'src/worker.ts': { old: target.worker, new: second['src/worker.ts'].new!.replace('step(3)', 'main(3)') } }, { title: 'Lock the job' })
    const { page } = await launch(fake)
    await expect(bar(page)).toContainText('1 new commit since your review')
    await expect(bar(page)).toContainText('1 file changed')
    await choose(page, 'Since your review')
    expect(await names(page)).toEqual(['worker.ts'])
    await expect.poll(() => changedLines(page)).toEqual(['lock(61)', 'step(61)'])
  })
  test('Old version is gone: all changes are there, and cairn says why', async () => {
    const fake = reviewed()
    fake.push('second', second)
    fake.change((s) => s.versions.pop())
    const { page } = await launch(fake)
    await expect(bar(page)).toContainText('GitLab no longer has the version')
    await expect(button(page, 'Since your review')).toHaveCount(0)
    await toFiles(page)
    expect(await names(page)).toHaveLength(4)
  })
  test('a comment in the new changes lands at its line in GitLab and in both views', async () => {
    const fake = reviewed()
    fake.push('second', second)
    const { page } = await launch(fake)
    await choose(page, 'Since your review')
    for (const [n, words] of [[61, 'Who opens the lock?'], [62, 'And this step?']] as const) {
      await number(page, n).click()
      await page.keyboard.type(words)
      await button(page, 'Add to review').click()
      await expect(page.locator(`.code-notes[data-at="new:${n}"] .pending`)).toContainText(words)
    }
    expect(fake.state.drafts.map((d) => d.position)).toMatchObject([{ new_line: 61, head_sha: sha('second') }, { new_line: 62, old_line: 62 }])
    // An old line here is not an old line in GitLab.
    await page.locator('[data-deletions] [data-column-number="61"], [data-unified] [data-column-number="61"][data-line-type="change-deletion"]').first().click()
    await expect(page.locator('.said')).toContainText('You cannot comment on these old lines here.')
    await expect(page.getByRole('textbox')).toHaveCount(0)
    await choose(page, 'All changes')
    await expect(page.locator('.code-notes[data-at="new:61"] .pending')).toContainText('Who opens the lock?')
    await expect(page.locator('.said')).toBeEmpty()
  })
  test('a comment on new Markdown, and not on old text', async () => {
    const fake = reviewed()
    fake.push('second', { ...first, 'docs/guide.md': { old: old.guide, new: first['docs/guide.md'].new!.replace('Then it is dead.', 'Nothing else.').replace(/Part 1 tells.*\n\n/, '') } })
    const { page } = await launch(fake)
    await choose(page, 'Since your review')
    await marks(page, 'removed').first().click()
    await page.keyboard.press('c')
    await expect(page.locator('.said')).toContainText('You cannot comment on this old text here.')
    await page.locator('.row', { hasText: 'Nothing else.' }).last().locator('.block').last().click()
    await page.keyboard.press('c')
    await page.keyboard.type('Why not?')
    await button(page, 'Add to review').click()
    await expect(page.locator('main .pending')).toContainText('Why not?')
    const line = fake.state.texts[sha('second')]['docs/guide.md'].split('\n').indexOf('Nothing else.') + 1
    expect(fake.state.drafts[0].position).toMatchObject({ new_line: line })
    await choose(page, 'All changes')
    await expect(page.locator('.row', { hasText: 'Nothing else.' }).locator('.pending')).toContainText('Why not?')
  })
  test('marks, keys and the way back are the same in both views', async () => {
    const fake = reviewed()
    fake.push('second', { ...second, 'docs/guide.md': { old: old.guide, new: guide('See the [worker](../src/worker.ts) and [limits](../src/limits.ts).') } })
    const { page } = await launch(fake)
    await choose(page, 'Since your review')
    await expect(page.locator('.file[aria-current]')).toContainText('guide.md')
    await page.keyboard.press('v')
    await expect(page.locator('.file[aria-current]')).toContainText('worker.ts')
    await expect(page.locator('.rail .progress')).toHaveText('1 of 2 viewed')
    await choose(page, 'All changes')
    await expect(page.locator('.rail .progress')).toHaveText('1 of 4 viewed')
    await choose(page, 'Since your review')
    await file(page, 'guide.md')
    // A link to a file without new changes shows all changes. Going back goes to the text with the link.
    await page.locator('main .doc a', { hasText: 'limits' }).last().click()
    await expect.poll(() => changedLines(page)).toEqual(['const limit = 1', 'const limit = 8'])
    await expect(button(page, 'All changes')).toHaveAttribute('aria-pressed', 'true')
    await page.keyboard.press('b')
    await expect(page.locator('.file[aria-current]')).toContainText('guide.md')
    await expect(page.locator('main .doc a', { hasText: 'limits' }).last()).toBeInViewport()
  })
  test('only files that are gone: there is no file to open, so their names stand beside the conversation', async () => {
    const fake = reviewed({ ...first, 'src/extra.ts': { new: 'x\n' } })
    fake.push('second', first)
    const { page } = await launch(fake)
    await choose(page, 'Since your review')
    await expect(page.locator('.files-tab')).toBeDisabled()
    await expect(page.locator('.talk-side').getByRole('region', { name: 'No longer in this merge request' })).toContainText('extra.ts')
  })
  test('a file that is no longer in the merge request has its name in the list', async () => {
    const fake = reviewed({ ...first, 'src/extra.ts': { new: 'x\n' } })
    fake.push('second', second)
    const { page } = await launch(fake)
    await choose(page, 'Since your review')
    await expect(page.getByRole('region', { name: 'No longer in this merge request' })).toContainText('extra.ts')
  })
})

test.describe('what happened to your question', () => {
  const asked = (line: object, words = 'Can two workers take the same job?', path = 'src/worker.ts') => {
    const fake = createFake(first)
    fake.change((s) => s.discussions.push(discussion(people.robin, words, fake.position(path, line))))
    fake.decide('requested changes')
    return fake
  }
  const answer = (fake: Fake, words: string, at = 0) => fake.change((s) => {
    const list = s.discussions.filter((d) => !d.individual_note)[at].notes
    list.push({ ...list[0], id: list[list.length - 1].id + 10_000, body: words, author: people.sam, created_at: new Date().toISOString(), position: undefined })
  })

  test('Lines changed: old and new lines, the commit, and every answer', async () => {
    const fake = asked({ new_line: 60 })
    fake.push('second', { ...first, 'src/worker.ts': worker('60   lock(60)') }, { follow: true, title: 'Lock the job' })
    answer(fake, 'Not any more.')
    const { page } = await launch(fake)
    await file(page, 'worker.ts')
    const what = thread(page, 'Can two workers').getByRole('group', { name: 'What happened to these lines' })
    await expect(what.locator('pre')).toHaveText(['  retry(60)', '  lock(60)'])
    await expect(what).toContainText(`Changed in ${sha('second').slice(0, 8)} Lock the job`)
    await expect(thread(page, 'Can two workers')).toContainText('Not any more.')
    await what.getByRole('button', { name: 'line 60' }).click()
    await expect(number(page, 60)).toBeInViewport()
    await page.keyboard.press('b')
    await expect(what).toBeInViewport()
    expect(fake.writes()).toEqual([])
  })
  test('Many comments, and many commits since: the first comment is complete first, and after leaving cairn asks no more', async () => {
    const fake = afterTenCommits()
    fake.change((s) => void (s.wait = 150))
    const { page } = await launch(fake)
    const cards = page.getByTestId('conversation').locator('.thread')
    await expect(cards.nth(0).locator('.by')).toHaveText(/Commit 1$/)
    await expect(cards.nth(11).locator('.by')).toHaveCount(0)
    await button(page, 'Merge requests').click()
    await page.getByLabel('Link to a merge request').waitFor()
    const texts = () => fake.log().filter((l) => l.path.includes('/files/')).map((l) => decodeURIComponent(l.path))
    let asked = -1
    await expect.poll(() => asked === (asked = texts().length), { intervals: [600], message: 'cairn goes on asking' }).toBe(true)
    // Only the cards that were asking go on to the end. The others never began.
    for (const name of ['part-12.ts', 'part-17.ts']) expect(texts().filter((path) => path.includes(name))).toEqual([])
    // Back again, every card gets its answer.
    await page.getByRole('button', { name: /Send failed parcels again/ }).first().click()
    await expect(cards.locator('.by')).toHaveCount(12)
  })
  test('Open a resolved comment while the others wait for the next minute: it does not wait with them', async () => {
    const fake = afterTenCommits()
    fake.change((s) => {
      const own = discussion(people.robin, 'Solved already', fake.position('src/part-05.ts', { new_line: 30 }))
      Object.assign(own.notes[0], { resolved: true, resolved_by: people.sam })
      s.discussions.push(own)
      // The 12 other cards need more than this. They leave the last ones for the user.
      s.rate = { limit: 120, seconds: 300 }
    })
    const { page } = await launch(fake)
    const others = page.getByTestId('conversation').locator('.thread', { hasText: 'Why in' })
    await expect(others.nth(0).locator('.by')).toHaveCount(1)
    let asked = -1
    await expect.poll(() => asked === (asked = fake.log().length), { intervals: [600], message: 'the cards go on asking' }).toBe(true)
    await expect(others.nth(11).locator('.by')).toHaveCount(0)
    await thread(page, 'Solved already').getByRole('button', { name: /Solved already/ }).click()
    await expect(thread(page, 'Solved already').locator('.by')).toHaveText(/Commit 1$/)
    await expect(others.nth(11).locator('.by')).toHaveCount(0)
  })
  test('Lines removed: the old lines, and a link to the place', async () => {
    const fake = asked({ new_line: 100 })
    fake.push('second', { ...first, 'src/worker.ts': { old: old.worker, new: worker().new.replace('  retry(100)\n', '') } }, { follow: true, title: 'Try once' })
    const { page } = await launch(fake)
    await file(page, 'worker.ts')
    const what = thread(page, 'Can two workers').getByRole('group', { name: 'What happened to these lines' })
    await expect(what.locator('pre')).toHaveText(['  retry(100)'])
    await expect(what).toContainText('These lines were removed.')
    await expect(what).toContainText(`Removed in ${sha('second').slice(0, 8)} Try once`)
    await what.getByRole('button', { name: 'Go to the place' }).click()
    await expect(number(page, 100)).toBeInViewport()
    await expect(page.locator('[data-line]', { hasText: 'step(101)' }).first()).toBeInViewport()
  })
  test('Lines removed from Markdown: the link goes to the text that stands there now', async () => {
    const text = first['docs/guide.md'].new!
    const line = text.split('\n').indexOf('Then it is dead.') + 1
    const fake = asked({ old_line: line, new_line: line }, 'Dead?', 'docs/guide.md')
    fake.push('second', { ...first, 'docs/guide.md': { old: old.guide, new: text.replace('Then it is dead.\n', 'The end.\n\nA new last line.\n') } }, { follow: true })
    const { page } = await launch(fake)
    await file(page, 'guide.md')
    const what = thread(page, 'Dead?').getByRole('group', { name: 'What happened to these lines' })
    await expect(what.locator('pre').first()).toHaveText('Then it is dead.')
    await what.getByRole('button').first().click()
    await page.waitForTimeout(500)
    const end = page.locator('.block', { hasText: 'The end.' }).last()
    await expect(end).toBeInViewport()
    // What happened to the thread above the text can arrive later. The text stays where it is.
    const before = await y(page, end)
    await page.locator('.above .thread').evaluate((e) => e.append(Object.assign(document.createElement('div'), { style: 'height: 200px' })))
    await expect.poll(() => y(page, end)).toBeCloseTo(before, 0)
  })
  test('Lines did not change: cairn says it, and shows the answer', async () => {
    const fake = asked({ new_line: 60 })
    fake.push('second', { ...first, 'src/worker.ts': worker('90   other(90)') }, { follow: true })
    const { page, app, at } = await launch(fake)
    await file(page, 'worker.ts')
    await expect(thread(page, 'Can two workers')).not.toContainText('did not change')
    await close(app)
    answer(fake, 'They never do.')
    const again = await launch(fake, at)
    await file(again.page, 'worker.ts')
    await expect(thread(again.page, 'Can two workers')).toContainText('The lines did not change.')
    await expect(thread(again.page, 'Can two workers')).toContainText('They never do.')
  })
  test('Lines changed, but not the last one of the thread: GitLab writes nothing, and cairn still shows it', async () => {
    const fake = asked({ new_line: 61, old_line: 61, line_range: { start: { new_line: 59, old_line: 59 }, end: { new_line: 61, old_line: 61 } } })
    fake.push('second', { ...first, 'src/worker.ts': worker('60   lock(60)') }, { follow: true, title: 'Lock the job' })
    const { page } = await launch(fake)
    await expect(bar(page)).toContainText('1 of your threads has an answer or changed lines')
    await button(page, 'Next thread').click()
    const what = thread(page, 'Can two workers').getByRole('group', { name: 'What happened to these lines' })
    await expect(what.locator('pre')).toHaveText(['  step(59)\n  retry(60)\n  step(61)', '  step(59)\n  lock(60)\n  step(61)'])
    await expect(what).toContainText('Lock the job')
    await expect(page.locator('.code-notes[data-at="new:61"]')).toContainText('Can two workers')
    await thread(page, 'Can two workers').getByRole('button', { name: 'Resolve', exact: true }).click()
    await expect(bar(page)).toContainText('All your threads are handled.')
  })
  test('Not resolved automatically: the thread stays open', async () => {
    const fake = asked({ new_line: 60 })
    fake.push('second', { ...first, 'src/worker.ts': worker('60   lock(60)') }, { follow: true })
    const { page } = await launch(fake)
    await file(page, 'worker.ts')
    await expect(thread(page, 'Can two workers').getByRole('button', { name: 'Resolve', exact: true })).toBeVisible()
    await expect(page.locator('.file', { hasText: 'worker.ts' }).getByTitle('1 open thread')).toBeVisible()
    expect(fake.state.discussions[0].notes[0].resolved).toBe(false)
    expect(fake.writes()).toEqual([])
  })
})

test.describe('go through your threads', () => {
  const setup = () => {
    const fake = createFake(first)
    fake.change((s) => s.discussions.push(
      discussion(people.robin, 'First: lock it?', fake.position('src/worker.ts', { new_line: 20 })),
      discussion(people.robin, 'Second: only 8?', fake.position('src/limits.ts', { new_line: 1 })),
      discussion(people.robin, 'Nobody answered this.', fake.position('src/worker.ts', { new_line: 60 })),
      discussion(people.sam, 'A thread of another person.', fake.position('src/worker.ts', { new_line: 100 })),
    ))
    fake.decide('requested changes')
    fake.push('second', { ...first, 'src/worker.ts': worker('20   lock(20)'), 'docs/guide.md': { old: old.guide, new: guide('A parcel is sent 8 times.', 'Then a person looks at it.') } }, { follow: true })
    fake.change((s) => s.discussions[1].notes.push({ ...s.discussions[1].notes[0], id: 90_000, body: 'Yes, only 8.', author: people.sam, position: undefined }))
    return fake
  }
  test('Next thread: after an answer or Resolve the next one is offered, with the number that is left', async () => {
    const fake = setup()
    const { page } = await launch(fake)
    await expect(bar(page)).toContainText('2 of your threads have an answer or changed lines')
    await page.keyboard.press('t')
    // In the order of reading: limits.ts comes before worker.ts.
    await expect(thread(page, 'Second: only 8?')).toBeFocused()
    await thread(page, 'Second: only 8?').getByRole('button', { name: 'Resolve', exact: true }).click()
    await expect(bar(page)).toContainText('1 of your threads has an answer or changed lines')
    await button(page, 'Next thread').click()
    await expect(thread(page, 'First: lock it?')).toBeFocused()
    await expect(thread(page, 'First: lock it?')).toContainText('Changed in')
  })
  test('Last thread: the first file that changed and is not viewed', async () => {
    const fake = setup()
    const { page } = await launch(fake)
    await button(page, 'Next thread').click()
    await thread(page, 'Second: only 8?').getByRole('button', { name: 'Resolve', exact: true }).click()
    await button(page, 'Next thread').click()
    const last = thread(page, 'First: lock it?')
    await last.getByRole('button', { name: 'Answer', exact: true }).click()
    await page.keyboard.type('Thanks.')
    await button(page, 'Add to review').click()
    await expect(bar(page)).toContainText('All your threads are handled.')
    await button(page, 'Next file: guide.md').click()
    await expect(page.locator('.file[aria-current]')).toContainText('guide.md')
    await page.keyboard.press('v')
    await expect(button(page, 'Next file: worker.ts')).toBeVisible()
  })
  for (const [path, other] of [['src/worker.ts', 'code'], ['docs/guide.md', 'Markdown']] as const) test(`the next thread is on the screen, also when more cards above it get their old lines: ${other}`, async () => {
    const own = first[path].new!.split('\n')
    const at = path.endsWith('ts') ? [20, 60, 100] : [own.indexOf('A parcel is sent 8 times.') + 1]
    const fake = createFake(first)
    fake.change((s) => s.discussions.push(...Array.from({ length: 6 }, (_, i) => discussion(people.robin, `Question ${i + 1}. ${'Some more words about it. '.repeat(12)}`, fake.position(path, { new_line: at[i % at.length] })))))
    fake.decide('requested changes')
    fake.push('second', { ...first, [path]: { old: first[path].old, new: own.map((l, i) => (at.includes(i + 1) ? l + ' // other' : l)).join('\n') } }, { follow: true })
    fake.change((s) => (s.delay = 150))
    const { page } = await launch(fake)
    for (let i = 0; i < 6; i++) {
      await button(page, 'Next thread').click()
      await page.waitForTimeout(1500)
      await expect(page.locator('.thread:focus')).toHaveCount(1)
      const [card, reader] = [(await page.locator('.thread:focus').boundingBox())!, (await page.locator('main').boundingBox())!]
      expect(card.y).toBeGreaterThan(reader.y)
      expect(card.y).toBeLessThan(reader.y + reader.height - 100)
    }
  })
  test('in the view with new changes: a thread in another file opens all changes', async () => {
    const { page } = await launch(setup())
    await choose(page, 'Since your review')
    await button(page, 'Next thread').click()
    await expect(thread(page, 'Second: only 8?')).toBeFocused()
    await expect(button(page, 'All changes')).toHaveAttribute('aria-pressed', 'true')
  })
})

test.describe('The place in the conversation', () => {
  const talk = (page: Page) => page.getByTestId('conversation')
  const wheel = async (page: Page, to: number) => {
    const box = (await talk(page).boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.wheel(0, to - (await talk(page).evaluate((e) => e.scrollTop)))
    await expect.poll(() => talk(page).evaluate((e) => e.scrollTop)).toBe(to)
  }
  const leave = (page: Page) => page.locator('.band').getByRole('button', { name: 'Merge requests', exact: true }).click()
  const again = async (page: Page) => {
    await page.getByLabel('Link to a merge request').fill(link)
    await page.getByRole('button', { name: 'Open', exact: true }).click()
    await talk(page).waitFor()
  }
  /** The first thread on the screen, and how far below the top of the page it stands. */
  const top = (page: Page) => talk(page).evaluate((e) => {
    const at = e.getBoundingClientRect().top
    const card = [...e.querySelectorAll<HTMLElement>('[data-thread]')].find((c) => c.getBoundingClientRect().bottom > at)!
    return { thread: card.dataset.thread, top: Math.round(card.getBoundingClientRect().top - at) }
  })
  const many = () => {
    const fake = createFake(first)
    fake.change((s) => s.discussions.push(...Array.from({ length: 20 }, (_, i) => discussion(people.sam, `Question ${i + 1}. ${'Some more words about it. '.repeat(20)}`))))
    return fake
  }

  test('Back in the conversation, Something new above it: the same thread stands at the same height, also after a restart', async () => {
    const fake = many()
    const { app, page, at } = await launch(fake)
    await wheel(page, 1500)
    const then = await top(page)
    // At once, without waiting until cairn stored it.
    await leave(page)
    await again(page)
    await expect.poll(() => top(page)).toEqual(then)
    await wheel(page, 1700)
    const later = await top(page)
    expect(later).not.toEqual(then)
    await leave(page)
    await close(app)
    fake.change((s) => void s.discussions.unshift(discussion(people.sam, `News. ${'And why that is. '.repeat(40)}`)))
    const next = await start(at, fake)
    await next.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1440, 900))
    await again(next.page)
    await expect(thread(next.page, 'News.')).toHaveCount(1)
    await expect.poll(() => top(next.page)).toEqual(later)
  })

  test('No place stored: a file, the top, and the review of an older cairn', async () => {
    const fake = many()
    const { page } = await launch(fake)
    await wheel(page, 1500)
    // After a file, the conversation starts at the top, as it did.
    await file(page, 'guide.md')
    await button(page, /^Conversation/).click()
    expect(await talk(page).evaluate((e) => e.scrollTop)).toBe(0)
    await leave(page)
    await again(page)
    expect(await talk(page).evaluate((e) => e.scrollTop)).toBe(0)
  })
})
