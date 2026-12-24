import { describe, expect, test } from 'vitest'
import { age, ago, arrange, changesOf, countFilters, filters, fits, groupOf, groups, highSteps, inScope, isBot, kindOf, listLine, needsYou, needWords, nextStep, projectsOf, retryIn, scopeNames, scopes, shortRef, statuses, statusOf, statusWords, workWords, type Facts, type Group, type Standing, type Status } from './overview'
import type { OverviewItem } from './types'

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

describe('Short words for time and name', () => {
  const now = Date.parse('2026-01-10T12:00:00Z')
  test('ago', () => {
    expect(ago('2026-01-10T11:59:48Z', now)).toBe('12 s ago')
    expect(ago('2026-01-10T11:45:00Z', now)).toBe('15 min ago')
    expect(ago('2026-01-10T05:00:00Z', now)).toBe('7 h ago')
    expect(ago('2026-01-08T12:00:00Z', now)).toBe('2 d ago')
    expect(ago('2025-12-01T12:00:00Z', now)).toBe('1 Dec 2025')
    expect(ago('not a time', now)).toBe('')
  })
  test('shortRef', () => expect(shortRef({ project: 'parcels/web', iid: 30 })).toBe('web!30'))
})

describe('One status per row', () => {
  const facts = (more: Partial<Facts> = {}): Facts => ({ pipeline: 'success', conflict: false, merge: 'unchecked', threadsResolved: true, draft: false, ...more })
  test('each status on its own', () => {
    expect(statusOf(facts({ merge: 'mergeable' }))).toBe('ready')
    expect(statusOf(facts({ pipeline: 'failed', merge: 'ci_must_pass' }))).toBe('pipeline-failed')
    expect(statusOf(facts({ conflict: true }))).toBe('conflict')
    expect(statusOf(facts({ merge: 'conflict' }))).toBe('conflict')
    expect(statusOf(facts({ merge: 'not_approved' }))).toBe('approval')
    expect(statusOf(facts({ threadsResolved: false }))).toBe('threads')
    expect(statusOf(facts({ merge: 'discussions_not_resolved' }))).toBe('threads')
    expect(statusOf(facts({ pipeline: 'pending' }))).toBe('running')
    expect(statusOf(facts({ merge: 'ci_still_running', pipeline: '' }))).toBe('running')
    expect(statusOf(facts({ draft: true }))).toBe('draft')
  })
  test('the first that fits wins, in the order of RULES.md', () => {
    expect(statusOf(facts({ pipeline: 'failed', conflict: true, merge: 'not_approved', threadsResolved: false, draft: true }))).toBe('pipeline-failed')
    expect(statusOf(facts({ conflict: true, merge: 'not_approved', draft: true }))).toBe('conflict')
    expect(statusOf(facts({ merge: 'not_approved', threadsResolved: false, pipeline: 'running' }))).toBe('approval')
    expect(statusOf(facts({ threadsResolved: false, pipeline: 'running', draft: true }))).toBe('threads')
    expect(statusOf(facts({ pipeline: 'running', draft: true }))).toBe('running')
  })
  test('nothing to say: no status, and not "ready"', () => {
    expect(statusOf(facts())).toBeUndefined()
    expect(statusOf(facts({ merge: 'checking', pipeline: '' }))).toBeUndefined()
  })
  test('the words pair with each status', () => expect(statuses.map((s) => statusWords[s])).toEqual(['Ready to merge', 'Pipeline failed', 'Conflict', 'Waiting for approval', 'Open threads', 'Pipeline running', 'Draft']))
})

describe('Filters with counts', () => {
  test('four filters in a fixed order; Blocked is a failed pipeline plus a conflict; zero stays', () => {
    expect(filters.map((f) => f.name)).toEqual(['Ready to merge', 'Blocked', 'Waiting for approval', 'Open threads'])
    expect(countFilters(['pipeline-failed', 'conflict', 'approval', undefined, 'running', 'draft'])).toEqual({ ready: 0, blocked: 2, approval: 1, threads: 0 })
    expect(countFilters([])).toEqual({ ready: 0, blocked: 0, approval: 0, threads: 0 })
  })
  test('scope: To review holds the author group too, Mine only your own', () => {
    expect(groups.filter((g) => inScope('review', g))).toEqual(['review', 'author'])
    expect(groups.filter((g) => inScope('mine', g))).toEqual(['yours'])
    expect(groups.filter((g) => inScope('all', g))).toEqual(['review', 'yours', 'author'])
    expect(scopes.map((s) => scopeNames[s])).toEqual(['All', 'To review', 'Mine'])
  })
})

describe('Project picker', () => {
  const item = (project: string, group: Group = 'review', draft = false) => ({ ref: { project }, group, draft })
  test('each project once, by name, with how many need you', () => {
    expect(projectsOf([item('parcels/web'), item('parcels/api', 'yours'), item('parcels/web', 'author'), item('parcels/web', 'review', true), item('parcels/web')])).toEqual([
      { name: 'parcels/api', need: 1 },
      { name: 'parcels/web', need: 2 },
    ])
  })
  test('One project: one entry, so no picker', () => expect(projectsOf([item('parcels/web'), item('parcels/web', 'yours')])).toHaveLength(1))
  test('the heading counts what needs you', () => {
    expect([0, 1, 50].map(needWords)).toEqual(['No merge request needs you', '1 merge request needs you', '50 merge requests need you'])
    expect([item('a'), item('a', 'author'), item('a', 'yours', true)].filter(needsYou)).toHaveLength(1)
  })
})

