import { describe, expect, test } from 'vitest'
import { fileGroups } from './file-groups'
import { toFile } from './files'
import { pathOf } from './order'
import { readingOrder } from './reading-order'
import { differences, editKey, filesIn, listRows, mostOdd, sameEdits } from './same-edit'

const edit = '@@ -1,3 +1,3 @@\n-import send\n+import offer\n \n@@ -9,2 +9,2 @@ function\n   check()\n-  return send(parcel)\n+  return offer(parcel, parcel.attempts + 1)\n'
const file = (path: string, diff = edit, more = {}) => toFile({ old_path: path, new_path: path, diff, ...more })
const moved = (path: string, more = {}) => toFile({ old_path: `old/${path}`, new_path: path, diff: '', renamed_file: true, ...more })
const names = (n: number, start = 1) => Array.from({ length: n }, (_, i) => `src/handler-${String(start + i).padStart(3, '0')}.ts`)
type Files = ReturnType<typeof file>[]
const step = (files: Files, line = (path: string) => `1. **low** \`${path}\``) => `<!-- cairn:v2 -->\n### Handlers: The same rename.\n${files.map((f) => line(pathOf(f))).join('\n')}\n<!-- /cairn -->`
const find = (files: Files, description = step(files)) => {
  const order = readingOrder(description, files)
  const parts = fileGroups(order.files, order.from === 'description', files.length > 20)
  return { edits: sameEdits(parts), parts }
}
const inOne = (files: Files) => {
  const { edits } = find(files)
  return new Set(files.map((f) => edits.of(pathOf(f)))).size === 1 && !!edits.of(pathOf(files[0]))
}
const four = (last: Files[number]) => [...names(3).map((p) => file(p)), last]

