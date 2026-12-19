import { describe, expect, test } from 'vitest'
import { rank } from './rank'

const names = (items: string[], words: string) => rank(items, words, (n) => n)

describe('rank names', () => {
  test('every word must stand in the name, in any order and case', () => {
    expect(names(['src/send.ts', 'src/receive.ts', 'docs/send.md'], 'send ts')).toEqual(['src/send.ts'])
    expect(names(['src/send.ts'], 'TS SEND')).toEqual(['src/send.ts'])
    expect(names(['Next thread', 'Next change'], 'next th')).toEqual(['Next thread'])
  })
  test('a word at the start of a name or a path part comes first', () => {
    expect(names(['src/resend.ts', 'src/send.ts'], 'send')).toEqual(['src/send.ts', 'src/resend.ts'])
    expect(names(['Show the old text', 'Old text'], 'old')).toEqual(['Old text', 'Show the old text'])
  })
  test('then a shorter name, then the order as it was', () => {
    expect(names(['src/long/send.ts', 'src/send.ts', 'lib/send.ts'], 'send')).toEqual(['src/send.ts', 'lib/send.ts', 'src/long/send.ts'])
  })
  test('a number of a merge request', () => {
    expect(names(['Send parcels !42 parcels/api', 'Other !142 parcels/web'], '!42')).toEqual(['Send parcels !42 parcels/api'])
    expect(names(['Send parcels !42 parcels/api', 'Other !142 parcels/web'], '42')).toEqual(['Send parcels !42 parcels/api', 'Other !142 parcels/web'])
  })
  test('no words: everything, in the same order', () => {
    expect(names(['b', 'a'], '  ')).toEqual(['b', 'a'])
  })
  test('speed: 200 files and 50 merge requests, after every key of a fast typist', () => {
    const files = Array.from({ length: 200 }, (_, i) => `src/parts/part-${i}/send-${i}.ts`)
    const recent = Array.from({ length: 50 }, (_, i) => `Send parcels again, take ${i} !${i + 1} gitlab.com/parcels/api-${i}`)
    const typed = 'send part 17'
    const start = performance.now()
    for (let n = 1; n <= typed.length; n++) {
      rank(files, typed.slice(0, n), (f) => f)
      rank(recent, typed.slice(0, n), (r) => r)
    }
    const each = (performance.now() - start) / typed.length
    console.log(`rank, 200 files and 50 merge requests: ${each.toFixed(2)} ms a key`)
    expect(each).toBeLessThan(10)
  })
})
