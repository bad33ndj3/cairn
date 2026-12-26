import { describe, expect, test } from 'vitest'
import { knowsModes, modeWords, toFile } from './files'

const file = (more: object) => toFile({ old_path: 'run', new_path: 'run', diff: '@@ -0,0 +1 @@\n+go\n', ...more })
const added = (b_mode?: string) => file({ new_file: true, a_mode: '0', b_mode })
const changed = (a_mode: string, b_mode: string) => file({ a_mode, b_mode })

describe('what cairn says about the mode of a file', () => {
  test.each([
    ['New link', added('120000'), 'A link to another place'],
    ['New program', added('100755'), 'A program'],
    ['Changed mode', changed('100644', '100755'), 'Now a program, mode 100644 to 100755'],
    ['a normal file that becomes a link', changed('100644', '120000'), 'Now a link to another place, mode 100644 to 120000'],
    ['a program that becomes a normal file', changed('100755', '100644'), 'Not a program anymore, mode 100755 to 100644'],
    ['a mode that cairn does not know', changed('100644', '100600'), 'Another mode, 100644 to 100600'],
  ])('%s', (_, f, words) => expect(modeWords(f)).toBe(words))
  test('nothing about a normal file, and nothing strange about a strange mode', () => {
    for (const f of [added('100644'), added(), added('constructor'), changed('100755', '100755'), file({ deleted_file: true, a_mode: '100755', b_mode: '0' })]) expect(modeWords(f)).toBeUndefined()
  })
})

test('a version that an older cairn stored does not know the mode of a new file', () => {
  const { mode, ...old } = added('100755')
  expect(mode).toBe('100755')
  expect(knowsModes([changed('100644', '100755'), old])).toBe(false)
  // GitLab always gives it. If not, asking again does not help.
  expect(knowsModes([changed('100644', '100644'), added('100644'), added()])).toBe(true)
})
