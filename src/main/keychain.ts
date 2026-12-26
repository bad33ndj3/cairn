import { spawn } from 'node:child_process'
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Vault } from './oauth'

/**
 * One key in the keychain of macOS. `/usr/bin/security` creates and reads it, so the keychain trusts that tool and not this build.
 * Then a new ad hoc build reads the key without a question. Any process of the same user can read it too: see design.md, decision 5.
 */
export type KeyStore = { read(): Promise<string | undefined>; write(key: string): Promise<void> }

const account = 'login'
/** The exit code of `security` when the item is not there. */
const notFound = 44

function security(args: string[], input = ''): Promise<{ code: number | null; out: string }> {
  return new Promise((done, fail) => {
    // Its errors go nowhere: they can name the item, and a log is no place for that.
    const child = spawn('/usr/bin/security', args, { stdio: ['pipe', 'pipe', 'ignore'], timeout: 60_000 })
    let out = ''
    child.stdout.setEncoding('utf8').on('data', (part) => (out += part))
    child.on('error', fail)
    child.on('close', (code) => done({ code, out }))
    child.stdin.end(input)
  })
}

/** Without a path: the login keychain. Tests give a temporary keychain. */
export function openKeychain(keychain?: string): KeyStore {
  if (keychain && /["\\\n]/.test(keychain)) throw new Error('The keychain path cannot be written on the command line of security')
  const where = keychain ? [keychain] : []
  // A test keychain gets its own name too, so a test can never match the item of a real login.
  const service = keychain ? 'cairn-test' : 'cairn'
  const read = async () => {
    const { code, out } = await security(['find-generic-password', '-s', service, '-a', account, '-w', ...where])
    if (code === notFound) return
    if (code !== 0) throw new Error(`security could not read the key (${code})`)
    return out.trimEnd()
  }
  return {
    read,
    async write(key) {
      if (!/^[A-Za-z0-9+/=]+$/.test(key)) throw new Error('Only a base64 key can go to security')
      // On standard input, so the key is never in the list of processes.
      const command = `add-generic-password -U -s ${service} -a ${account} -w ${key}${keychain ? ` "${keychain}"` : ''}\n`
      const { code } = await security(['-i'], command)
      // In this mode a failed add can still end with 0. Only a key that the keychain gives back counts.
      if (code !== 0 || (await read()) !== key) throw new Error(`security could not store the key (${code})`)
    },
  }
}

/** iv (12 bytes), tag (16 bytes), then the text, with AES-256-GCM. */
function seal(text: string, key: Buffer) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const body = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), body])
}
function unseal(bytes: Buffer, key: Buffer) {
  const decipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12))
  decipher.setAuthTag(bytes.subarray(12, 28))
  return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString('utf8')
}

/** The one key of all logins. Two that need a key at the same time get the same one, or the first login could not be read after a restart. */
function keeper(keys: KeyStore) {
  let known: Buffer | undefined
  let last: Promise<unknown> = Promise.resolve()
  const key = async (create: boolean) => {
    if (known) return known
    const stored = await keys.read()
    if (stored) return (known = Buffer.from(stored, 'base64'))
    if (!create) return
    const made = randomBytes(32).toString('base64')
    await keys.write(made)
    return (known = Buffer.from(made, 'base64'))
  }
  return (create: boolean) => {
    const next = last.then(() => key(create))
    last = next.catch(() => {})
    return next
  }
}

/**
 * Each folder has a login, encrypted in one file with the key from the keychain. A login that `old` stored moves here once, and `old` forgets it.
 * When the old login cannot be read, it goes too: the user signs in again.
 */
export function sealedVaults(keys: KeyStore) {
  const key = keeper(keys)
  return (folder: string, old: Vault) => sealedVault(folder, key, old)
}
function sealedVault(folder: string, key: ReturnType<typeof keeper>, old: Vault): Vault {
  const file = join(folder, 'login-sealed')
  const save = async (text: string) => {
    const sealed = await key(true).then((k) => seal(text, k!), () => undefined)
    if (!sealed) return false
    await writeFile(`${file}.new`, sealed, { mode: 0o600, flush: true })
    await rename(`${file}.new`, file)
    return true
  }
  return {
    save,
    async load() {
      const bytes = await readFile(file).catch(() => undefined)
      if (bytes) {
        const k = await key(false)
        if (!k) throw new Error('The key of the login is not in the keychain')
        return unseal(bytes, k)
      }
      const text = await old.load().catch(() => undefined)
      if (text === undefined || (await save(text))) await old.clear()
      return text
    },
    clear: async () => {
      await rm(file, { force: true })
      await rm(`${file}.new`, { force: true })
      await old.clear()
    },
  }
}
