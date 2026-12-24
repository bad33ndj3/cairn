import { describe, expect, test } from 'vitest'
import { ago, arrange, countFilters, filters, fits, groupOf, groups, inScope, isBot, listLine, needsYou, needWords, nextStep, orderOf, projectsOf, retryIn, scopeNames, scopes, sectionOf, shortRef, statuses, statusOf, statusWords, type Facts, type Group, type Standing, type Status, waited } from './overview'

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
    expect(orderOf(block('**high** `a.go`: One.', '**low** `b.go`: Two.', '**high** `c.go:3`: Three.')).high).toBe(2)
    expect(orderOf(block('**low** `b.go`: Two.')).high).toBe(0)
  })
  test('With a reading order: the commit goes along, also with the block that the skill writes', () => {
    expect(orderOf(block('**low** `b.go`: Two.'))).toEqual({ high: 0, orderHead: head })
    expect(orderOf(`<!-- cairn:v2 head=${head} -->\n### Before: Why.\n1. **high** \`a.go\`\n<!-- /cairn -->`)).toEqual({ high: 1, orderHead: head })
    expect(orderOf(block('**low** `b.go`: Two.').replace(` head=${head}`, ''))).toEqual({ high: 0 })
    // Nothing that cairn can read is not an order, so there is no mark and no risk.
    expect(orderOf(block('nothing'))).toEqual({})
  })
  test('No reading order: no number, and not "low"', () => {
    expect(orderOf('Why we do this.')).toEqual({})
    expect(orderOf(`<!-- cairn:v1 head=${head} -->\n1. **high** \`a.go\`: Never finished.`)).toEqual({})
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

describe('Where a merge request stands', () => {
  const item = (name: string, group: Group, status: Status | null | undefined, more = {}) => ({ name, group, status, draft: false, updated: '2026-01-05T10:00:00Z', author: { username: 'sam' }, next: 'Start reading', ...more })
  const order = (...items: ReturnType<typeof item>[]) => arrange(items, (i) => i.status).map(({ item, section }) => `${section}: ${item.name}`)
  test('by its status and by whose turn it is', () => {
    expect(order(
      item('draft', 'yours', 'draft', { draft: true }), item('update', 'review', 'approval', { author: { username: 'update-bot' } }), item('their conflict', 'review', 'conflict'), item('mine waits', 'yours', 'approval'),
      item('new', 'review', 'approval'), item('my threads', 'yours', 'threads'), item('my pipeline', 'yours', 'pipeline-failed'), item('go', 'review', 'ready'), item('no word for it', 'yours', null),
    )).toEqual(['ready: go', 'yours: my pipeline', 'yours: my threads', 'yours: no word for it', 'review: new', 'review: their conflict', 'others: mine waits', 'bots: update', 'drafts: draft'])
  })
  test('a review that was begun comes first, the shortest on top, and then what waits longest', () => {
    expect(order(
      item('today', 'review', 'approval', { updated: '2026-01-07T10:00:00Z' }), item('old', 'review', 'approval'), item('long', 'review', 'approval', { next: 'Continue, 9 files left', viewed: 1, files: 10 }),
      item('short', 'review', 'approval', { next: 'Continue, 2 files left', viewed: 4, files: 6 }), item('pushed', 'review', 'approval', { next: 'Look at 2 new commits' }),
    ).map((s) => s.slice(8))).toEqual(['pushed', 'short', 'long', 'old', 'today'])
  })
  test('a failed pipeline or a conflict comes after all reviews that are fine, also one that was begun', () => {
    expect(order(
      item('failed', 'review', 'pipeline-failed', { updated: '2026-01-01T10:00:00Z' }), item('conflict begun', 'review', 'conflict', { next: 'Continue, 1 file left', viewed: 1, files: 2 }),
      item('new', 'review', 'approval'), item('threads', 'review', 'threads', { updated: '2026-01-02T10:00:00Z' }), item('asked', 'review', undefined, { updated: '2026-01-09T10:00:00Z' }),
    )).toEqual(['review: threads', 'review: new', 'review: asked', 'review: conflict begun', 'review: failed'])
  })
  test('waiting for others: only when the user reviewed it, or it is their own and waits', () => {
    for (const status of statuses.filter((s) => s !== 'ready')) {
      expect(sectionOf(item('a', 'review', status), status)).toBe('review')
      expect(sectionOf(item('a', 'author', status), status)).toBe('others')
    }
    expect((['approval', 'running', undefined] as const).map((status) => sectionOf(item('a', 'yours', status), status))).toEqual(['others', 'others', 'others'])
    expect(sectionOf(item('a', 'author', 'approval', { author: { username: 'update-bot' } }), 'approval')).toBe('others')
  })
  test('a bot by its name', () => {
    expect(['renovate-bot', 'update-bot', 'dependabot[bot]', 'project_12_bot_a1b2'].every((username) => isBot({ username }))).toBe(true)
    expect(['abbott', 'botha', 'robin', 'talbot'].some((username) => isBot({ username }))).toBe(false)
  })
  test('the age after a week stays in days', () => {
    const now = Date.parse('2026-01-20T10:00:00Z')
    expect(waited('2026-01-05T10:00:00Z', now)).toEqual({ text: '15 d ago', long: true })
    expect(waited('2026-01-19T10:00:00Z', now)).toEqual({ text: '1 d ago', long: false })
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
