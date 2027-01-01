// Things that are in the code today and must not grow. scripts/ratchet.json holds how many each file has.
// More than that fails, and so does fewer: `node scripts/ratchet.mjs --lower` writes the lower number down, and never a higher one.
// Usage: node scripts/ratchet.mjs [--lower] [folder of a repository]
import { existsSync, globSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const args = process.argv.slice(2)
const lower = args.includes('--lower')
const root = args.find((arg) => !arg.startsWith('--')) ?? '.'
const store = join(root, 'scripts/ratchet.json')
const isTest = (path) => /\.test\.tsx?$/.test(path)

const rules = {
  useEffect: {
    files: 'src/renderer/**/*.{ts,tsx}',
    skip: isTest,
    find: /\buse(?:Layout|Insertion)?Effect\(/g,
    say: `Another effect. Most are not needed:
    a value that follows from props or state: work it out while drawing.
    something after a click or a key: do it in that handler.
    start again for another file or merge request: give the component a key.
    an action or a key of a screen: useOffer (src/renderer/actions.ts).
    a fact for the bars around the screen: useScreenFacts (src/renderer/facts.ts).
    a value that lives outside React: useSyncExternalStore, as in src/renderer/facts.ts.`,
  },
  any: {
    files: 'src/**/*.{ts,tsx}',
    skip: isTest,
    find: /(?::|\bas|<|\||,|=>|&)\s*any\b/g,
    say: `Another any. TypeScript checks nothing behind it.
    an answer of GitLab or a file: take unknown, and check each field you read, as readFeed does in src/shared/updates.ts.
    a value of cairn itself: name its type.`,
  },
  words: {
    files: 'src/**/*.{ts,tsx,css,html}',
    // The table itself, and what is only true for one service.
    skip: (path) => isTest(path) || path === 'src/shared/words.ts' || /^src\/main\/git(?:lab|hub)[^/]*\.ts$/.test(path),
    // A name as a type of TypeScript does not count: `import type { GitLab }`, `gitlab: GitLab,`, `Pick<GitLab, …>`.
    // The sign counts where a text starts with it or after a space, not in a key such as `parcels/api!12`.
    find: /(?<!\btype )\bGit(?:[Ll]ab|[Hh]ub)\b(?<!(?:: |<)\w+(?=[,)>[])|\{ \w+(?= \}))|\b(?:[Mm]erge|[Pp]ull)\s+[Rr]equests?\b|(?<=[\s'"`>(])[!#]\$?\{[\w.]*\biid\}/g,
    say: `Another text with a word of one service. The words are in src/shared/words.ts, so that a screen of another service says its own.
    in a screen: const service = useWords() (src/renderer/account.ts), then {service.name}, {service.thing} or {service.sign}.
    in a message of main: gitlab.words, from the parts of the account.
    in a rule in src/shared: take a last parameter of the type Words.
    at the start of a sentence: capital(service.thing).`,
  },
  sign: {
    // Not main: it makes keys such as `12!34` in the same form, and shows none of them.
    files: 'src/{renderer,shared}/**/*.{ts,tsx}',
    // The owner of the key of a merge request.
    skip: (path) => isTest(path) || path === 'src/shared/link.ts',
    find: /\}[!#]\$?\{[\w.]*\biid\}/g,
    say: `Another sign between a project and a number. Another service has another sign.
    for a person: take it from the words of the service, as in {project}{service.sign}{iid}, or use shortRef (src/shared/overview.ts).
    for a key: keyOf (src/shared/link.ts).`,
  },
  head: {
    files: 'src/**/*.{ts,tsx}',
    // The owner of "the same version".
    skip: (path) => isTest(path) || path === 'src/shared/refs.ts',
    // `a.head === b.head` counts once.
    find: /(?<![\w$])head(?:_sha)?!?\s*[!=]==?(?:\s*[\w$.?!\[\]]*\.head(?:_sha)?\b)?|[!=]==?\s*(?:[\w$\[\]]+[?!]*\.)*head(?:_sha)?\b/g,
    say: `Another comparison of a head commit. After another target branch the head is the same, and the changes are others.
    the same version of a merge request: sameRefs(a, b) from src/shared/refs.ts.
    one text for a version, for a key: nameOf(refs) from the same file.
    only the commit matters, such as for a merge or the text of a file: raise the number.`,
  },
  wait: {
    files: 'tests/**/*.spec.ts',
    // Measuring time is what the speed tests do.
    skip: (path) => path.endsWith('speed.spec.ts'),
    find: /\bwaitForTimeout\(|\bnew Promise(?:<[^>]*>)?\(\(\w+\) => setTimeout\(/g,
    say: `Another fixed wait in a test. It is too short on a slow computer, and wasted time on a fast one.
    something appears or changes: await expect(locator).toBeVisible(), or expect.poll for a value.
    something must not happen: first wait for something that comes after it, then check that it did not happen.`,
  },
}

// Comments become spaces, so a word in a comment does not count and a line number stays right.
const code = (path) => readFileSync(path, 'utf8').replace(/\/\*[\s\S]*?\*\/|(?<=^|\s)\/\/.*$/gm, (part) => part.replace(/[^\n]/g, ' '))
const known = existsSync(store) ? JSON.parse(readFileSync(store, 'utf8')) : {}
const next = {}
const fail = (message) => { console.error(message); process.exitCode = 1 }

for (const [name, { files, skip, find, say }] of Object.entries(rules)) {
  const allowed = known[name] ?? {}
  next[name] = {}
  const paths = globSync(files, { cwd: root }).map((path) => path.replaceAll('\\', '/')).filter((path) => !skip(path)).sort()
  for (const path of new Set([...paths, ...Object.keys(allowed)])) {
    const text = paths.includes(path) ? code(join(root, path)) : ''
    const lines = [...text.matchAll(find)].map((match) => text.slice(0, match.index).split('\n').length)
    const most = allowed[path] ?? 0
    if (Math.min(lines.length, most)) next[name][path] = Math.min(lines.length, most)
    if (lines.length > most) {
      fail(`${path}: ${lines.length} times ${name}, and ${most} is the most (lines ${lines.join(', ')}).\n  ${say}\n  Really needed? Raise the number in scripts/ratchet.json by hand, and say why in the pull request.`)
    } else if (lines.length < most && !lower) {
      fail(`${path}: ${lines.length} times ${name}, down from ${most}. Good. Keep it that way with: node scripts/ratchet.mjs --lower`)
    }
  }
}
if (lower) writeFileSync(store, JSON.stringify(next, null, 2) + '\n')
