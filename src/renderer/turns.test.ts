import { expect, test } from 'vitest'
import { createTurns } from './turns'

function setup() {
  const begun: string[] = []
  const answer: Record<string, () => void> = {}
  const turns = createTurns(2)
  const ask = (name: string, now?: boolean) => turns(() => (begun.push(name), new Promise<void>((done) => (answer[name] = done))), now)
  const answered = async (name: string) => {
    answer[name]()
    await new Promise((done) => setImmediate(done))
  }
  return { begun, ask, answered }
}

test('two at a time, in the order of the page', async () => {
  const { begun, ask, answered } = setup()
  for (const name of ['a', 'b', 'c', 'd']) ask(name)
  expect(begun).toEqual(['a', 'b'])
  await answered('b')
  expect(begun).toEqual(['a', 'b', 'c'])
  await answered('a')
  expect(begun).toEqual(['a', 'b', 'c', 'd'])
})
test('a page that goes away: its cards do not ask anymore, and the next page does not wait for them', async () => {
  const { begun, ask, answered } = setup()
  const leave = ['a', 'b', 'c', 'd'].map((name) => ask(name))
  for (const go of leave) go()
  for (const name of ['e', 'f', 'g']) ask(name)
  await new Promise((done) => setImmediate(done))
  expect(begun).toEqual(['a', 'b', 'e', 'f'])
  await answered('a')
  // An answer for the page before gives nobody a turn.
  expect(begun).not.toContain('g')
  await answered('e')
  expect(begun.at(-1)).toBe('g')
})
test('a card that the user opens does not wait', () => {
  const { begun, ask } = setup()
  for (const name of ['a', 'b', 'c']) ask(name)
  ask('d', true)
  expect(begun).toEqual(['a', 'b', 'd'])
})
