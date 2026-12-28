// The theme, the text size, the file list and the layout of code. They live in local storage,
// so they are there before the first paint and after a restart.
import { useSyncExternalStore } from 'react'
import { textSizeOf, themeOf, type TextSize, type Theme } from '../shared/settings'

const listeners = new Set<() => void>()
const read = () => ({ theme: themeOf(localStorage.getItem('theme')), textSize: textSizeOf(localStorage.getItem('textSize')) })
let look = read()

/** Puts the stored look on <html>. An unknown stored value gives Black and Normal. */
export function applyLook() {
  look = read()
  document.documentElement.dataset.theme = look.theme
  document.documentElement.dataset.text = look.textSize
  window.cairn.windowColor(getComputedStyle(document.documentElement).getPropertyValue('--bg').trim())
  for (const listener of listeners) listener()
}

export function chooseTheme(theme: Theme) {
  localStorage.setItem('theme', theme)
  applyLook()
}

export function chooseTextSize(size: TextSize) {
  localStorage.setItem('textSize', size)
  applyLook()
}

/** The theme on the screen now. */
export const currentTheme = () => look.theme

export const useLook = () =>
  useSyncExternalStore((listener) => {
    listeners.add(listener)
    return () => void listeners.delete(listener)
  }, () => look)

export const wideWindow = matchMedia('(min-width: 1201px)')

/** A choice of the review, such as the file list. Without a stored one, the first value. */
export const stored = <T extends string>(key: string, values: readonly T[]): T => values.find((v) => v === localStorage.getItem(key)) ?? values[0]
const choiceListeners = new Set<(key: string) => void>()
export function chooseStored(key: string, value: string) {
  localStorage.setItem(key, value)
  for (const listener of choiceListeners) listener(key)
}
const subscribeChoices = (listener: (key: string) => void) => {
  choiceListeners.add(listener)
  return () => void choiceListeners.delete(listener)
}
export function useStored<T extends string>(key: string, values: readonly T[]) {
  const value = useSyncExternalStore(subscribeChoices, () => stored(key, values))
  return [value, (next: T) => chooseStored(key, next)] as const
}

/** The code on the screen of a narrow window. It keeps its own layout, which says nothing about a wide window. */
const narrowCode = new Set<(layout: 'split' | 'unified') => void>()
export function onNarrowLayout(listener: (layout: 'split' | 'unified') => void) {
  narrowCode.add(listener)
  return () => void narrowCode.delete(listener)
}
/** A narrow window without code on the screen has no layout to choose. */
export const canChooseLayout = () => wideWindow.matches || narrowCode.size > 0
/** As the button above a file: a narrow window stores nothing. */
export function chooseLayout(layout: 'split' | 'unified') {
  if (wideWindow.matches) return chooseStored('layout', layout)
  for (const listener of narrowCode) listener(layout)
}
