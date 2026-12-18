import { expect, test } from 'vitest'
import { readAnswer } from './answer'

test('reads what glab prints', () => {
  const answer = readAnswer(Buffer.from('HTTP/2.0 404 Not Found\nX-Next-Page: \nLink: <https://a:b>\n\n{"a":\n\n1}'))!
  expect([answer.status, answer.headers.get('link'), answer.headers.get('x-next-page'), answer.body.toString()]).toEqual([404, '<https://a:b>', '', '{"a":\n\n1}'])
  expect(readAnswer(Buffer.from('HTTP/1.1 200 OK\r\nA: b\r\n\r\nx\n\ny'))!.body.toString()).toBe('x\n\ny')
  expect(readAnswer(Buffer.from('ERROR: no such host'))).toBeUndefined()
})