describe('the same edit', () => {
  test('other places and other lines around it are the same edit', () => {
    expect(inOne(four(file('src/z.ts', edit.replace('@@ -1,3 +1,3 @@', '@@ -40,3 +41,3 @@').replace('check()', 'other()'))))).toBe(true)
  })
  const hostile: [string, string][] = [
    ['one character', edit.replace('attempts + 1', 'attempts + 2')],
    ['one character in a removed line', edit.replace('-import send', '-import sent')],
    ['a capital', edit.replace('import offer', 'import Offer')],
    ['a letter that looks the same', edit.replace('+import offer', '+import оffer')],
    ['white space at the end', edit.replace('+import offer', '+import offer ')],
    ['a tab for two spaces', edit.replace('+  return', '+\treturn')],
    ['another line ending', edit.replace('+import offer\n', '+import offer\r\n')],
    ['no line feed at the end', `${edit}\\ No newline at end of file\n`],
    ['one line more', `${edit}+  more()\n`],
    ['one line less', edit.replace('+import offer\n', '')],
    ['added in place of removed', edit.replace('-import send', '+import send')],
    ['an empty line', edit.replace('+import offer\n', '+import offer\n+\n')],
    ['another order', '@@ -1,3 +1,3 @@\n-  return send(parcel)\n+  return offer(parcel, parcel.attempts + 1)\n@@ -9 +9 @@\n-import send\n+import offer\n'],
  ]
  test.each(hostile)('%s makes another edit', (_, diff) => {
    const { edits } = find(four(file('src/z.ts', diff)))
    expect(edits.of('src/z.ts')).toBeUndefined()
    expect(edits.of(names(1)[0])!.paths).toEqual(names(3))
    expect(edits.beside('src/z.ts')).toMatchObject({ word: 'differs' })
    expect(differences(edits.of(names(1)[0])!)[0].lines.length).toBeGreaterThan(0)
  })
  test('the same lines in a moved, a new or a deleted file, or with another mode, are another edit, and the page says why', () => {
    const also = (more: object) => {
      const { edits } = find(four(file('src/z.ts', edit, more)))
      expect(edits.of('src/z.ts')).toBeUndefined()
      return differences(edits.beside('src/z.ts')!.group)[0]
    }
    expect(also({ old_path: 'src/y.ts', renamed_file: true })).toMatchObject({ also: 'The file is also moved.', lines: [], another: false })
    expect(also({ new_file: true }).also).toBe('The file is new.')
    expect(also({ deleted_file: true }).also).toBe('The file is deleted.')
    expect(also({ a_mode: '100644', b_mode: '100755' }).also).toBe('The mode changed from 100644 to 100755.')
  })
  test('New link or program: never in one group with normal files, and the page says why', () => {
    const added = (path: string, b_mode = '100644') => file(path, '@@ -0,0 +1 @@\n+../notes\n', { new_file: true, a_mode: '0', b_mode })
    for (const [mode, words] of [['120000', 'The file is a link to another place.'], ['100755', 'The file is a program.']]) {
      const { edits } = find([...names(3).map((p) => added(p)), added('src/z.ts', mode)])
      expect(edits.of('src/z.ts')).toBeUndefined()
      expect(edits.of(names(1)[0])!.paths).toEqual(names(3))
      expect(differences(edits.beside('src/z.ts')!.group)[0]).toMatchObject({ also: words, lines: [] })
    }
    expect(inOne(names(4).map((p) => added(p, '100755')))).toBe(true)
    const { edits } = find([...names(3).map((p) => added(p, '100755')), added('src/z.ts')])
    expect(differences(edits.beside('src/z.ts')!.group)[0].also).toBe('The file is not a program.')
  })
  test('without a complete diff there is no edit: too large, not loaded, not text, or only another mode', () => {
    for (const [diff, more] of [[edit, { too_large: true }], ['', { too_large: true }], ['', { collapsed: true }], ['', { collapsed: true, renamed_file: true }], ['Binary files a/x and b/x differ\n', {}], ['', { a_mode: '100644', b_mode: '100755' }], ['', { new_file: true }]] as const) {
      const files = names(4).map((p) => file(p, diff, more))
      expect(editKey(files[0])).toBeUndefined()
      expect(find(files).edits.of(names(1)[0])).toBeUndefined()
    }
    expect(find(four(file('src/z.ts', '', { too_large: true }))).edits.beside('src/z.ts')).toMatchObject({ word: 'not compared' })
  })
  test('a file that only moved is its own kind, and a moved file with an edit differs from it', () => {
    const files = [...['a', 'b', 'c'].map((p) => moved(p)), file('d', edit, { old_path: 'old/d', renamed_file: true }), moved('e', { a_mode: '100644', b_mode: '100755' })]
    const { edits } = find(files)
    expect(edits.of('a')).toMatchObject({ kind: 'moved', paths: ['a', 'b', 'c'], lines: [] })
    expect(edits.beside('d')!.word).toBe('differs')
    expect(edits.beside('e')!.word).toBe('not compared')
  })
  test('a group starts at 3 files', () => {
    expect(inOne(names(3).map((p) => file(p)))).toBe(true)
    expect(find(names(2).map((p) => file(p))).edits.of(names(1)[0])).toBeUndefined()
  })
})

