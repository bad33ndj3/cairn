import { describe, expect, test } from 'vitest'
import { cutMiddle, lineCounts, turnOf, unanswered, type TurnFacts } from './header'
import type { ChangedFile, Thread } from './types'

const me = { id: 1, name: 'Robin', username: 'robin' }
const sam = { id: 2, name: 'Sam', username: 'sam' }
const fresh: TurnFacts = { state: 'opened', draft: false, mine: false, author: 'Sam', approved: false, requested: false, sent: false, reviewed: false, newer: false, filesLeft: 3, pending: 0, threads: 0 }
const turn = (more: Partial<TurnFacts>) => turnOf({ ...fresh, ...more })

describe('whose turn it is', () => {
  test('your turn: the files left, and pending comments when there are', () => {
    expect(turn({})).toEqual({ kind: 'you', text: 'Your turn: 3 files left', tone: 'attention' })
    expect(turn({ filesLeft: 1, pending: 2 }).text).toBe('Your turn: 1 file left, 2 pending comments')
    expect(turn({ filesLeft: 0, pending: 1 }).text).toBe('Your turn: send your review, 1 pending comment')
    expect(turn({ filesLeft: 0 }).text).toBe('Your turn: finish your review')
  })
  test('waiting for the author: after a decision, and nothing new since', () => {
    expect(turn({ requested: true })).toEqual({ kind: 'author', text: 'You requested changes. Waiting for Sam.', tone: 'muted' })
    expect(turn({ sent: true }).text).toBe('You sent your comments. Waiting for Sam.')
    expect(turn({ reviewed: true }).text).toBe('You reviewed this. Waiting for Sam.')
    expect(turn({ requested: true, sent: true, reviewed: true }).text).toBe('You requested changes. Waiting for Sam.')
  })
  test('you approved: also with files left', () => {
    expect(turn({ approved: true, reviewed: true })).toEqual({ kind: 'approved', text: 'You approved this', tone: 'success' })
  })
  test('your own merge request: waiting for the reviewers, or answers to give', () => {
    expect(turn({ mine: true })).toEqual({ kind: 'mine', text: 'Your merge request. Waiting for the reviewers.', tone: 'muted' })
    expect(turn({ mine: true, threads: 2 })).toEqual({ kind: 'mine', text: 'Your turn: answer 2 threads', tone: 'attention' })
    expect(turn({ mine: true, draft: true }).text).toBe('Your draft. Mark it as ready in GitLab when it is done.')
    expect(turn({ mine: true, ready: true })).toEqual({ kind: 'mine', text: 'Ready to merge', tone: 'success' })
    // Answers to give come first. Ready only counts on your own merge request.
    expect(turn({ mine: true, ready: true, threads: 1 }).text).toBe('Your turn: answer 1 thread')
    expect(turn({ ready: true }).kind).toBe('you')
    // A newer version of your own merge request is your own push.
    expect(turn({ mine: true, newer: true }).kind).toBe('mine')
  })
  test('merged and closed: reading and comments still work, whoever it is', () => {
    expect(turn({ state: 'merged', approved: true })).toEqual({ kind: 'merged', text: 'Merged. You can still read and comment.', tone: 'success' })
    expect(turn({ state: 'merged', mine: true }).kind).toBe('merged')
    expect(turn({ state: 'closed' })).toEqual({ kind: 'closed', text: 'Closed without merging. You can still read and comment.', tone: 'muted' })
    expect(turn({ state: 'locked' }).kind).toBe('closed')
  })
  test('new commits since your review: your turn again, also after requesting changes', () => {
    expect(turn({ requested: true, news: { commits: 1 } }).text).toBe('Your turn: 1 new commit since your review')
    expect(turn({ reviewed: true, news: { commits: 3 } }).text).toBe('Your turn: 3 new commits since your review')
    expect(turn({ reviewed: true, news: { commits: 0 } }).text).toBe('Your turn: Sam changed earlier commits since your review')
  })
  test('new commits while you read: before everything else that is about you', () => {
    expect(turn({ newer: true, approved: true, requested: true })).toEqual({ kind: 'you', text: 'Your turn: new commits came while you read', tone: 'attention' })
  })
  test('answers in your threads come before waiting for the author', () => {
    expect(turn({ requested: true, threads: 1 }).text).toBe('Your turn: 1 of your threads has an answer')
    expect(turn({ threads: 2 }).text).toBe('Your turn: 2 of your threads have an answer')
  })
  test('a draft of someone else is not your turn', () => {
    expect(turn({ draft: true })).toEqual({ kind: 'draft', text: 'Draft. Sam is still working on it.', tone: 'muted' })
  })
})

describe('threads to answer on your own merge request', () => {
  const thread = (id: string, authors: (typeof me)[], open = true): Thread => ({ id, resolvable: true, resolved: !open, notes: authors.map((author, i) => ({ id: i + 1, author, body: 'x', created: '' })) })
  test('open threads where someone else wrote last', () => {
    expect(unanswered([thread('a', [sam]), thread('b', [sam, me]), thread('c', [me, sam]), thread('d', [sam], false)], me)).toBe(2)
  })
  test('a comment that cannot be resolved is not a thread to answer', () => {
    expect(unanswered([{ ...thread('a', [sam]), resolvable: false }], me)).toBe(0)
  })
})

describe('a branch name cut in the middle', () => {
  test('short names stay whole', () => {
    expect(cutMiddle('retry-parcels')).toBe('retry-parcels')
    expect(cutMiddle('x'.repeat(44))).toBe('x'.repeat(44))
  })
  test('a long name keeps its start and end, and fits', () => {
    const name = 'feature/PARCEL-1482-retry-failed-parcels-with-a-growing-wait-and-keep-dead-ones-for-support'
    const cut = cutMiddle(name)
    expect(cut).toHaveLength(44)
    expect(cut).toBe('feature/PARCEL-1482-re…dead-ones-for-support')
    expect(cutMiddle('abcdefghij', 5)).toBe('ab…ij')
  })
})

describe('the changed lines', () => {
  const file = (diff: string, more: Partial<ChangedFile> = {}): ChangedFile => ({ oldPath: 'a', newPath: 'a', kind: 'changed', tooLarge: false, noLines: false, diff, ...more })
  test('added and removed lines of every diff, without the lines around them', () => {
    const diff = '@@ -1,3 +1,3 @@\n a\n-b\n+c\n+d\n\\ No newline at end of file\n'
    expect(lineCounts([file(diff), file('@@ -0,0 +1 @@\n+new\n')], true)).toEqual({ added: 3, removed: 1 })
  })
  test('lines before the first hunk are no change, and a renamed file has none', () => {
    expect(lineCounts([file('--- a/a\n+++ b/a\n@@ -1 +1 @@\n-x\n+y\n'), file('', { kind: 'renamed', noLines: true })], true)).toEqual({ added: 1, removed: 1 })
  })
  test('nothing when GitLab left out a file or a diff: the numbers would be too low', () => {
    expect(lineCounts([file('@@ -1 +1 @@\n+y\n')], false)).toBeUndefined()
    expect(lineCounts([file('', { tooLarge: true, noLines: true })], true)).toBeUndefined()
  })
})
