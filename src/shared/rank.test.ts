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
  test('a word in the name stands above one that is only behind it', () => {
    const all = [['Two labels !15', 'parcels/api'], ['Send failed parcels again !12', 'parcels/api'], ['Round the price !16', 'shop/web']]
    const found = (words: string) => rank(all, words, ([name]) => name, ([, behind]) => behind).map(([name]) => name)
    expect(found('parcel')).toEqual(['Send failed parcels again !12', 'Two labels !15'])
    expect(found('api 15')).toEqual(['Two labels !15'])
    expect(found('')).toHaveLength(3)
  })
  test('no words: everything, in the same order', () => {
    expect(names(['b', 'a'], '  ')).toEqual(['b', 'a'])
  })
})
