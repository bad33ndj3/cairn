import { expect, test } from 'vitest'
import { longText } from '../../tests/rule-load'
import { commentBody, fileCommentBody, holdsQuote, quoteLine, readMarker, withoutCommands } from './body'

test('a quote is one line of plain words', () => {
  expect(quoteLine('The `key`\n is *new* <img>')).toBe('> The \\`key\\` is \\*new\\* \\<img\\>')
  expect(quoteLine('x'.repeat(400))).toHaveLength(302)
})
test('a comment never runs a command of GitLab', () => {
  expect(withoutCommands('/merge\n  /close now\na /close\n/api/v1 is wrong\n/ 2')).toBe('\\/merge\n  \\/close now\na /close\n\\/api/v1 is wrong\n/ 2')
  expect(withoutCommands('```\n/close\n```\n/close')).toBe('```\n/close\n```\n\\/close')
  expect(withoutCommands('```\n/close')).toBe('```\n\\/close')
  expect(withoutCommands('```\n/a\n```\n```\n/b')).toBe('```\n/a\n```\n```\n\\/b')
  expect(withoutCommands(`${longText().fences}/close`).endsWith('\n\\/close')).toBe(true)
})
test('body', () => {
  expect(commentBody(' Why? \n')).toBe('Why?')
  expect(commentBody('Why?', 'at most 8')).toBe('> at most 8\n\nWhy?')
})
test('the marker goes out and comes back', () => {
  const body = fileCommentBody('Why?', 'docs/a`b.md', 101, 103, 'some *words*')
  expect(body).toBe('<!-- cairn:lines 101-103 -->\n`docs/a b.md:101-103`\n\n> some \\*words\\*\n\nWhy?')
  expect(readMarker(body)).toEqual({ start: 101, end: 103, quote: 'some *words*', rest: '> some \\*words\\*\n\nWhy?' })
  expect(readMarker(fileCommentBody('a', 'b.md', 7, 7, 'q'))).toMatchObject({ start: 7, end: 7 })
})
test.each([
  'text\n<!-- cairn:lines 1-2 -->',
  '<!-- cairn:lines 0-2 -->',
  '<!-- cairn:lines 5-2 -->',
  '<!-- cairn:lines 1-99999999999 -->',
  '<!-- cairn:lines 1-2 --> x',
  '<!-- cairn:lines -1 -->',
  '<!-- cairn:lines 1e3 -->',
])('refuses the marker in %j', (body) => expect(readMarker(body)).toBeUndefined())
test('the quote is found in the source', () => {
  expect(holdsQuote('The **system** SHALL `try` 8\n  times.', 'system SHALL try 8 times')).toBe(true)
  expect(holdsQuote('Other text', 'system SHALL')).toBe(false)
  expect(holdsQuote('Other text', '')).toBe(false)
})
