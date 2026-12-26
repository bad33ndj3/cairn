import { existsSync, mkdtempSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { testKeychain } from '../../tests/keychain'
import { openKeychain, sealedVaults, type KeyStore } from './keychain'
import type { Vault } from './oauth'

const folder = () => mkdtempSync(join(tmpdir(), 'cairn-vault-'))
const login = JSON.stringify({ server: 'https://gitlab.com', tokens: { access: 'SECRET-access-invented' } })

/** The login of one folder, in a process of its own. */
const sealedVault = (at: string, keys: KeyStore, old: Vault) => sealedVaults(keys)(at, old)

/** A key store in memory. `broken` is a keychain that cannot store. */
function memoryKeys(broken = false) {
  const keys = { value: undefined as string | undefined, writes: 0 }
  const store: KeyStore = {
    read: async () => keys.value,
    write: async (key) => {
      if (broken) throw new Error('no keychain')
      keys.writes++
      keys.value = key
    },
  }
  return { keys, store }
}
/** The login that safeStorage stored before. `readable: false` is a login that macOS did not let this build read. */
function oldVault(text: string | undefined, readable = true) {
  const old = { text, cleared: 0 }
  const vault: Vault = {
    load: async () => {
      if (!readable && old.text) throw new Error('refused')
      return old.text
    },
    save: async () => false,
    clear: async () => void ((old.text = undefined), old.cleared++),
  }
  return { old, vault }
}

describe('Keychain through security: the login file', () => {
  test('is encrypted with one key, mode 600, and reads back in a new process', async () => {
    const at = folder()
    const { keys, store } = memoryKeys()
    expect(await sealedVault(at, store, oldVault(undefined).vault).save(login)).toBe(true)
    const file = join(at, 'login-sealed')
    expect(statSync(file).mode & 0o777).toBe(0o600)
    expect(readFileSync(file).includes('SECRET')).toBe(false)
    expect(await sealedVault(at, store, oldVault(undefined).vault).load()).toBe(login)
    // The key is written once, not on every save.
    await sealedVault(at, store, oldVault(undefined).vault).save(login + ' ')
    expect(keys.writes).toBe(1)
  })

  test('without its key, or with another key, there is no login', async () => {
    const at = folder()
    await sealedVault(at, memoryKeys().store, oldVault(undefined).vault).save(login)
    await expect(sealedVault(at, memoryKeys().store, oldVault(undefined).vault).load()).rejects.toThrow('The key of the login is not in the keychain')
    const other = memoryKeys()
    other.keys.value = Buffer.alloc(32, 7).toString('base64')
    await expect(sealedVault(at, other.store, oldVault(undefined).vault).load()).rejects.toThrow()
  })

  test('Two logins that start without a key make one key, and both can be read after a restart', async () => {
    const { keys, store } = memoryKeys()
    const [one, two] = [folder(), folder()]
    // The keychain takes a moment, so both ask before there is a key.
    const slow: KeyStore = {
      async read() {
        const now = store.read()
        await new Promise((done) => setTimeout(done, 10))
        return now
      },
      write: store.write,
    }
    const open = sealedVaults(slow)
    expect(await Promise.all([one, two].map((at) => open(at, oldVault(undefined).vault).save(`${login} ${at}`)))).toEqual([true, true])
    expect(keys.writes).toBe(1)
    const again = sealedVaults(slow)
    expect(await Promise.all([one, two].map((at) => again(at, oldVault(undefined).vault).load()))).toEqual([`${login} ${one}`, `${login} ${two}`])
    // Signing out of one leaves the key and the other login.
    await again(one, oldVault(undefined).vault).clear()
    expect(await sealedVaults(slow)(two, oldVault(undefined).vault).load()).toBe(`${login} ${two}`)
  })

  test('a keychain that does not answer once: no second key takes the place of the one that is there', async () => {
    const { keys, store } = memoryKeys()
    const at = folder()
    await sealedVault(at, store, oldVault(undefined).vault).save(login)
    let locked = true
    const open = sealedVaults({ ...store, read: async () => (locked ? Promise.reject(new Error('locked')) : store.read()) })
    expect(await open(folder(), oldVault(undefined).vault).save(login)).toBe(false)
    locked = false
    expect(await open(at, oldVault(undefined).vault).load()).toBe(login)
    expect(keys.writes).toBe(1)
  })

  test('Keychain not available: nothing is stored, and the caller hears it', async () => {
    const at = folder()
    expect(await sealedVault(at, memoryKeys(true).store, oldVault(undefined).vault).save(login)).toBe(false)
    expect(existsSync(join(at, 'login-sealed'))).toBe(false)
  })

  test('signing out removes the file and the old one', async () => {
    const at = folder()
    const { old, vault } = oldVault('old')
    const sealed = sealedVault(at, memoryKeys().store, vault)
    await sealed.save(login)
    await sealed.clear()
    expect(existsSync(join(at, 'login-sealed'))).toBe(false)
    expect(old.text).toBeUndefined()
  })
})

describe('Migration from safeStorage', () => {
  test('the old login moves once, and the old file goes', async () => {
    const at = folder()
    const { keys, store } = memoryKeys()
    const { old, vault } = oldVault(login)
    expect(await sealedVault(at, store, vault).load()).toBe(login)
    expect(old.text).toBeUndefined()
    expect(existsSync(join(at, 'login-sealed'))).toBe(true)
    expect(keys.writes).toBe(1)
    // The next start reads the new file.
    expect(await sealedVault(at, store, oldVault(undefined).vault).load()).toBe(login)
  })

  test('Old login cannot be read: it goes, and the user signs in again', async () => {
    const at = folder()
    const { old, vault } = oldVault(login, false)
    expect(await sealedVault(at, memoryKeys().store, vault).load()).toBeUndefined()
    expect(old.text).toBeUndefined()
    expect(existsSync(join(at, 'login-sealed'))).toBe(false)
  })

  test('with no keychain, the old login stays for the next start', async () => {
    const at = folder()
    const { old, vault } = oldVault(login)
    expect(await sealedVault(at, memoryKeys(true).store, vault).load()).toBe(login)
    expect(old.text).toBe(login)
  })
})

// The real tool, on a keychain that this test makes. Never the login keychain.
describe.skipIf(process.platform !== 'darwin')('/usr/bin/security on a temporary keychain', () => {
  const keychain = () => testKeychain(join(folder(), 'test.keychain-db'))!

  test('writes on stdin, reads back, updates, and knows a missing item', async () => {
    const keys = openKeychain(keychain())
    expect(await keys.read()).toBeUndefined()
    const first = Buffer.alloc(32, 1).toString('base64')
    await keys.write(first)
    expect(await keys.read()).toBe(first)
    const second = Buffer.alloc(32, 2).toString('base64')
    await keys.write(second)
    expect(await keys.read()).toBe(second)
  })

  // Never a keychain that does not exist: macOS answers that with a dialog to reset the keychains. The fake above covers it.
  test('a vault on it reads its login back', async () => {
    const at = folder()
    const path = keychain()
    expect(await sealedVault(at, openKeychain(path), oldVault(undefined).vault).save(login)).toBe(true)
    expect(await sealedVault(at, openKeychain(path), oldVault(undefined).vault).load()).toBe(login)
  })

  test('refuses what cannot go safely on the command line', async () => {
    const keys = openKeychain(keychain())
    await expect(keys.write('a b\nfind-generic-password')).rejects.toThrow()
    expect(() => openKeychain('/tmp/a"b.keychain-db')).toThrow()
  })
})
