import { describe, expect, test } from 'vitest'
import { longText } from '../../tests/rule-load'
import { readDocument } from './blocks'
import { compareWords, type Row } from './compare'
import { compareSpec, currentSpecOf, isDelta } from './openspec'
import { placeThreads, rowsAt, toThread } from './threads'

const current = `# Delivery

## Purpose

Everything about delivery.

## Requirements

### Requirement: Attempt limit
The system SHALL offer a parcel to the courier
at most 1 time.

#### Scenario: The courier stays down
- **WHEN** attempt 1 fails
- **THEN** the parcel is marked as failed

#### Scenario: The address is wrong
- **WHEN** the courier does not know the address
- **THEN** the parcel goes back

### Requirement: Fixed delay
The system SHALL wait 5 minutes.

### Requirement: Paper list
The system SHALL print a list.

#### Scenario: No paper
- **WHEN** there is no paper
- **THEN** nothing happens

## Notes

### Requirement: Not a requirement
This stands outside the requirements.
`

const delta = `# Spec Delta

## ADDED Requirements

### Requirement: Failed list
The system SHALL show the failed parcels.

## MODIFIED Requirements

### Requirement: Attempt limit
The system SHALL offer a parcel to the
courier at most 8 times.

#### Scenario: The courier stays down
- **WHEN** attempt 8 fails
- **THEN** the parcel is marked as failed

### Requirement: Growing delay
The system SHALL wait 5 minutes, and then longer.

## REMOVED Requirements

### Requirement: Paper list
**Reason**: Nobody reads it.

## RENAMED Requirements

- FROM: \`### Requirement: Fixed delay\`
- TO: \`### Requirement: Growing delay\`
`

const compare = (text: string, now: string | undefined = current) => compareSpec(text, readDocument(text).blocks, now, readDocument(now ?? '', 'c').blocks)
/** What a reader sees: the kind of change, the words, and what stands below it. */
const seen = (rows: Row[]) => rows.map((r) => [r.change, r.block.text.replace(/\s+/g, ' '), r.spec!.note].filter((x) => x !== undefined))
const part = (rows: Row[], from: string, to?: string) => {
  const at = (words: string) => rows.findIndex((r) => r.block.text.includes(words))
  return rows.slice(at(from), to ? at(to) : undefined)
}
const line = (text: string, words: string) => text.split('\n').findIndex((l) => l.includes(words)) + 1

