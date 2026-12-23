import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { afterCheck, choose, isOn, projectChoices, storedProjects, textSizeOf, textSizes, themeOf, themes } from './settings'

const tokens = JSON.parse(readFileSync('design/tokens.json', 'utf8'))

describe('Choose a theme', () => {
  test('the themes are the ones of the token file, Black first', () => {
    expect(themes.map((t) => t.id)).toEqual(tokens.color.themes.map((t: { id: string }) => t.id))
    expect(themes.map((t) => t.name)).toEqual(tokens.color.themes.map((t: { name: string }) => t.name))
    expect(themes[0].id).toBe('oled')
  })
  test('a known stored id stays', () => {
    expect(themeOf('light')).toBe('light')
    expect(themeOf('lavender')).toBe('lavender')
    expect(themeOf('oled')).toBe('oled')
  })
  test('Unknown stored theme: the old dark, nothing, or rubbish gives Black', () => {
    for (const stored of ['dark', null, undefined, '', 'Light', 42, {}]) expect(themeOf(stored)).toBe('oled')
  })
})

describe('Text size', () => {
  test('the sizes are the ones of the token file, Normal first', () => {
    expect(textSizes.map((s) => s.id)).toEqual(tokens.textSize.sizes.map((s: { id: string }) => s.id))
    expect(tokens.textSize.sizes[0].scale).toBe(1)
  })
  test('Unknown stored text size gives Normal', () => {
    expect(textSizeOf('larger')).toBe('larger')
    for (const stored of ['huge', null, undefined, 2]) expect(textSizeOf(stored)).toBe('normal')
  })
})

describe('Projects', () => {
  const list = ['parcels/api', 'parcels/web', 'parcels/api', 'parcels/app']
  test('No list yet: nothing to choose', () => {
    expect(projectChoices(storedProjects(undefined))).toEqual([])
  })
  test('a check counts the open merge requests per project, by name', () => {
    expect(projectChoices(afterCheck(storedProjects(undefined), list))).toEqual([
      { name: 'parcels/api', open: 2, on: true },
      { name: 'parcels/app', open: 1, on: true },
      { name: 'parcels/web', open: 1, on: true },
    ])
  })
  test('Turn off a project: its merge requests leave the list, the others stay', () => {
    const off = choose(afterCheck(storedProjects(undefined), list), 'parcels/api', false)
    expect(list.filter((project) => isOn(off, project))).toEqual(['parcels/web', 'parcels/app'])
  })
  test('Turn it on again: the project stays known while it is off, also when the next check has none of it', () => {
    const off = choose(afterCheck(storedProjects(undefined), list), 'parcels/api', false)
    const later = afterCheck(off, ['parcels/web'])
    expect(projectChoices(later)).toEqual([
      { name: 'parcels/api', open: 0, on: false },
      { name: 'parcels/web', open: 1, on: true },
    ])
    expect(choose(later, 'parcels/api', true).off).toEqual([])
    expect(choose(choose(later, 'parcels/api', false), 'parcels/api', false).off).toEqual(['parcels/api'])
  })
  test('a broken stored value counts as nothing stored', () => {
    expect(storedProjects('x')).toEqual({ open: {}, off: [] })
    expect(storedProjects({ open: { a: -1, b: 2, c: 'x' }, off: ['a', 3, 'a'] })).toEqual({ open: { b: 2 }, off: ['a'] })
  })
})