describe('GitLab does not answer', () => {
  test('a line above the list with the age of the list', () => {
    expect(listLine({ kind: 'offline', message: 'GitLab did not answer.' }, '12 s ago')).toEqual({ text: 'GitLab does not answer. The list is from 12 s ago. cairn tries again by itself.', quiet: true })
    expect(listLine({ kind: 'offline', message: '' }, undefined).text).toBe('GitLab does not answer. cairn tries again by itself.')
  })
  test('Too many requests: it says so, and waits at least as long as GitLab asks', () => {
    expect(listLine({ kind: 'too-many', message: '', wait: 120 }, '3 min ago').text).toBe('GitLab asks cairn to wait. The list is from 3 min ago. cairn tries again by itself.')
    expect(retryIn(0, { wait: 120 })).toBe(120_000)
    expect(retryIn(0, {})).toBe(30_000)
    expect(retryIn(1, {})).toBe(60_000)
    expect(retryIn(9, {})).toBe(300_000)
  })
  test('another problem keeps its own words', () => expect(listLine({ kind: 'other', message: 'Something went wrong in cairn itself.' }, '1 min ago')).toEqual({ text: 'The list could not be loaded. Something went wrong in cairn itself.', quiet: false }))
})

describe('What the user does next', () => {
  const item = (iid: number, more: Partial<OverviewItem> = {}): OverviewItem => ({ ref: { host: 'gitlab.com', project: 'parcels/web', iid }, title: 'Count parcels', author: { id: 2, name: 'Sam', username: 'sam' }, draft: false, updated: `2026-01-${String(iid).padStart(2, '0')}T10:00:00Z`, group: 'review', next: '', ...more })
  const states = (all: Record<number, Status | null>) => Object.fromEntries(Object.entries(all).map(([iid, status]) => [`gitlab.com/parcels/web!${iid}`, status]))
  const places = (items: OverviewItem[], known: Record<number, Status | null>, settled = true) => arrange(items, states(known), settled).map(({ item, place }) => `${place} ${item.ref.iid}`)
  const bot = { id: 9, name: 'update-bot', username: 'update-bot' }
  test('one place for each, and what is nearest to done comes first', () => {
    const items = [item(1, { draft: true }), item(2, { group: 'author' }), item(3, { author: bot }), item(4), item(5, { group: 'yours' }), item(6, { group: 'yours' }), item(7), item(8, { viewed: 1, files: 4 }), item(9), item(10, { group: 'yours' })]
    expect(places(items, { 4: 'approval', 5: 'threads', 6: 'ready', 7: 'ready', 8: 'ready', 9: 'conflict', 10: 'approval' })).toEqual(['continue 8', 'merge 6', 'merge 7', 'fix 5', 'read 4', 'bots 3', 'wait 2', 'wait 9', 'wait 10', 'drafts 1'])
  })
  test('least left first, smallest first, an unknown size last, and then the oldest', () => {
    expect(places([item(1, { viewed: 1, files: 9 }), item(2, { viewed: 7, files: 9 })], {})).toEqual(['continue 2', 'continue 1'])
    expect(places([item(1), item(2, { size: 9 }), item(4, { size: 2 }), item(3, { size: 2 })], {})).toEqual(['read 3', 'read 4', 'read 2', 'read 1'])
  })
  test('without an answer of GitLab, an own one has no place yet', () => {
    expect(places([item(1, { group: 'yours' })], {}, false)).toEqual(['checking 1'])
    expect(places([item(1, { group: 'yours' })], {})).toEqual(['wait 1'])
  })
  test('what a new order changes', () => {
    const old = arrange([item(1), item(2)], {}, true)
    expect(changesOf(old, arrange([item(1), item(2), item(3)], states({ 1: 'ready' }), true))).toEqual({ moved: 1, added: 1 })
    expect(changesOf(old, old)).toEqual({ moved: 0, added: 0 })
  })
  test('a machine, and people whose name only looks like one', () => {
    for (const username of ['update-bot', 'project_12_bot_a1b2', 'renovate', 'dependabot']) expect(isBot({ username })).toBe(true)
    for (const username of ['sam', 'talbot', 'botha', 'j.abbott']) expect(isBot({ username })).toBe(false)
  })
  test('words', () => {
    expect(workWords({ group: 'review', viewed: 4, files: 6 })).toBe('2 files left')
    expect(workWords({ group: 'review', viewed: 6, files: 6 })).toBe('All files viewed')
    expect(workWords({ group: 'review', viewed: 6, files: 6, newCommits: 1 })).toBe('1 new commit')
    expect(workWords({ group: 'review', size: 14 })).toBe('14 files')
    expect(workWords({ group: 'yours', size: 14 })).toBe('')
    expect([kindOf('fix(parcels): store it'), kindOf('feat!: store it'), kindOf('OPS-143: store it')]).toEqual(['fix(parcels): ', 'feat!: ', ''])
    expect(age('2026-01-01T10:00:00Z', Date.parse('2026-01-21T11:00:00Z'))).toBe('20 d')
  })
})
