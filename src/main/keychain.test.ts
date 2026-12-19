import { existsSync, mkdtempSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { testKeychain } from '../../tests/keychain'
import { openKeychain, sealedVault, type KeyStore } from './keychain'
import type { Vault } from './oauth'

const folder = () => mkdtempSync(join(tmpdir(), 'cairn-vault-'))
const login = JSON.stringify({ server: 'https://gitlab.com', tokens: { access: 'SECRET-access-invented' } })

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
    expect(await sealedVault(at, memoryKeys().store, oldVault(undefined).vault).load()).toBeUndefined()
    const other = memoryKeys()
    other.keys.value = Buffer.alloc(32, 7).toString('base64')
    await expect(sealedVault(at, other.store, oldVault(undefined).vault).load()).rejects.toThrow()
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
