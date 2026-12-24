// The theme and the text size of this window. They live in local storage, as the layout and file list of the review do,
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