describe('Compare an OpenSpec change', () => {
  test('Modified requirement: only the words that differ from the current spec are marked as changed', () => {
    const rows = part(compare(delta), 'Requirement: Attempt limit', 'Requirement: Growing delay')
    expect(seen(rows)).toEqual([
      ['same', 'Requirement: Attempt limit'],
      ['changed', 'The system SHALL offer a parcel to the courier at most 8 times.'],
      ['same', 'Scenario: The courier stays down'],
      ['changed', 'WHEN attempt 8 fails'],
      ['same', 'THEN the parcel is marked as failed'],
      ['removed', 'Scenario: The address is wrong'],
      ['removed', 'WHEN the courier does not know the address'],
      ['removed', 'THEN the parcel goes back'],
    ])
    // Another line break is not another word.
    const marked = compareWords(rows[1].old!.text, rows[1].block.text).filter((w) => w.change !== 'same')
    expect(marked.map((w) => [w.change, w.text.trim()])).toEqual([['removed', '1 time'], ['new', '8 times']])
  })
  test('Removed requirement: its name is marked as removed, and the current text waits for a click', () => {
    const rows = part(compare(delta), 'Requirement: Paper list', 'RENAMED Requirements')
    expect(seen(rows)).toEqual([
      ['removed', 'Requirement: Paper list', 'Removed.'],
      ['removed', 'The system SHALL print a list.'],
      ['removed', 'Scenario: No paper'],
      ['removed', 'WHEN there is no paper'],
      ['removed', 'THEN nothing happens'],
      ['same', 'Reason: Nobody reads it.'],
    ])
    expect(rows.map((r) => r.spec!.under)).toEqual([undefined, ...Array(4).fill(rows[0].block.id), undefined])
  })
  test('Renamed requirement: both names, and the text is compared under the old name', () => {
    const rows = compare(delta)
    expect(seen(part(rows, 'Requirement: Growing delay', 'REMOVED Requirements'))).toEqual([
      ['changed', 'Requirement: Growing delay', 'Renamed. The old name is “Fixed delay”.'],
      ['changed', 'The system SHALL wait 5 minutes, and then longer.'],
    ])
    expect(seen(part(rows, 'FROM:'))).toEqual([
      ['same', 'FROM: ### Requirement: Fixed delay'],
      ['changed', 'TO: ### Requirement: Growing delay', 'Renamed. The text changes too, see MODIFIED.'],
    ])
    const only = compare('## RENAMED Requirements\n\nFROM: ### Requirement: Fixed delay\nTO: ### Requirement: Growing delay\n')
    expect(only.at(-1)).toMatchObject({ change: 'changed', spec: { note: 'Renamed. The text stays the same.' } })
  })
  test('Added requirement: it is marked as new', () => {
    expect(seen(part(compare(delta), 'ADDED Requirements', 'MODIFIED Requirements'))).toEqual([
      ['same', 'ADDED Requirements'],
      ['new', 'Requirement: Failed list'],
      ['new', 'The system SHALL show the failed parcels.'],
    ])
  })
  test('What it is compared with: the spec of the same name, also for an archived change and deeper folders', () => {
    expect(currentSpecOf('openspec/changes/retry/specs/delivery/spec.md')).toBe('openspec/specs/delivery/spec.md')
    expect(currentSpecOf('openspec/changes/archive/2026-01-05-retry/specs/delivery/spec.md')).toBe('openspec/specs/delivery/spec.md')
    expect(currentSpecOf('apps/api/openspec/changes/retry/specs/delivery/labels/spec.md')).toBe('apps/api/openspec/specs/delivery/labels/spec.md')
    for (const other of ['openspec/changes/retry/proposal.md', 'openspec/changes/retry/specs/spec.md', 'openspec/changes/retry/specs/delivery/notes.md', 'openspec/changes/archive/specs/delivery/spec.md', 'myopenspec/changes/a/specs/b/spec.md'])
      expect(currentSpecOf(other)).toBeUndefined()
  })
  test('No current spec: the text stays, and it says that the current requirement was not found', () => {
    const missing = 'The current requirement was not found.'
    const text = '## MODIFIED Requirements\n\n### Requirement: attempt limit\nAt most 8.\n\n## REMOVED Requirements\n\n### Requirement: Gone\n**Reason**: Old.\n'
    for (const now of [current, undefined]) {
      const rows = compare(text, now)
      expect(seen(rows)).toEqual([
        ['same', 'MODIFIED Requirements'],
        ['same', 'Requirement: attempt limit', missing],
        ['same', 'At most 8.'],
        ['same', 'REMOVED Requirements'],
        ['removed', 'Requirement: Gone', `Removed. ${missing}`],
        ['same', 'Reason: Old.'],
      ])
    }
  })
  test('Direct edit of a current spec: not a change, so compared like any other file', () => {
    expect(currentSpecOf('openspec/specs/delivery/spec.md')).toBeUndefined()
    expect(isDelta('## Requirements\n\n### Requirement: A\n')).toBe(false)
    expect(isDelta('```\n## ADDED Requirements\n```\n')).toBe(false)
    expect(isDelta('## added requirements ##\n')).toBe(true)
  })
})

