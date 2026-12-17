import { expect, test } from 'vitest'
import { linkOf, parseLink } from './link'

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
