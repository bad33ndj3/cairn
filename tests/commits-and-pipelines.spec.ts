import { expect, type Page } from '@playwright/test'
import { newFolder, picture, start, test } from './app'
import { createFake, fifteenPipelines, link, sha, type Fake, type Files } from './fake-gitlab'

// The Commits and Pipelines tabs of a merge request. They only read. Invented data only.
const files: Files = {
  'docs/retry.md': { old: '# Retry\n\nOnce.\n', new: '# Retry\n\nAt most 8 times.\n' },
  'src/worker.ts': { old: 'const tries = 1\n', new: 'const tries = 8\n' },
  'src/dead.ts': { new: 'export const dead = true\n' },
}
const description = [
  'Why we send failed parcels again.',
  '',
  `<!-- cairn:v1 head=${sha('third')} -->`,
  '1. **high** `docs/retry.md`: What changes.',
  '2. **medium** `src/worker.ts`: The number of tries.',
  '3. **low** `src/dead.ts`: The dead state.',
  '<!-- /cairn -->',
].join('\n')

/** Three commits: the first from yesterday, the other two from today. 15 pipelines on them. */
function sample(lines?: number) {
  const fake = createFake({ 'docs/retry.md': files['docs/retry.md'] }, description)
  fake.push('second', { ...files, 'src/dead.ts': { new: '' } }, { title: 'Count the tries' })
  fake.push('third', files, { title: 'Mark parcels as dead' })
  fake.change((s) => {
    const yesterday = new Date()
    yesterday.setDate(yesterday.getDate() - 1)
    s.about[s.commits[2]].written = yesterday.toISOString()
    s.about[s.commits[2]].title = 'Propose retry-parcels'
    fifteenPipelines(s, lines)
    s.mr.head_pipeline = { id: s.pipelines![0].id, status: 'failed' }
  })
  return fake
}

const launch = async (fake: Fake, clock = false) => {
  const run = await start(newFolder(), fake)
  await run.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1440, 900))
  if (clock) await run.page.clock.install()
  await run.page.getByLabel('Link to a merge request').fill(link)
  await run.page.getByRole('button', { name: 'Open', exact: true }).click()
  await run.page.getByTestId('conversation').waitFor()
  return run
}
const tabs = (page: Page) => page.locator('header.top nav.tabs')
const tab = (page: Page, name: string) => tabs(page).getByRole('button', { name: new RegExp(`^${name}`) })
const pipelines = (page: Page) => page.getByTestId('pipelines')
const rows = (page: Page) => pipelines(page).locator('table.pipes tbody tr')
const log = (page: Page) => pipelines(page).getByRole('log')
const job = (page: Page, name: string) => pipelines(page).getByRole('button', { name: new RegExp(`^\\S+ ${name}\\b`) })
const traces = (fake: Fake) => fake.log().filter((l) => l.path.endsWith('/trace')).map((l) => Number(l.path.split('/jobs/')[1].split('/')[0]))

test('Commits after another target branch: the list is the one of the new target branch', async () => {
  const fake = sample()
  const { page } = await launch(fake)
  await expect(tab(page, 'Commits')).toHaveText('Commits 3')
  // The new target branch has the first commit already. Nobody pushed.
  fake.retarget('release', files)
  fake.change((s) => void s.commits.pop())
  await page.locator('.status-bar').getByRole('button', { name: 'Refresh' }).click()
  await page.getByRole('button', { name: 'Show the newer version' }).first().click()
  await expect(tab(page, 'Commits')).toHaveText('Commits 2')
  await tab(page, 'Commits').click()
  await expect(page.getByText('Propose retry-parcels')).toHaveCount(0)
})

