/** Invented merge requests to measure with: a small one, and the heaviest that cairn must stay quick with. */
import { createFake, discussion, other, people, sha, type Fake, type Files } from './fake-gitlab'
import { description, sample } from './sample'

/** GitLab needs this long for every request, in milliseconds. */
export const wait = 100
/** What GitLab.com allows on Premium: https://docs.gitlab.com/user/gitlab_com/rate_limits/ */
const rate = { limit: 1250, seconds: 60 }

const step = (file: number, line: number) => `  step(${file * 1000 + line}, 'parcel') // on its way`
const code = (file: number, changed = false, lines = 60) =>
  `import { step } from './step'\n\nexport function run${file}(parcel: string) {\n${Array.from({ length: lines }, (_, i) => (changed && (i % 20 === 5 || i % 20 === 6) ? `  retry(${i}, parcel)` : step(file, i))).join('\n')}\n}\n`

/** 1,000 changed parts of 50 rows: 6 unchanged, 22 removed and 22 added. So the diff has 50,000 rows. */
function large() {
  const part = (n: number, sign: string) => [
    ...Array.from({ length: 6 }, (_, i) => `const same_${n}_${i} = { shelf: ${n}, name: 'parcel ${i}' }`),
    ...Array.from({ length: 22 }, (_, i) => `export const ${sign}_${n}_${i} = (count: number) => count * ${i} + ${n} // ${sign} number ${i}`),
  ]
  const text = (sign: string) => Array.from({ length: 1000 }, (_, n) => part(n, sign).join('\n')).join('\n') + '\n'
  return { old: text('before'), new: text('after') }
}

/** 1,200 blocks of every kind. */
const guide = (changed = false) => `# Guide\n\n${Array.from({ length: 200 }, (_, i) => `## Shelf ${i + 1}\n\nParcel ${i + 1} waits on this shelf${changed && i % 10 === 3 ? ' for the *second* courier' : ''}. It goes on when the courier has room, and **a person** looks after it. See \`src/part-${i % 7}/run-${i % 40}.ts\` for the code.\n\n- one parcel\n- two parcels\n\n\`\`\`ts\nsend(${i}, 'parcel')\n\`\`\`\n`).join('\n')}`

export const heavyFiles = (): Files => ({
  'docs/guide.md': { old: guide(), new: guide(true) },
  'src/busy.ts': { old: code(900, false, 400), new: code(900, true, 400) },
  'src/huge.ts': large(),
  ...Object.fromEntries(Array.from({ length: 297 }, (_, i) => [`src/part-${String(i % 12).padStart(2, '0')}/run-${String(i).padStart(3, '0')}.ts`, { old: code(i), new: code(i, true) }])),
})

const words = (i: number) => `Question ${i}: why does parcel ${i} wait here? The \`retry\` below also waits, and **both** can run at the same time. I would expect one of them to stop first.`
const answers = (i: number) => [`It waits for the courier, see shelf ${i % 40}.`, `Clear. Then please say so in the code, and keep number ${i}.`]

/** A thread of three comments. Every fourth is resolved, every third is on more lines, every fifth is of the user. */
function thread(fake: Fake, i: number, path: string, line: number, head: string) {
  const resolved = i % 4 === 3 ? { resolved: true, resolved_by: people.sam } : {}
  const range = i % 3 === 0 && line > 2 ? { line_range: { start: { new_line: line - 1, old_line: line - 1 }, end: { new_line: line, old_line: line } } } : {}
  const d = discussion(i % 5 === 0 ? people.robin : people.sam, words(i), path ? fake.position(path, { new_line: line, old_line: line, ...range }, head) : undefined, resolved)
  for (const body of answers(i)) d.notes.push({ ...discussion(people.sam, body).notes[0], resolvable: !!path, ...resolved } as (typeof d.notes)[number])
  return d
}

const reviewer = (state: string) => [{ user: people.robin, state }]
/** 50 to review and 20 of the user. With `!12`, that is all of them. */
function overview(fake: Fake) {
  fake.change((s) => {
    s.graphql = true
    s.reviewers = reviewer('unreviewed')
    // It can be merged and changed longest ago, so it is the first row.
    s.mr.created_at = '2026-01-01T10:00:00Z'
    s.others = [
      ...Array.from({ length: 49 }, (_, i) => other(100 + i, { title: `Move shelf ${i} to the new room`, reviewers: reviewer('unreviewed'), pipeline: i % 5 ? 'success' : 'running', description: 'Why we do this. '.repeat(40) })),
      ...Array.from({ length: 20 }, (_, i) => other(200 + i, { title: `Count parcels on floor ${i}`, author: people.robin, mergeable: i % 3 === 1, pipeline: i % 4 ? 'success' : 'failed', ...(i === 3 && { merge: 'unchecked' }), description: 'Why we do this. '.repeat(40) })),
    ]
  })
}

export function heavy(): Fake {
  const files = heavyFiles()
  const paths = Object.keys(files).filter((p) => p.includes('/part-'))
  const before = { ...files, [paths[0]]: { ...files[paths[0]], new: files[paths[0]].new!.replace('retry(5', 'again(5') } }
  const fake = createFake(before, description)
  fake.push('second', files, { title: 'Try again' })
  overview(fake)
  fake.change((s) => {
    s.discussions = [
      ...Array.from({ length: 100 }, (_, i) => thread(fake, i, 'src/busy.ts', 5 + i * 4, i % 2 ? sha('head') : sha('second'))),
      ...Array.from({ length: 380 }, (_, i) => thread(fake, 100 + i, paths[i % 190], 10 + (i % 40), i % 2 ? sha('head') : sha('second'))),
      ...Array.from({ length: 20 }, (_, i) => thread(fake, 480 + i, '', 0, '')),
    ]
    s.wait = wait
    s.rate = rate
  })
  return fake
}

export function small(): Fake {
  const fake = createFake({ ...sample, 'src/a.ts': { old: code(1), new: code(1, true) }, 'src/b.ts': { old: code(2), new: code(2, true) } }, description)
  fake.change((s) => {
    s.graphql = true
    s.reviewers = reviewer('unreviewed')
    s.discussions = Array.from({ length: 6 }, (_, i) => thread(fake, i, i < 4 ? 'src/a.ts' : '', 10 + i, sha('head')))
    s.wait = wait
    s.rate = rate
  })
  return fake
}

/**
 * The user comes back: 12 comments, each in a file of its own, and after them 10 commits. The first of those changed all the lines.
 * The first 6 files have no comment.
 */
export function afterTenCommits(): Fake {
  const names = Array.from({ length: 18 }, (_, i) => `src/part-${String(i).padStart(2, '0')}.ts`)
  // Each file has an edit of its own, otherwise cairn shows them as one.
  const code = (n: number, name = '') => Array.from({ length: 60 }, (_, i) => `step(${i + 1})${i === 29 && n ? ` // ${n} ${name}` : ''}\n`).join('')
  const files = (n: number) => Object.fromEntries(names.map((name) => [name, { old: code(0), new: code(n, name) }]))
  const fake = createFake(files(1))
  fake.change((s) => s.discussions.push(...names.slice(6).map((name) => discussion(people.robin, `Why in ${name}?`, fake.position(name, { new_line: 30 })))))
  for (let i = 1; i <= 10; i++) fake.push(`commit-${i}`, files(2), { title: `Commit ${i}` })
  fake.change((s) => void (s.graphql = true))
  return fake
}