describe('where a group stands', () => {
  test('it never mixes steps, also with the same edit in both', () => {
    const files = names(6).map((p) => file(p))
    const line = (p: string) => `1. **low** \`${p}\``
    const { edits } = find(files, `<!-- cairn:v2 -->\n### One: First.\n${names(3).map(line).join('\n')}\n### Two: Second.\n${names(3, 4).map(line).join('\n')}\n<!-- /cairn -->`)
    expect(edits.of(names(1)[0])!.paths).toEqual(names(3))
    expect(edits.of(names(1, 4)[0])!.paths).toEqual(names(3, 4))
  })
  test('240 handlers of which 4 differ: the 4 stand apart, also when they are equal to each other', () => {
    const odd = [37, 101, 166, 229]
    const files = names(240).map((p, i) => file(p, odd.includes(i + 1) ? edit.replace('parcel.attempts + 1', '1') : edit))
    const { edits, parts } = find(files)
    expect(edits.of(names(1)[0])!.paths).toHaveLength(236)
    const rows = listRows(parts[0].files, edits, () => false)
    expect(rows.map((r) => pathOf(r.entry.file))).toEqual([1, ...odd].map((n) => names(1, n)[0]))
    expect(rows.map((r) => r.group && edits.beside(pathOf(r.entry.file)))).toEqual(rows.map(() => undefined))
    expect(rows.slice(1).map((r) => edits.beside(pathOf(r.entry.file))!.word)).toEqual(odd.map(() => 'differs'))
    expect(filesIn(rows)).toBe(240)
    const all = differences(edits.of(names(1)[0])!)
    expect(all).toHaveLength(1)
    expect(all[0].files).toHaveLength(4)
    expect(all[0].lines).toEqual([{ here: false, line: '+  return offer(parcel, parcel.attempts + 1)' }, { here: true, line: '+  return offer(parcel, 1)' }])
  })
  test('more files with another edit than one can call an exception are a group too', () => {
    const files = names(40).map((p, i) => file(p, i < mostOdd + 1 ? edit.replace('+ 1', '+ 2') : edit))
    expect(find(files).edits.of(names(1)[0])!.paths).toHaveLength(mostOdd + 1)
  })
  test('a file with its own reason or a high risk stays on its own', () => {
    const files = names(6).map((p) => file(p))
    const { edits } = find(files, step(files, (p) => (p === names(1)[0] ? `1. **low** \`${p}\`: Look at this one.` : `1. **${p === names(1, 2)[0] ? 'high' : 'low'}** \`${p}\``)))
    expect(edits.of(names(1, 3)[0])!.paths).toEqual(names(4, 3))
    expect(edits.of(names(1, 3)[0])!.apart.sort()).toEqual(names(2))
    expect(edits.beside(names(1)[0])!.word).toBe('apart')
  })
  test('in a flat order, the same reason on every file is not a reason of its own', () => {
    const files = names(5).map((p) => file(p))
    const flat = (why: (i: number) => string) => find(files, `<!-- cairn:v1 -->\n${files.map((f, i) => `1. **low** \`${pathOf(f)}\`: ${why(i)}`).join('\n')}\n<!-- /cairn -->`).edits
    expect(flat(() => 'The same rename.').of(names(1)[0])!.paths).toHaveLength(5)
    expect(flat((i) => `Reason ${i}`).of(names(1)[0])).toBeUndefined()
  })
  test('without a step of the author, a file only differs when it looks like the edit', () => {
    const files = [...four(file('src/z.ts', edit.replace('attempts + 1', '1'))), file('src/other.ts', '@@ -1 +1 @@\n-}\n+},\n')]
    const { edits } = find(files, '')
    expect(edits.beside('src/z.ts')!.word).toBe('differs')
    expect(edits.beside('src/other.ts')).toBeUndefined()
    expect(find(files).edits.beside('src/other.ts')!.word).toBe('differs')
    expect(differences(find(files).edits.beside('src/other.ts')!.group).map((d) => d.another)).toEqual([false, true])
  })
})

describe('the rows of the list', () => {
  const files = names(5).map((p) => file(p))
  const { edits, parts } = find(files)
  const rows = (some: Files, shown = '') => listRows(parts[0].files.filter((f) => some.includes(f.file)), edits, (p) => p === shown).map((r) => `${pathOf(r.entry.file)}${r.group ? ' group' : r.member ? ' member' : ''}`)
  test('one row, and a file with a comment below it', () => {
    expect(rows(files)).toEqual([`${names(1)[0]} group`])
    expect(rows(files, names(1, 4)[0])).toEqual([`${names(1)[0]} group`, `${names(1, 4)[0]} member`])
  })
  test('a filter that leaves out a part of the group shows files', () => expect(rows(files.slice(1, 3))).toEqual(names(2, 2)))
})

test('1,000 files take no visible time', () => {
  const files = names(1000).map((p, i) => file(p, i % 50 ? edit : edit.replace('attempts + 1', `attempts + ${i}`)))
  const { parts } = find(files)
  sameEdits(parts)
  const start = performance.now()
  const edits = sameEdits(parts)
  expect(performance.now() - start).toBeLessThan(50)
  expect(edits.of(names(1, 2)[0])!.paths).toHaveLength(980)
})