test.describe('commits and pipelines', () => {
  test('Commits by day: authors, ids, files with their place, copy and open', async () => {
    const fake = sample()
    const { page, app } = await launch(fake)
    await test.step('Counts on the tabs', async () => {
      await expect(tabs(page).locator('.tab')).toHaveText(['Conversation 0 open', 'Files 3', 'Commits 3', 'Pipelines 15'])
    })
    await tab(page, 'Commits').click()
    const commits = page.getByTestId('commits')
    await test.step('Today and Yesterday, newest first', async () => {
      await expect(tab(page, 'Commits')).toHaveAttribute('aria-current', 'page')
      await expect(page.getByRole('navigation', { name: 'Changed files' })).toHaveCount(0)
      await expect(commits.locator('.commit-group')).toHaveText(['Today', 'Yesterday'])
      await expect(commits.locator('.commit-title strong')).toHaveText(['Mark parcels as dead', 'Count the tries', 'Propose retry-parcels'])
      await expect(commits.locator('.commit').first()).toContainText('Sam authored')
      await expect(commits.locator('.commits-head')).toContainText('3 commits')
    })
    await test.step('The files of a commit with their place in the reading order', async () => {
      const first = commits.locator('.commit').first()
      await expect(first.locator('.file-pill')).toHaveText(['1. retry.md', '2. worker.ts', '3. dead.ts'])
      await expect(first.locator('.commit-end')).toContainText(/\+\d+ −\d+/)
      await picture(page, 'commits')
    })
    await test.step('Copy the full id', async () => {
      await commits.locator('.commit').first().getByRole('button', { name: 'Copy commit id' }).click()
      await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe(fake.state.commits[0])
    })
    await test.step('A file of a commit opens in the Files tab', async () => {
      await commits.locator('.commit').first().getByRole('button', { name: /worker\.ts/ }).click()
      await expect(tab(page, 'Files')).toHaveAttribute('aria-current', 'page')
      await expect(page.locator('.file[aria-current="page"]')).toHaveAttribute('data-path', 'src/worker.ts')
    })
    expect(fake.writes()).toEqual([])
  })

  test('15 pipelines: the newest on top with its failed job, the list with a count per status', async () => {
    const fake = sample()
    const { page } = await launch(fake)
    await tab(page, 'Pipelines').click()
    await test.step('All pipelines', async () => {
      await expect(rows(page)).toHaveCount(15)
      await expect(pipelines(page).locator('.pipes-head')).toContainText('All pipelines15')
      await expect(pipelines(page).locator('.pipes-count')).toHaveText('7 passed · 8 failed')
      await expect(rows(page).first()).toContainText('Failed#10482 merge request')
      await expect(rows(page).nth(1)).toContainText('#10479 branch')
      await expect(rows(page).first().getByRole('img')).toHaveAttribute('aria-label', 'Stages: build passed, test passed, quality failed, deploy manual')
      await expect(rows(page).first()).toContainText('14m 12s')
    })
    await test.step('The newest pipeline with its stages, and lint open', async () => {
      const box = pipelines(page).locator('.pipe-box')
      await expect(box.locator('.pipe-head')).toContainText('FailedPipeline #10482latest of 15 · for')
      await expect(box.locator('.pipe-head')).toContainText('Mark parcels as dead · 14m 12s')
      await expect(box.locator('.stage-head')).toHaveText(['build2/2', 'test3/3', 'quality1/2', 'deploy0/1'])
      await expect(job(page, 'lint')).toHaveAttribute('aria-pressed', 'true')
      await expect(box.locator('.job-head')).toContainText('Job: lint')
      await expect(log(page).locator('.log-line.danger').first()).toHaveText(/worker\.go:43:4: Error return value/)
      await expect(log(page)).not.toContainText('\x1b')
      await picture(page, 'pipelines')
    })
    await test.step('Choose an older pipeline', async () => {
      await pipelines(page).getByRole('button', { name: 'Show pipeline #10461' }).click()
      await expect(pipelines(page).locator('.pipe-head h2')).toHaveText('Pipeline #10461')
      await expect(pipelines(page).locator('.stage-head')).toHaveText(['build1/2', 'test0/3', 'quality0/2', 'deploy0/1'])
      await expect(job(page, 'compile')).toHaveAttribute('aria-pressed', 'true')
      await expect(rows(page).nth(8)).toHaveAttribute('aria-current', 'true')
      // The pipeline that is shown has a short bar in the accent colour before it, and no fill.
      const shown = await rows(page).nth(8).locator('td').first().evaluate((cell) => {
        const bar = getComputedStyle(cell, '::before'), probe = document.createElement('i')
        probe.style.color = 'var(--accent)'
        cell.append(probe)
        const accent = getComputedStyle(probe).color
        probe.remove()
        return { fill: getComputedStyle(cell).backgroundColor, bar: bar.backgroundColor === accent && bar.width, same: cell.getBoundingClientRect().height === cell.parentElement!.previousElementSibling!.getBoundingClientRect().height }
      })
      expect(shown).toEqual({ fill: 'rgba(0, 0, 0, 0)', bar: '2px', same: true })
    })
    expect(fake.writes()).toEqual([])
  })

  test('A job that has not run: it says so, and cairn does not ask for its log', async () => {
    const fake = sample()
    const { page } = await launch(fake)
    await tab(page, 'Pipelines').click()
    await job(page, 'review-app').click()
    await expect(job(page, 'review-app')).toHaveAttribute('aria-pressed', 'true')
    await expect(pipelines(page).locator('.job-not-run')).toHaveText('This job starts by hand. It has not run yet.')
    await expect(log(page)).toHaveCount(0)
    await picture(page, 'job-not-run')
    const manual = fake.state.pipelines![0].jobs.find((j) => j.name === 'review-app')!
    expect(traces(fake)).not.toContain(manual.id)
    await job(page, 'sast').click()
    await expect(log(page)).toContainText('Job succeeded')
    expect(fake.writes()).toEqual([])
  })

  test('A log of 10,000 lines: the end first, 500 lines at a time, as text', async () => {
    const fake = sample(10_000)
    const { page } = await launch(fake)
    await tab(page, 'Pipelines').click()
    await expect(job(page, 'lint')).toHaveAttribute('aria-pressed', 'true')
    // A long task of the screen is a window that does not answer.
    await page.evaluate(() => {
      const w = window as any
      w.longest = 0
      new PerformanceObserver((list) => list.getEntries().forEach((e) => (w.longest = Math.max(w.longest, e.duration)))).observe({ type: 'longtask' })
    })
    await job(page, 'unit').click()
    await test.step('The last line shows at once, at the bottom', async () => {
      const last = log(page).locator('.log-line').last()
      await expect(last).toHaveText('Job succeeded')
      await expect(last).toHaveClass(/success/)
      await expect(last).toBeInViewport()
      await expect(log(page).locator('.log-line')).toHaveCount(500)
      expect(await log(page).getAttribute('data-total')).toBe('10000')
      await expect.poll(() => log(page).evaluate((e) => Math.round(e.scrollHeight - e.scrollTop - e.clientHeight))).toBeLessThanOrEqual(1)
      // The HTML in the log is text.
      await expect(log(page).locator('.log-line').last().locator('xpath=preceding-sibling::div[1]')).toHaveText('ok  parcels/unit/case-9999  <b>9999</b>')
      await expect(log(page).locator('b')).toHaveCount(0)
      await picture(page, 'job-log')
    })
    await test.step('Show 500 earlier lines: the line on top stays in place', async () => {
      const more = log(page).getByRole('button', { name: 'Show 500 earlier lines (9500 more)' })
      const top = log(page).locator('.log-line', { hasText: 'case-9501 ' })
      await log(page).evaluate((e) => (e.scrollTop = 0))
      const before = (await top.boundingBox())!.y
      await more.click()
      await expect(log(page).locator('.log-line')).toHaveCount(1000)
      await expect(log(page).getByRole('button', { name: 'Show 500 earlier lines (9000 more)' })).toBeVisible()
      await expect.poll(async () => Math.abs((await top.boundingBox())!.y - before)).toBeLessThan(40)
    })
    const longest = await page.evaluate(() => (window as any).longest as number)
    test.info().annotations.push({ type: 'result', description: `Longest task while the log opened: ${Math.round(longest)} ms` })
    expect(longest).toBeLessThan(2000)
    // One read of the log for both pages.
    const unit = fake.state.pipelines![0].jobs.find((j) => j.name === 'unit')!
    expect(traces(fake).filter((id) => id === unit.id)).toHaveLength(1)
    expect(fake.writes()).toEqual([])
  })

  test('Commits refused after a push: the old count and commits disappear', async () => {
    const fake = sample()
    const { page } = await launch(fake)
    await expect(tab(page, 'Commits')).toHaveText('Commits 3')
    fake.push('fourth', files)
    fake.change((s) => (s.faults = [{ match: 'merge_requests/12/commits', times: 10, act: 403 }]))
    await page.locator('.status-bar').getByRole('button', { name: 'Refresh' }).click()
    await page.getByRole('button', { name: 'Show the newer version' }).click()
    await tab(page, 'Commits').click()
    const commits = page.getByTestId('commits')
    await expect(commits.getByRole('alert')).toContainText('cairn could not get the commits')
    await expect(tab(page, 'Commits')).toHaveText('Commits')
    await expect(commits.locator('.commit')).toHaveCount(0)
    await picture(page, 'commits-refused')
    fake.change((s) => (s.faults = []))
    await commits.getByRole('button', { name: 'Try again' }).click()
    await expect(commits.locator('.commit')).toHaveCount(4)
    expect(fake.writes()).toEqual([])
  })

  test('Choose pipeline 51: its jobs load on demand', async () => {
    const fake = sample(10)
    fake.change((s) => {
      const row = s.pipelines![1]
      s.pipelines = Array.from({ length: 51 }, (_, i) => ({ ...row, id: 2000 - i }))
    })
    const { page } = await launch(fake)
    await tab(page, 'Pipelines').click()
    await expect(rows(page)).toHaveCount(51)
    const asked = () => fake.log().some((l) => l.path.includes('/pipelines/1950/jobs'))
    expect(asked()).toBe(false)
    await rows(page).last().getByRole('button').click()
    await expect(pipelines(page).getByRole('region', { name: 'Pipeline #1950' }).locator('.job')).toHaveCount(8)
    expect(asked()).toBe(true)
    expect(fake.writes()).toEqual([])
  })

  test('Refresh the same pipeline: job duration and log change together', async () => {
    const fake = sample(10)
    const { page } = await launch(fake)
    await tab(page, 'Pipelines').click()
    await expect(log(page)).toContainText('Job failed')
    fake.change((s) => {
      const lint = s.pipelines![0].jobs.find((j) => j.name === 'lint')!
      lint.duration = 57
      s.logs![lint.id] = 'Another failure'
    })
    await page.locator('.status-bar').getByRole('button', { name: 'Refresh' }).click()
    await expect(job(page, 'lint')).toContainText('57s')
    await expect(log(page)).toContainText('Another failure')
    expect(fake.writes()).toEqual([])
  })

  test('A running pipeline gets new log lines on the next background check', async () => {
    const fake = sample(10)
    fake.change((s) => {
      const row = s.pipelines![0]
      row.status = 'running'
      s.mr.head_pipeline.status = 'running'
      const lint = row.jobs.find((j) => j.name === 'lint')!
      lint.status = 'running'
      s.logs![lint.id] = 'Starting lint'
    })
    const { page } = await launch(fake, true)
    await tab(page, 'Pipelines').click()
    await expect(log(page)).toContainText('Starting lint')
    fake.change((s) => {
      const lint = s.pipelines![0].jobs.find((j) => j.name === 'lint')!
      s.logs![lint.id] += '\nChecking packages'
    })
    await page.clock.runFor(30_000)
    await expect(log(page)).toContainText('Checking packages')
    expect(fake.writes()).toEqual([])
  })

  test('Only successful jobs count as passed', async () => {
    const fake = sample(10)
    fake.change((s) => {
      const jobs = s.pipelines![0].jobs
      for (const j of jobs) j.status = 'success'
      s.pipelines = ['canceled', 'manual', 'skipped', 'failed', 'success'].map((status, i) => ({
        ...s.pipelines![0], id: 700 + i, status: 'success', jobs: [{ ...jobs[0], status, allow_failure: true }],
      }))
    })
    const { page } = await launch(fake)
    await tab(page, 'Pipelines').click()
    for (let i = 0; i < 5; i++) {
      await rows(page).nth(i).getByRole('button').click()
      const box = pipelines(page).getByRole('region', { name: `Pipeline #${700 + i}` })
      await expect(box).toContainText('Choose a job')
      await expect(box.locator('.job-part')).toContainText(['1 canceled', '1 manual', '1 skipped', '1 failed (allowed)', 'Every job passed'][i])
      await expect(box.getByText(/Every job passed/)).toHaveCount(i === 4 ? 1 : 0)
    }
    expect(fake.writes()).toEqual([])
  })

  test('GitLab does not answer: the tab says so, and Try again shows the pipelines', async () => {
    const fake = sample()
    fake.change((s) => (s.faults = [{ match: 'merge_requests/12/pipelines', times: 1, act: 500 }]))
    const { page } = await launch(fake)
    await tab(page, 'Pipelines').click()
    const alert = pipelines(page).getByRole('alert')
    await expect(alert).toContainText('cairn could not get the pipelines. GitLab has a problem (HTTP 500).')
    await expect(tab(page, 'Pipelines')).toHaveText('Pipelines')
    await alert.getByRole('button', { name: 'Try again' }).click()
    await expect(rows(page)).toHaveCount(15)
    await expect(tab(page, 'Pipelines')).toHaveText('Pipelines 15')
  })

  test('From the status bar: Pipeline failed opens the Pipelines tab with the failed job', async () => {
    const fake = sample()
    const { page } = await launch(fake)
    await page.locator('.status-bar').getByRole('button', { name: 'Pipeline failed' }).click()
    await expect(tab(page, 'Pipelines')).toHaveAttribute('aria-current', 'page')
    await expect(job(page, 'lint')).toHaveAttribute('aria-pressed', 'true')
    await tab(page, 'Conversation').click()
    await expect(page.getByTestId('conversation')).toBeVisible()
  })
})
