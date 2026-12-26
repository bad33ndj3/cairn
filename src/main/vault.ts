import { safeStorage } from 'electron'
import { readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { openKeychain, sealedVaults } from './keychain'
import type { Vault } from './oauth'

/**
 * On macOS the key is in the keychain through `security`, so an update keeps the login without a question (see keychain.ts).
 * Elsewhere `safeStorage` keeps it. `keychain` is a temporary keychain of a test. Every folder has its own login, and all of them share the key.
 */
export function openVaults(keychain?: string): (folder: string) => Vault {
  if (process.platform !== 'darwin') return safeVault
  const sealed = sealedVaults(openKeychain(keychain))
  return (folder) => sealed(folder, safeVault(folder))
}

/** One small file. The key to read it is in the keychain of the system, tied to this build on macOS. */
function safeVault(folder: string): Vault {
  const file = join(folder, 'login')
  // With basic_text, Linux has no safe place for the key.
  const safe = async () => (await safeStorage.isAsyncEncryptionAvailable()) && !(process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text')
  const save = async (text: string) => {
    if (!(await safe())) return false
    await writeFile(`${file}.new`, await safeStorage.encryptStringAsync(text), { mode: 0o600, flush: true })
    await rename(`${file}.new`, file)
    return true
  }
  return {
    save,
    async load() {
      const bytes = await readFile(file).catch(() => undefined)
      if (!bytes) return
      const { result, shouldReEncrypt } = await safeStorage.decryptStringAsync(bytes)
      if (shouldReEncrypt) await save(result)
      return result
    },
    clear: async () => {
      await rm(file, { force: true })
      await rm(`${file}.new`, { force: true })
    },
  }
}
