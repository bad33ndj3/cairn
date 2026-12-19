import { describe, expect, test } from 'vitest'
import { fits, groupOf, highSteps, nextStep, type Standing } from './overview'

const head = 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678'
const reviewer = (more: Partial<Standing> = {}): Standing => ({ reviewer: true, mine: false, head, ...more })

describe('Groups by who has to act', () => {
  test('Your review is needed: not reviewed yet, or a newer version than the review', () => {
    expect(groupOf(reviewer({ state: 'unreviewed' }))).toBe('review')
    expect(groupOf(reviewer({ state: 'review_started' }))).toBe('review')
    expect(groupOf(reviewer({ state: 'reviewed', reviewedHead: 'b'.repeat(40) }))).toBe('review')
  })
  test('a state that cairn does not know counts as your review, so nothing disappears', () => {
    expect(groupOf(reviewer({ state: 'something_new' }))).toBe('review')
    expect(groupOf(reviewer())).toBe('review')
  })
  test('Author has to act: reviewed the latest version, or without a review in cairn', () => {
    expect(groupOf(reviewer({ state: 'reviewed', reviewedHead: head }))).toBe('author')
    expect(groupOf(reviewer({ state: 'requested_changes' }))).toBe('author')
  })
  test('Nothing left to do for the user: approved', () => {
    expect(groupOf(reviewer({ state: 'approved' }))).toBeUndefined()
  })
  test('your own merge request, unless you review it too', () => {
    expect(groupOf({ reviewer: false, mine: true, head })).toBe('yours')
    expect(groupOf(reviewer({ mine: true, state: 'unreviewed' }))).toBe('review')
    expect(groupOf({ reviewer: false, mine: false, head })).toBeUndefined()
  })
})

describe('Next step in words', () => {
  test('Halfway', () => expect(nextStep('review', { opened: true, viewed: 1, files: 9 })).toBe('Continue, 8 files left'))
  test('Never opened', () => expect(nextStep('review', { opened: false })).toBe('Start reading'))
  test('New commits', () => {
    expect(nextStep('review', { opened: true, newCommits: 3, viewed: 9, files: 9 })).toBe('Look at 3 new commits')
    expect(nextStep('review', { opened: true, newCommits: 1 })).toBe('Look at 1 new commit')
  })
  test('Own merge request is ready', () => {
    expect(nextStep('yours', { opened: false, mergeable: true })).toBe('Merge')
    expect(nextStep('yours', { opened: false })).toBe('Open')
  })
})

describe('State at a glance', () => {
  const block = (...steps: string[]) => `Why.\n\n<!-- cairn:v1 head=${head} -->\n${steps.map((s, i) => `${i + 1}. ${s}`).join('\n')}\n<!-- /cairn -->\n`
  test('counts the steps with level high', () => {
    expect(highSteps(block('**high** `a.go`: One.', '**low** `b.go`: Two.', '**high** `c.go:3`: Three.'))).toBe(2)
    expect(highSteps(block('**low** `b.go`: Two.'))).toBe(0)
  })
  test('No reading order: no number, and not "low"', () => {
    expect(highSteps('Why we do this.')).toBeUndefined()
    expect(highSteps(`<!-- cairn:v1 head=${head} -->\n1. **high** \`a.go\`: Never finished.`)).toBeUndefined()
  })
})

describe('Search or paste', () => {
  const item = { title: 'Count parcels per day', ref: { project: 'parcels/web', iid: 30 }, author: { name: 'Sam', username: 'sam' } }
  test('Search: a part of the title, the number, the project or the author', () => {
    for (const words of ['parcels per', 'COUNT', '!30', '30', 'web', 'sam', 'day sam']) expect(fits(item, words)).toBe(true)
    for (const words of ['courier', '31', 'day robin']) expect(fits(item, words)).toBe(false)
  })
})
