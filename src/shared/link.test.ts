import { expect, test } from 'vitest'
import { linkOf, noteLinkOf, parseLink, pathsOf, slugOf, targetOf } from './link'

const mr = { host: 'gitlab.example.com', project: 'parcels/api', iid: 12 }
const base = 'https://gitlab.example.com/parcels/api/-/merge_requests/12'

test.each([base, ` ${base}\n`, `${base}/diffs`, `${base}/commits?x=1`, `${base}/diffs#abc_1_2`, base.replace('/-/', '/')])('reads %j', (link) =>
  expect(parseLink(link)).toEqual(mr),
)
test('a link to a comment keeps the comment', () => expect(parseLink(`${base}#note_345`)).toEqual({ ...mr, note: 345 }))
test('groups in groups', () => expect(parseLink('https://h.nl/a/b/c.d/-/merge_requests/1')).toEqual({ host: 'h.nl', project: 'a/b/c.d', iid: 1 }))
test.each([
  '',
  'hello',
  'https://gitlab.example.com/parcels/api',
  'https://gitlab.example.com/parcels/api/-/issues/12',
  'https://gitlab.example.com/parcels/-/merge_requests/0',
  'https://gitlab.example.com/api/-/merge_requests/12',
  'https://gitlab.example.com/a/..%2Fb/-/merge_requests/12',
  'https://me:secret@gitlab.example.com/a/b/-/merge_requests/12',
  'file:///a/b/-/merge_requests/12',
  'javascript:alert(1)',
])('refuses %j', (link) => expect(parseLink(link)).toBeUndefined())
test('writes the link back', () => expect(linkOf(mr)).toBe(base))

test('writes the link to a comment, and reads it back', () => {
  for (const note of [345, 999_999_999_999_999]) expect(parseLink(noteLinkOf(mr, note)!)).toEqual({ ...mr, note })
})
test.each([0, -1, 1.5, NaN, Infinity, 1e15, '345', '1#x', undefined])('no link to a comment with the number %j', (note) => expect(noteLinkOf(mr, note as number)).toBeUndefined())

test('links in a text', () => {
  const at = (url: string) => targetOf(url, 'docs/change/proposal.md')
  expect(at('https://example.com/a')).toEqual({ kind: 'website', url: 'https://example.com/a' })
  expect(at('./specs/spec.md#why-not')).toEqual({ kind: 'file', path: 'docs/change/specs/spec.md', heading: 'why-not' })
  expect(at('../a%20b.md')).toEqual({ kind: 'file', path: 'docs/a b.md' })
  expect(at('/README.md')).toEqual({ kind: 'file', path: 'README.md' })
  expect(at('#why')).toEqual({ kind: 'heading', heading: 'why' })
  for (const bad of ['javascript:alert(1)', 'JavaScript:alert(1)', 'file:///etc/passwd', 'data:text/html,x', 'mailto:a@b.c', '../../../x', '%', '']) expect(at(bad)).toBeUndefined()
  expect(slugOf('Why, and why `not`?')).toBe('why-and-why-not')
})

test('Path between backticks: first from the top of the repository, then beside the text', () => {
  const at = (words: string) => pathsOf(words, 'docs/change/proposal.md')
  expect(at('docs/CONVENTIONS.md')).toEqual(['docs/CONVENTIONS.md', 'docs/change/docs/CONVENTIONS.md'])
  expect(at('design.md')).toEqual(['design.md', 'docs/change/design.md'])
  expect(at('./design.md')).toEqual(['docs/change/design.md'])
  expect(at('../a.md')).toEqual(['docs/a.md'])
  expect(at('/src/a.ts')).toEqual(['src/a.ts'])
  expect(at('a 100%.md')).toEqual(['a 100%.md', 'docs/change/a 100%.md'])
  for (const lines of ['src/a.ts:12', 'src/a.ts:12-14', 'src/a.ts:12:3', 'src/a.ts#L12']) expect(at(lines)[0]).toBe('src/a.ts')
  for (const bad of ['', '.', '/', 'a\nb', '../../../x', 'https://example.com/a.md', 'a//b', 'x'.repeat(400)]) expect(at(bad)).toEqual([])
})
