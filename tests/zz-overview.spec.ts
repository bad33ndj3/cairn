import { expect } from '@playwright/test'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { newFolder, start, test } from './app'
import { createFake, other, people } from './fake-gitlab'
import { sample } from './sample'

// Makes the pictures of this design. Invented data only.
//   OVERVIEW_OUT=<folder> OVERVIEW_LIST=<list.json> OVERVIEW_FONTS=<fonts.conf> npx playwright test tests/zz-overview.spec.ts
const out = process.env.OVERVIEW_OUT!
const statusFacts: Record<string, object> = {
  'waiting for approval': { pipeline: 'success' },
  'pipeline failed': { pipeline: 'failed', merge: 'ci_must_pass' },
  'ready to merge': { pipeline: 'success', mergeable: true },
  conflict: { conflict: true, merge: 'conflict' },
  'open threads': { threads: true, merge: 'discussions_not_resolved' },
}
const units: Record<string, number> = { min: 1, h: 60, d: 1440 }
const minutes = (text: string) => {
  const [n, unit] = text.split(' ')
  return units[unit] ? Number(n) * units[unit] : (Date.now() - Date.parse(`${text} ${new Date().getFullYear()} 10:00`)) / 60_000
}
const names = ['Robin (you)', 'x', 'Ewa Bakker', 'Victor Duarte Lima', 'Ray Ruiz', 'Rik Prins', 'update-bot']
const person = (name: string) => (name === 'Robin (you)' ? people.robin : { id: 10 + names.indexOf(name), name, username: name.toLowerCase().replaceAll(' ', '.') })
const projects: Record<string, { id: number; path: string }> = { api: { id: 6000, path: 'parcels/api' }, monitoring: { id: 6001, path: 'parcels/monitoring' }, web: { id: 6002, path: 'parcels/web' } }

for (const [name, width, height, theme, count] of [['1000', 1000, 880, 'Black', 20], ['1440', 1440, 900, 'Black', 20], ['light', 1000, 880, 'Light', 20], ['lavender', 1000, 880, 'Lavender', 20], ['narrow', 700, 880, 'Black', 20], ['sixty', 1000, 880, 'Black', 60], ['one', 1000, 880, 'Black', 1]] as const) {
  test(name, async () => {
    test.skip(!out, 'Only for the pictures')
    const list = JSON.parse(readFileSync(process.env.OVERVIEW_LIST!, 'utf8')) as any[]
    const many = Array.from({ length: count }, (_, i) => ({ ...list[i % list.length], copy: Math.floor(i / list.length) }))
    const fake = createFake(sample)
    fake.change((s) => {
      s.graphql = true
      s.others = many.map((x) => {
        const [project, iid] = x.ref.split('!')
        const order = Array.from({ length: x.high_risk }, (_, i) => `${i + 1}. **high** \`a${i}.ts\`: Check.`)
        return other(Number(iid) + x.copy * 1000, {
          title: x.title, project: projects[project], author: person(x.author), updated: new Date(Date.now() - minutes(x.updated) * 60_000 - 5_000).toISOString(),
          ...(x.group === 'review' && { reviewers: [{ user: people.robin, state: 'unreviewed' }] }),
          ...(order.length && { description: ['<!-- cairn:v2 head=aaaaaaa -->', '### Delivery: Read it.', ...order, '<!-- /cairn -->'].join('\n') }),
          ...statusFacts[x.status],
        })
      })
    })
    const folder = newFolder()
    const { page } = await start(folder, fake, { FONTCONFIG_FILE: process.env.OVERVIEW_FONTS!, CAIRN_WIDTH: String(width), CAIRN_HEIGHT: String(height) })
    await expect(page.locator('.mr-row').first()).toBeVisible()
    // What was read before, as cairn keeps it on this computer.
    const db = new DatabaseSync(join(folder, readdirSync(folder).find((f) => /\.(db|sqlite)$/.test(f))!))
    for (const x of list.filter((x) => x.viewed)) {
      const [project, iid] = x.ref.split('!')
      const key = `gitlab.com/${projects[project].path}!${iid}`
      const files = Array.from({ length: x.files }, (_, i) => ({ oldPath: `f${i}.ts`, newPath: `f${i}.ts`, kind: 'changed' }))
      const refs = { base: 'b', start: 'b', head: 'h' }
      db.prepare('INSERT OR REPLACE INTO content VALUES (?, ?, ?)').run(key, 'brief', JSON.stringify({ refs, files }))
      for (const f of files.slice(0, x.viewed)) db.prepare('INSERT OR REPLACE INTO viewed VALUES (?, ?, ?)').run(key, f.newPath, JSON.stringify(refs))
    }
    db.close()
    if (theme !== 'Black') {
      await page.locator('.band').getByRole('button', { name: 'Settings' }).click()
      await page.getByRole('region', { name: 'Theme', exact: true }).getByRole('button', { name: new RegExp(`^${theme}`) }).click()
      await page.locator('.band').getByRole('button', { name: 'Merge requests' }).click()
    }
    await page.locator('.status-bar').getByRole('button', { name: 'Refresh' }).click()
    await expect(page.locator('.mr-row').filter({ hasText: 'Continue, 2 files left' })).toHaveCount(1)
    await expect(page.getByText('Checking GitLab')).toBeHidden()
    await page.mouse.move(2, height - 60)
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
    await page.screenshot({ path: join(out, `${name}.png`) })
    if (name === 'sixty' || name === '1000') {
      await page.locator('main.start').evaluate((el) => el.scrollTo(0, 420))
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
      await page.screenshot({ path: join(out, `${name}-scrolled.png`) })
    }
  })
}

test('a status that arrives does not move a row under the pointer, and a filter opens the updates of bots', async () => {
  const fake = createFake(sample)
  const mine = (more: object) => other(31, { title: 'Show the courier', author: people.robin, updated: '2026-01-07T09:00:00Z', ...more })
  const bot = other(32, { title: 'chore(deps): Update the router', author: { id: 9, name: 'update-bot', username: 'update-bot' }, reviewers: [{ user: people.robin, state: 'unreviewed' }] })
  fake.change((s) => { s.graphql = true; s.others = [mine({}), bot] })
  const { page } = await start(newFolder(), fake)
  const region = (name: string) => page.getByRole('region', { name, exact: true })
  await expect(region('Waiting for others').locator('.mr-row')).toHaveCount(1)
  await region('Waiting for others').locator('.mr-row').hover()
  fake.change((s) => (s.others = [mine({ mergeable: true, pipeline: 'success' }), bot]))
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect(region('Waiting for others').locator('.mr-status').last()).toHaveText('Ready to merge')
  await page.mouse.move(2, 500)
  await expect(region('Ready to merge').locator('.mr-row')).toHaveCount(1)
  await expect(region('Updates from bots').locator('.mr-row')).toBeHidden()
  await page.getByRole('button', { name: /^Waiting for approval/ }).click()
  await expect(region('Updates from bots').locator('.mr-row')).toBeVisible()
  await page.getByRole('button', { name: /^Waiting for approval/ }).click()
  await expect(region('Updates from bots').locator('.mr-row')).toBeHidden()
})
