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
const choiceListeners = new Set<(key: string, value: string) => void>()
export function chooseStored(key: string, value: string) {
  localStorage.setItem(key, value)
  for (const listener of choiceListeners) listener(key, value)
}
/** Every new choice, wherever it was made. Returns how to stop. */
export function onStored(key: string, listener: (value: string) => void) {
  const own = (made: string, value: string) => void (made === key && listener(value))
  choiceListeners.add(own)
  return () => void choiceListeners.delete(own)
}
export function useStored<T extends string>(key: string, values: readonly T[]) {
  const value = useSyncExternalStore((listener) => onStored(key, listener), () => stored(key, values))
  return [value, (next: T) => chooseStored(key, next)] as const
}
