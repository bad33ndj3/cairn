import { expect, type Page } from '@playwright/test'
import { newFolder, picture, start, test } from './app'
import { createFake, discussion, link, people, type Fake, type Files } from './fake-gitlab'

// The conversation tab: the description as a page, threads, pending comments, the Checks card, and the Finish review dialog.
const before = Array.from({ length: 60 }, (_, i) => `  step(${i + 1})`)
const after = before.map((l, i) => (i === 33 || (i > 34 && i < 44) ? l.replace('step', 'retry') : l))
const text = (lines: string[]) => lines.join('\n') + '\n'
const guide = '# Parcels\n\nA parcel is sent at most 8 times.\n\nThen it is dead.\n'
const files: Files = {
  'src/worker.ts': { old: text(before), new: text(after) },
  'docs/guide.md': { old: guide.replace('8', '3'), new: guide },
  'src/other.ts': { old: 'const a = 1\n', new: 'const a = 2\n' },
}
const description = [
  '## Why',
  '',
  'A courier sometimes refuses a parcel because its own system is down. Today we drop the parcel after one attempt.',
  '',
  '## What changes',
  '',
  '- The wait doubles after every failed attempt.',
  '- After attempt 8 the parcel is marked as dead, not dropped.',
  '',
  '## Not in this merge request',
  '',
  'A screen to send dead parcels again.',
].join('\n')
const kim = { id: 3, name: 'Kim', username: 'kim' }

const launch = async (fake: Fake) => {
  const run = await start(newFolder(), fake)
  await run.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1440, 900))
  await run.page.getByLabel('Link to a merge request').fill(link)
  await run.page.getByRole('button', { name: 'Open', exact: true }).click()
  await run.page.getByTestId('conversation').waitFor()
  return run
}
const conversation = (page: Page) => page.getByTestId('conversation')
const checks = (page: Page) => conversation(page).locator('.checks-card')
const summary = (page: Page) => checks(page).locator('summary')
const refresh = async (page: Page) => {
  await page.locator('.status-bar').getByRole('button', { name: 'Refresh' }).click()
  await expect(page.locator('.status-bar').getByRole('button', { name: 'Refresh' })).toBeEnabled()
}
const panel = (page: Page) => page.getByRole('dialog', { name: 'Finish review' })
const finish = (page: Page) => page.locator('.top').getByRole('button', { name: /^Finish review/ }).click()
const decide = (page: Page, name: 'Approve' | 'Request changes' | 'Comment') => panel(page).getByRole('button', { name, exact: true })
const comment = async (page: Page, words: string) => {
  await conversation(page).getByRole('button', { name: 'Write a comment' }).click()
  await page.keyboard.type(words)
  await page.keyboard.press('ControlOrMeta+Enter')
  await expect(conversation(page).locator('.pending', { hasText: words })).toBeVisible()
}
/** What people wrote, without the news of GitLab. */
const bodies = (fake: Fake) => fake.state.discussions.flatMap((d) => d.notes.filter((n: any) => !n.system).map((n: any) => n.body))

