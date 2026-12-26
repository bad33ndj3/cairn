import { execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:https'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { expect, type Page } from '@playwright/test'
import { newFolder, openFile, picture, start, test } from './app'
import { createFake, link, type Files } from './fake-gitlab'

const label = (page: Page, words: string) => page.locator('.sheet-head').getByText(words, { exact: true })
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