describe('reads names and sections like OpenSpec', () => {
  test.each(longText().specs)('a line of a megabyte: %s', (_, text) => expect(isDelta(`${text}\n## ADDED Requirements`)).toBe(true))
  test('a closing run of #, another case in the section, a section that comes twice and Windows line ends', () => {
    const text = '## Modified Requirements ##\r\n\r\n### requirement: Fixed delay ###\r\nThe system SHALL wait 6 minutes.\r\n\r\n## MODIFIED Requirements\r\n\r\n### Requirement: Paper list\r\nThe system SHALL print a long list.\r\n'
    expect(compare(text).filter((r) => r.change === 'changed').map((r) => r.block.text)).toEqual(['The system SHALL wait 6 minutes.', 'The system SHALL print a long list.'])
  })
  test('names in code are only examples, and text outside the requirements has no mark', () => {
    const text = '## Purpose\n\nWhy.\n\n## MODIFIED Requirements\n\n### Requirement: Fixed delay\nThe system SHALL wait 5 minutes.\n\n```md\n### Requirement: Paper list\n```\n\n## Notes\n\nFree text.\n'
    expect(seen(compare(text)).filter(([change]) => change !== 'same')).toEqual([['new', '### Requirement: Paper list']])
  })
  test('a removed requirement in a list', () => {
    const rows = compare('## REMOVED Requirements\n\n- `### Requirement: Paper list`\n* ### Requirement: Fixed delay\n')
    expect(rows.filter((r) => r.spec!.note).map((r) => r.block.text)).toEqual(['### Requirement: Paper list', 'Requirement: Fixed delay'])
    expect(rows.filter((r) => r.spec!.under)).toHaveLength(5)
  })
  test('only names in the part "Requirements" of the current spec count', () => {
    expect(seen(compare('## REMOVED Requirements\n\n### Requirement: Not a requirement\n'))[1]).toEqual(['removed', 'Requirement: Not a requirement', 'Removed. The current requirement was not found.'])
  })
  test('a rename that is already in the current spec', () => {
    const rows = compare(delta, current.replace('Fixed delay', 'Growing delay'))
    expect(seen(part(rows, 'Requirement: Growing delay', 'REMOVED Requirements'))[0]).toEqual(['same', 'Requirement: Growing delay'])
    expect(seen(rows).at(-1)).toEqual(['changed', 'TO: ### Requirement: Growing delay', 'Renamed. The current spec already has the new name.'])
  })
  test('two changes of one requirement never give two rows with one name', () => {
    const twice = compare(`${delta}\n## REMOVED Requirements\n\n### Requirement: Paper list\n`)
    expect(new Set(twice.map((r) => r.block.id)).size).toBe(twice.length)
  })
})

describe('comments belong to the lines of the changed file', () => {
  const rows = compare(delta)
  const text = (ids: string[]) => ids.map((id) => rows.find((r) => r.block.id === id)!.block.text.replace(/\s+/g, ' '))
  const before = delta.replace('Nobody reads it.', 'Old reason.')
  const place = (position: object, body = 'Why?') =>
    placeThreads([toThread({ id: 't', notes: [{ id: 1, body, author: { id: 2, name: 'Sam' }, resolvable: true, position: { position_type: 'text', old_path: 'a', new_path: 'a', head_sha: 'h', ...position } }] })!], rows, { head: 'h', base: 'b' }, { old: before, new: delta, since: {} })[0]

  test('every block of the file is there once, in order', () => {
    expect(rows.filter((r) => !r.spec!.elsewhere).map((r) => r.block)).toEqual(readDocument(delta).blocks)
  })
  test('a thread at a changed, a new and a removed requirement', () => {
    for (const [words, block] of [['at most 8', 'The system SHALL offer a parcel to the courier at most 8 times.'], ['Requirement: Failed list', 'Requirement: Failed list'], ['Requirement: Paper list', 'Requirement: Paper list'], ['Nobody', 'Reason: Nobody reads it.']])
      expect(text(place({ new_line: line(delta, words) }).rows)).toEqual([block])
  })
  test('lines of the current spec never count as lines of this file', () => {
    expect(rowsAt(rows, 'old', 1, 99)).toEqual([])
    expect(place({ old_line: line(before, 'Old reason') })).toMatchObject({ rows: [], top: 'old-text' })
  })
  test('text of the current spec has a home: the name of its requirement', () => {
    const homes = rows.filter((r) => r.spec!.elsewhere).map((r) => r.spec!.home.start)
    expect([...new Set(homes)]).toEqual([line(delta, 'Requirement: Attempt limit'), line(delta, 'Requirement: Paper list')])
  })
  test('a comment on the whole file about removed words finds its home again', () => {
    const at = line(delta, 'Requirement: Paper list')
    const send = (quote: string) => place({ position_type: 'file' }, `<!-- cairn:lines ${at} -->\n\`a:${at}\`\n\n> ${quote}\n\nWhy?`)
    expect(text(send('SHALL print a list').rows)).toEqual(['Requirement: Paper list'])
    expect(send('words that are nowhere')).toMatchObject({ rows: [], top: 'lines-changed' })
  })
})
