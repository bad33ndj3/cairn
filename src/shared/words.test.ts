import { expect, test } from 'vitest'
import { checksOf, summaryOf, type About } from './checks'
import { turnOf, type TurnFacts } from './header'
import { notALink, parseLink } from './link'
import { fits, listLine, needWordsOf, shortRef } from './overview'
import { choices } from './pending'
import { sourceWord } from './pipelines'
import type { Snapshot } from './types'
import { wordsOf, type Words } from './words'

const about: About = { merge: { status: 'unchecked', conflict: false, threadsResolved: true, method: 'merge' } as About['merge'], pipeline: '', draft: true }
const own: TurnFacts = { state: 'opened', draft: false, mine: true, author: 'Robin', approved: false, requested: false, sent: false, reviewed: false, newer: false, filesLeft: 0, pending: 0, threads: 0 }
const page = { state: 'opened', me: { id: 1 }, author: { id: 2 } } as Snapshot
const ref = { project: 'parcels/api', iid: 12 }
const row = { title: 'Send again', ref, author: { name: 'Sam', username: 'sam' } }

/** Every sentence of the shared rules that has one of the three words. */
const sentences = (service: Words) => [
  ...['checking', 'other', 'blocked_status'].map((status) => summaryOf(status === 'checking' ? { kind: 'checking' } : { kind: 'other', status }, { target: 'main', openThreads: 0 }, service).reason),
  ...checksOf(about, { target: 'main', openThreads: 0, waitsOnYou: false }, service).map((c) => c.sub),
  turnOf(own, service).text,
  turnOf({ ...own, draft: true }, service).text,
  ...[0, 1, 2].map(needWordsOf(service)),
  listLine({ kind: 'offline', message: '' }, undefined, service).text,
  listLine({ kind: 'too-many', message: '' }, undefined, service).text,
  choices(page, 1, '', service).approve,
  choices({ ...page, state: 'merged' }, 1, '', service).approve,
  sourceWord('merge_request_event', service),
  shortRef(ref, service),
].filter((text) => text !== undefined)

test('A merge request: every sentence of the shared rules is what it was', () => {
  expect(sentences(wordsOf.gitlab)).toEqual([
    'GitLab is still checking.',
    'GitLab does not allow the merge yet.',
    'Another merge request must merge first.',
    'GitLab did not say',
    'GitLab is still checking',
    'Mark it as ready in GitLab',
    'Your merge request. Waiting for the reviewers.',
    'Your draft. Mark it as ready in GitLab when it is done.',
    'No merge request needs you',
    '1 merge request needs you',
    '2 merge requests need you',
    'GitLab does not answer. cairn tries again by itself.',
    'GitLab asks cairn to wait. cairn tries again by itself.',
    'GitLab did not say what you are allowed to do. Click Refresh.',
    'This merge request is not open.',
    'merge request',
    'api!12',
  ])
  expect(fits(row, '!12')).toBe(true)
})

test('Three words that differ: with the words of another service, no sentence keeps one of GitLab', () => {
  const invented: Words = { name: 'Parcelhub', thing: 'parcel request', sign: '~' }
  for (const text of sentences(invented)) expect(text).not.toMatch(/GitLab|merge request|!/)
  expect(fits(row, '~12', invented)).toBe(true)
  expect(fits(row, '!12', invented)).toBe(false)
})

test('Link of something else: cairn does not know it, names no service, and the example is a link that opens', () => {
  expect(notALink).toMatch(/^cairn does not know this link\./)
  expect(notALink).not.toMatch(/GitLab|GitHub|merge request|pull request/)
  const examples = notALink.match(/https:\S+/g)!
  expect(examples).toHaveLength(Object.keys(wordsOf).length)
  for (const example of examples) expect(parseLink(example)).toBeDefined()
})