test.describe('the conversation', () => {
  test('The description as a page, threads, a pending comment and the Checks card beside it', async () => {
    const fake = createFake(files, description)
    fake.change((s) => {
      s.discussions.push(discussion(people.sam, 'Can two workers pick up the same parcel here?', fake.position('src/worker.ts', { new_line: 36 })))
      s.discussions.push(discussion(kim, 'Nice to see this one.'))
      Object.assign(s.mr, { detailed_merge_status: 'not_approved', has_conflicts: false, blocking_discussions_resolved: true, head_pipeline: { id: 10482, status: 'success' } })
      s.approvals = { ...s.approvals, required: 2, by: [kim] }
    })
    const { page } = await launch(fake)
    const talk = conversation(page)
    await expect(talk.getByRole('region', { name: 'Description' })).toContainText('Sam opened this')
    await expect(talk.getByRole('region', { name: 'Description' }).getByRole('heading', { name: 'What changes' })).toBeVisible()
    await comment(page, 'Does a timeout count as a refusal too?')
    await expect(summary(page)).toHaveText(/Not ready to merge\s*Waiting for approval: 1 of 2\./)
    await expect(checks(page).locator('.check')).toHaveText([
      'Pipeline passed',
      '1 of 2 approvalsKim approved. Waiting on you',
      '1 open thread',
      'No conflicts',
    ])
    // The text column and the side column stand next to each other.
    const [text, side] = [await talk.locator('.talk-main').boundingBox(), await talk.locator('.talk-side').boundingBox()]
    expect(side!.x).toBeGreaterThan(text!.x + text!.width)
    expect(fake.writes().filter((w) => !w.path.includes('draft_notes'))).toEqual([])
    await talk.evaluate((e) => e.scrollTo(0, 0))
    await picture(page, 'conversation-restyle-conversation')
  })

  test('Wide text in the description: it stays in its column, and only the code and the table scroll', async () => {
    const wide = `parcel ${'and another parcel '.repeat(20)}`
    const cells = Array.from({ length: 14 }, (_, i) => `courier_number_${i}`)
    const row = (all: string[]) => `| ${all.join(' | ')} |`
    const text = ['## Why', '', `A long line of normal words. ${'It goes on and on. '.repeat(12)}`, '', '- `one_very_long_name_' + 'of_a_parcel_'.repeat(12) + '`', '', '```', wide, '```', '', row(cells), row(cells.map(() => '---')), row(cells)].join('\n')
    const fake = createFake(files, text)
    fake.change((s) => s.discussions.push(discussion(kim, `Look:\n\n\`\`\`\n${wide}\n\`\`\`\n`)))
    const { app, page } = await launch(fake)
    const talk = conversation(page)
    await expect(talk.locator('.description pre')).toBeVisible()
    for (const width of [1512, 1440, 1000, 700]) {
      await app.evaluate(({ BrowserWindow }, width) => BrowserWindow.getAllWindows()[0].setContentSize(width, 900), width)
      await expect.poll(() => page.evaluate(() => innerWidth)).toBe(width)
      const out = await talk.locator('.talk-main').evaluate((main) => {
        const edge = main.getBoundingClientRect().right + 1
        // What stands inside a box that scrolls may be wider.
        return [...main.querySelectorAll('*')].filter((e) => !e.parentElement!.closest('.wide') && e.getBoundingClientRect().right > edge).map((e) => `${e.tagName} ${e.className}`)
      })
      expect(out, `at ${width} pixels`).toEqual([])
      expect(await talk.evaluate((e) => e.scrollWidth - e.clientWidth), `at ${width} pixels`).toBe(0)
      for (const box of ['.description pre.wide', '.description div.wide']) expect(await talk.locator(box).evaluate((e) => e.scrollWidth > e.clientWidth)).toBe(true)
    }
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1512, 900))
    await picture(page, 'conversation-wide-text')
  })

  test('Checks after a push: the verdict and pipeline both follow the latest head', async () => {
    const fake = createFake(files, description)
    fake.change((s) => Object.assign(s.mr, { detailed_merge_status: 'ci_must_pass', head_pipeline: { status: 'failed' } }))
    const { page } = await launch(fake)
    await expect(checks(page).locator('.check').first()).toHaveText('Pipeline failed')
    fake.push('green', files)
    fake.change((s) => Object.assign(s.mr, { detailed_merge_status: 'mergeable', head_pipeline: { status: 'success' } }))
    await refresh(page)
    await expect(page.getByRole('button', { name: 'Show the newer version' })).toBeVisible()
    await expect(summary(page)).toHaveText('Ready to merge')
    await expect(checks(page).locator('.check').first()).toHaveText('Pipeline passed')
    await expect(page.locator('.status-bar')).not.toContainText('Pipeline failed')
    await picture(page, 'checks-after-push')
    expect(fake.writes()).toEqual([])
  })

  test('Not mergeable: draft, behind, conflict, pipeline running, approvals missing: one reason in the order of RULES.md', async () => {
    const fake = createFake(files)
    fake.change((s) => {
      Object.assign(s.mr, { draft: true, detailed_merge_status: 'conflict', has_conflicts: true, blocking_discussions_resolved: true, head_pipeline: { id: 10482, status: 'running' } })
      s.approvals = { ...s.approvals, required: 2, by: [kim] }
    })
    const { page } = await launch(fake)
    const steps: [string, (s: Fake['state']) => void, RegExp][] = [
      ['conflict', () => {}, /Not ready to merge\s*There is a conflict with main\./],
      ['behind', (s) => Object.assign(s.mr, { has_conflicts: false, detailed_merge_status: 'need_rebase' }), /Not ready to merge\s*The branch is behind main\. Rebase it first\./],
      ['approvals missing', (s) => Object.assign(s.mr, { detailed_merge_status: 'not_approved' }), /Not ready to merge\s*Waiting for approval: 1 of 2\./],
      ['pipeline running', (s) => ((s.approvals.by = [kim, people.sam]), Object.assign(s.mr, { detailed_merge_status: 'ci_still_running' })), /Not ready to merge\s*The pipeline is still running\./],
      ['draft', (s) => Object.assign(s.mr, { detailed_merge_status: 'draft_status', head_pipeline: { id: 10483, status: 'success' } }), /Not ready to merge\s*It is a draft\./],
      ['ready', (s) => Object.assign(s.mr, { draft: false, detailed_merge_status: 'mergeable' }), /^Ready to merge$/],
    ]
    for (const [name, change, words] of steps) {
      await test.step(name, async () => {
        fake.change(change)
        await refresh(page)
        await expect(summary(page)).toHaveText(words)
        // One reason, never two.
        await expect(checks(page).locator('.checks-reason')).toHaveCount(name === 'ready' ? 0 : 1)
        if (name === 'conflict') {
          await expect(checks(page).locator('.check')).toHaveText(['Pipeline running', /^1 of 2 approvals/, 'No open threads', 'Conflict with main', /^Draft/])
          await picture(page, 'conversation-restyle-checks-open')
        }
      })
    }
    await test.step('The card folds, and stays folded after a look', async () => {
      fake.change((s) => Object.assign(s.mr, { draft: true, detailed_merge_status: 'draft_status' }))
      await refresh(page)
      await summary(page).click()
      await expect(checks(page).locator('.checks')).toBeHidden()
      await expect(summary(page)).toHaveText(/Not ready to merge\s*It is a draft\./)
      await refresh(page)
      await expect(checks(page).locator('.checks')).toBeHidden()
      await picture(page, 'conversation-restyle-checks-folded')
      await summary(page).click()
      await expect(checks(page).locator('.checks')).toBeVisible()
    })
    await test.step('Merged: no Checks card', async () => {
      fake.change((s) => (s.mr.state = 'merged'))
      await refresh(page)
      await expect(page.locator('.top .wants')).toContainText('Merged')
      await expect(checks(page)).toHaveCount(0)
    })
    expect(fake.writes()).toEqual([])
  })
})

