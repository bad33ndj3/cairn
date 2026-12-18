import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const paths = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8' })
for (const path of paths.split('\0')) {
  if (!/^(?:(?:src|scripts|tests)\/.*\.(?:[cm]?js|tsx?|css|html)|check|setup|AGENTS.md|CLAUDE.md|\.github\/.*ya?ml|\.agents\/skills\/verify-cairn\/.*\.md)$/.test(path) || path.endsWith('/tokens.css')) continue
  const lines = readFileSync(path, 'utf8').split('\n')
  for (const [i, line] of lines.entries()) {
    if (/\s$|^\t/.test(line) || (i === lines.length - 1 && line)) {
      console.error(`${path}:${i + 1}: remove trailing whitespace or leading tabs and end with a newline`)
      process.exitCode = 1
    }
  }
}
