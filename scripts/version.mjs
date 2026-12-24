import { execFileSync } from 'node:child_process'

/**
 * What a build is made of: `{ version }` for exactly the tag of that version. Every other build also has its commit,
 * and whether files of git were changed after it. Without git, such as in a downloaded zip, the commit is empty.
 */
export function buildOf(version, folder = '.') {
  const git = (...args) => execFileSync('git', ['-C', folder, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  try {
    const commit = git('rev-parse', '--short=8', 'HEAD')
    const changed = git('status', '--porcelain', '--untracked-files=no') !== ''
    if (!changed && git('tag', '--points-at', 'HEAD').split('\n').includes(`v${version}`)) return { version }
    return { version, commit, changed }
  } catch {
    return { version, commit: '', changed: false }
  }
}