test.describe('Finish review', () => {
  test('One of several comments not sent: the sent ones leave the pending list, the rest stay, and Try again sends no second copy', async () => {
    const fake = createFake(files)
    fake.change((s) => (s.refuse = 'Two'))
    const { page } = await launch(fake)
    await comment(page, 'One')
    await comment(page, 'Two')
    await comment(page, 'Three')
    await finish(page)
    await test.step('The dialog: in the middle, with the warning about unread files', async () => {
      await expect(panel(page).getByRole('heading', { name: 'Finish review' })).toBeVisible()
      await expect(panel(page)).toContainText('3 pending comments, only you can see them')
      await expect(panel(page).locator('.unread')).toHaveText('3 files not viewed yet')
      // The fake does not say whether it can be merged yet.
      await expect(summary(page)).toHaveText(/Checking if it can be merged\s*GitLab is still checking\./)
      const box = (await panel(page).boundingBox())!
      expect(Math.abs(box.x + box.width / 2 - 720)).toBeLessThan(2)
      await picture(page, 'conversation-restyle-finish-review')
    })
    await test.step('GitLab refuses one: the others leave the list, it stays pending', async () => {
      await decide(page, 'Comment').click()
      await expect(panel(page).getByRole('alert')).toContainText('1 of 3 comments was not sent')
      await expect(panel(page).getByRole('alert')).toContainText('It is still pending. The others are sent.')
      await expect(panel(page).locator('.pending-list > li')).toHaveCount(1)
      await expect(panel(page).locator('.pending-list')).toContainText('Two')
      await picture(page, 'conversation-restyle-not-sent-dialog')
      expect(bodies(fake)).toEqual(['One', 'Three'])
    })
    await test.step('In the conversation: a card says it, and the comment is still pending', async () => {
      await panel(page).getByRole('button', { name: 'Close' }).click()
      await expect(panel(page)).toBeHidden()
      const card = conversation(page).locator('.talk-main .state-card')
      await expect(card).toContainText('1 comment was not sent')
      await expect(card).toContainText('GitLab did not take this comment')
      await expect(conversation(page).locator('.pending')).toHaveCount(1)
      await expect(conversation(page).locator('.pending')).toContainText('Two')
      await expect(page.locator('.top').getByRole('button', { name: /^Finish review/ })).toHaveText('Finish review · 1 pending')
      await picture(page, 'conversation-restyle-not-sent')
    })
    await test.step('Try again when GitLab takes it: sent once, nothing pending', async () => {
      fake.change((s) => (s.refuse = undefined))
      await conversation(page).locator('.talk-main .state-card').getByRole('button', { name: 'Open Finish review' }).click()
      await panel(page).getByRole('button', { name: 'Try again' }).click()
      await expect(panel(page)).toBeHidden()
      await expect(page.locator('.pending')).toHaveCount(0)
      await expect(conversation(page).locator('.talk-main .state-card')).toHaveCount(0)
      expect(bodies(fake)).toEqual(['One', 'Three', 'Two'])
      expect(fake.state.drafts).toEqual([])
    })
  })
})

test('Thread with a diff: read the lines beside the reading order and reply in place', async () => {
  const fake = createFake(files, description)
  fake.change((s) => s.discussions.push(discussion(people.sam, 'Is this the retry?', fake.position('src/worker.ts', { new_line: 34 }))))
  const { page } = await launch(fake)
  // The files are only in the Files tab. Beside the talk stands where to start.
  await expect(page.locator('.talk-side').getByRole('button', { name: /^Start with 1\./ })).toBeVisible()
  await expect(page.locator('.file, .tree, .file-filters, .show-files, .hide-files')).toHaveCount(0)
  const thread = conversation(page).locator('.thread')
  await expect(thread.locator('.deletion')).toContainText('step(34)')
  await expect(thread.locator('.addition')).toContainText('retry(34)')
  await picture(page, 'conversation-thread')
  await thread.getByRole('textbox', { name: 'Reply to Sam' }).click()
  await page.keyboard.type('Yes, it is.')
  await expect(thread.getByRole('textbox', { name: 'Answer to Sam' })).toHaveValue('Yes, it is.')
  expect(fake.writes()).toEqual([])
})
