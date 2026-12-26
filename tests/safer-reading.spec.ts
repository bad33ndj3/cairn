import { execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:https'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { expect, type Page } from '@playwright/test'
import { newFolder, openFile, picture, start, test } from './app'
import { createFake, discussion, link, people, type Files } from './fake-gitlab'

const label = (page: Page, words: string) => page.locator('.sheet-head').getByText(words, { exact: true })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const added = (text: string, mode: string) => ({ new: text, modes: ['0', mode] as [string, string] })

test('New link, New program, Changed mode: a label above code and Markdown says it', async () => {
  const files: Files = {
    'docs/latest': added('../../shared/notes.txt', '120000'),
    'docs/guide.md': added('guides/first.md', '120000'),
    'scripts/send.sh': added('echo parcel\n', '100755'),
    'scripts/check.sh': { old: 'echo one\necho two\n', new: 'echo one\necho three\n', modes: ['100644', '100755'] },
    'src/plain.ts': { new: 'const a = 1\n' },
  }
  const { page } = await start(newFolder(), createFake(files))
  await page.getByLabel('Link to a merge request').fill(link)
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  for (const [name, words, shot] of [
    ['latest', 'A link to another place', 'safer-link'],
    ['guide.md', 'A link to another place', 'safer-link-markdown'],
    ['send.sh', 'A program', 'safer-program'],
    ['check.sh', 'Now a program, mode 100644 to 100755', 'safer-mode'],
  ]) {
    await openFile(page, name)
    await expect(label(page, words)).toBeVisible()
    await picture(page, shot)
  }
  await openFile(page, 'plain.ts')
  await expect(label(page, 'New')).toBeVisible()
  await expect(page.locator('.sheet-head .label')).toHaveCount(1)
})

test('Certificates: a variable of the terminal does not turn off the check', async () => {
  const folder = newFolder()
  // A certificate that nobody signed, for a server of this test.
  const [key, cert] = [join(folder, 'test-key.pem'), join(folder, 'test-cert.pem')]
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '1', '-subj', '/CN=127.0.0.1'], { stdio: 'ignore' })
  let asked = 0
  const server = createServer({ key: readFileSync(key), cert: readFileSync(cert) }, (_, answer) => (asked++, answer.end('read'))).listen(0, '127.0.0.1')
  try {
    await once(server, 'listening')
    const { app } = await start(folder, createFake({ 'a.ts': { new: 'a\n' } }), { NODE_TLS_REJECT_UNAUTHORIZED: '0' })
    const answer = await app.evaluate((_, port) => new Promise((done) => {
      const { get } = process.getBuiltinModule('node:https')
      get({ host: '127.0.0.1', port }, (r) => done(r.statusCode)).on('error', (error: NodeJS.ErrnoException) => done(error.code))
    }), (server.address() as AddressInfo).port)
    expect(answer).toBe('DEPTH_ZERO_SELF_SIGNED_CERT')
    expect(asked).toBe(0)
    expect(await app.evaluate(() => 'NODE_TLS_REJECT_UNAUTHORIZED' in process.env)).toBe(false)
  } finally {
    server.close()
  }
})

/** A file of about this many MB, with one other line. */
const rows = (mb: number, change = '') => Array.from({ length: mb * 10_000 }, (_, i) => (i === 40 && change ? change : `"parcel ${String(i).padStart(7, '0')}": "${'a'.repeat(80)}",`)).join('\n') + '\n'
const large = (mb: number): Files => ({
  'data/parcels.json': { old: rows(mb), new: rows(mb, '"changed": true,') },
  'docs/large.md': { old: rows(2.1), new: rows(2.1, 'CHANGED words.') },
  'src/a.ts': { old: 'a(1)\n', new: 'a(2)\n' },
})
async function openReview(page: Page) {
  await page.getByLabel('Link to a merge request').fill(link)
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  await expect(page.locator('.files-tab')).toBeVisible()
}

test('Changed text of 3 MB, and above the limit after a push: the change, the comments and the own text are there', async () => {
  const fake = createFake(large(3))
  fake.change((s) => s.discussions.push(discussion(people.sam, 'Why is this here?', fake.position('data/parcels.json', { new_line: 41 }))))
  const { page } = await start(newFolder(), fake)
  await openReview(page)
  await openFile(page, 'parcels.json')
  await page.getByText('"changed": true').first().click()
  await page.keyboard.press('c')
  await page.getByRole('textbox', { name: 'Comment on line 41' }).fill('MY UNSENT WORDS')
  await button(page, 'Merge requests').click()

  fake.push('second', large(11))
  await openReview(page)
  await button(page, 'Show the newer version').click()
  await openFile(page, 'parcels.json')
  const alert = page.getByRole('main').getByRole('alert')
  await expect(alert).toHaveText('This file is larger than cairn reads. Open it in GitLab to see all of it. Your text that is not sent is kept. It is below.')
  await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0)
  await expect(page.locator('.sheet-head').getByRole('button', { name: 'Open in GitLab' })).toBeVisible()
  await expect(page.locator('.edit-line.added')).toContainText('"changed": true,')
  const comments = page.getByRole('region', { name: 'Comments on this file' })
  await expect(comments).toContainText('Why is this here?')
  await expect(comments.getByRole('textbox', { name: 'Comment on line 41' })).toHaveValue('MY UNSENT WORDS')
  await picture(page, 'safer-too-large')
  await comments.getByRole('button', { name: 'Send now' }).click()
  await expect(comments.getByRole('textbox', { name: 'Comment on line 41' })).toHaveCount(0)
  await expect(comments).toContainText('MY UNSENT WORDS')

  // Markdown has a lower limit.
  await openFile(page, 'large.md')
  await expect(alert).toHaveText('This file is larger than cairn reads. Open it in GitLab to see all of it.')
  await expect(page.locator('.edit-line.added')).toContainText('CHANGED words.')
})

test('Hidden characters above the limit, in code and Markdown: the card names the line and goes to it', async () => {
  const words = 'if (isPaid\u200b) send("\u2067one\u2069")'
  const { page } = await start(newFolder(), createFake({
    'data/parcels.json': { old: rows(11), new: rows(11, words) },
    'docs/large.md': { old: rows(2.1), new: rows(2.1, words) },
    'data/plain.json': { old: rows(11), new: rows(11, '"changed": true,') },
  }))
  await openReview(page)
  const card = page.getByRole('status', { name: 'Hidden characters' })
  for (const name of ['parcels.json', 'large.md']) {
    await openFile(page, name)
    await expect(page.getByRole('main').getByRole('alert')).toContainText('This file is larger than cairn reads.')
    await expect(card).toContainText('Changed lines have characters that you cannot see')
    await card.getByRole('button', { name: 'line 41' }).click()
    await expect(page.locator('.edit-line.added')).toBeFocused()
    await picture(page, `safer-hidden-${name.split('.')[1]}`)
  }
  await openFile(page, 'plain.json')
  await expect(page.locator('.edit-line.added')).toBeVisible()
  await expect(card).toHaveCount(0)
})
