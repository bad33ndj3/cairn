import { expect, test } from 'vitest'
import { progress } from './check'

test('the place in the conversation goes through, and an older place without it too', () => {
  const places = {}
  expect(progress({ places })).toEqual({ places })
  expect(progress({ places, talk: { scroll: 10.5 } })).toEqual({ places, talk: { scroll: 10.5 } })
  const talk = { scroll: 900, talk: { thread: 'a1', top: -12.25 } }
  expect(progress({ places, talk })).toEqual({ places, talk })
  for (const wrong of [{}, { scroll: 'far' }, { scroll: NaN }, { scroll: 1, talk: { thread: 7, top: 0 } }, { scroll: 1, talk: { thread: 'a1' } }]) expect(() => progress({ places, talk: wrong })).toThrow('unexpected message')
})
