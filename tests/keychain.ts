import { execFileSync } from 'node:child_process'
import { existsSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname } from 'node:path'

/** Invented. It only opens keychains that a test made in its temporary folder. */
const password = 'invented-test-keychain'

/**
 * A keychain for one test, in the temporary folder of the run. It is never in the search list of the user, so only a command that names
 * its path can see it. The run's teardown deletes the file. Tests never use the login keychain.
 */
export function testKeychain(path: string) {
  if (process.platform !== 'darwin') return
  if (!path.endsWith('.keychain-db') || !realpathSync(dirname(path)).startsWith(realpathSync(tmpdir()))) throw new Error(`Not a temporary keychain: ${path}`)
  const security = (...args: string[]) => execFileSync('/usr/bin/security', args, { stdio: 'ignore', timeout: 15_000 })
  if (!existsSync(path)) {
    security('create-keychain', '-p', password, path)
    // No lock after a while or on sleep, so it never asks for its password.
    security('set-keychain-settings', path)
  }
  security('unlock-keychain', '-p', password, path)
  return path
}
