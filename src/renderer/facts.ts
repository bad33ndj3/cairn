// What the band and the status bar show. Every screen tells its own facts while it is on the screen.
import { useLayoutEffect, useRef, useSyncExternalStore } from 'react'
import type { Login, Problem } from '../shared/types'

/** The facts of the screen on top. Functions are called through the newest render of that screen. */
export type ScreenFacts = {
  /** The last time that GitLab answered a check. */
  checked?: string
  checking?: boolean
  /** The screen shows what this computer has. GitLab did not confirm it yet. */
  stored?: boolean
  problem?: Problem
  /** The check with the problem ran by itself. */
  background?: boolean
  refresh?(): void
  /** In a merge request. */
  review?: { name: string; title: string; back(): void; openInGitLab(): void }
  pending?: number
  /** The latest pipeline failed. Opens the pipelines in GitLab. */
  pipelineFailed?(): void
}

type Frame = ScreenFacts & { login?: Login }

let frame: Frame = {}
let login: Login | undefined
const listeners = new Set<() => void>()
const tell = (next: Frame) => {
  frame = next
  for (const listener of listeners) listener()
}
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

/** The login is the same on every screen. */
export function tellLogin(now: Login) {
  if (now === login) return
  login = now
  tell({ ...frame, login })
}

export const useFrame = () => useSyncExternalStore(subscribe, () => frame)

const same = (a: Record<string, unknown>, b: Record<string, unknown>) => {
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every((k) => Object.is(a[k], b[k]) || (typeof a[k] === 'function' && typeof b[k] === 'function'))
}

/**
 * Tells the facts of this screen while it is on the screen. A function in the facts stays the same object,
 * so a new render of the screen draws the bar again only when something it shows changed.
 */
export function useScreenFacts(facts: ScreenFacts) {
  const own = useRef(facts)
  own.current = facts
  const stable = useRef(new Map<string, (...args: never[]) => unknown>())
  const told = useRef<Record<string, unknown>>({})
  useLayoutEffect(() => {
    const next: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(facts)) {
      if (value === undefined) continue
      if (typeof value === 'function') {
        if (!stable.current.has(key)) stable.current.set(key, (...args) => (own.current[key as keyof ScreenFacts] as (...a: never[]) => unknown)?.(...args))
        next[key] = stable.current.get(key)
      } else if (key === 'review') {
        const r = value as NonNullable<ScreenFacts['review']>
        const before = told.current.review as ScreenFacts['review']
        next.review = before && before.name === r.name && before.title === r.title ? before : {
          name: r.name,
          title: r.title,
          back: () => own.current.review?.back(),
          openInGitLab: () => own.current.review?.openInGitLab(),
        }
      } else next[key] = value
    }
    if (same(next, told.current)) return
    told.current = next
    tell({ ...(next as ScreenFacts), login })
  })
  // A layout effect, so that it ends before the next screen tells its facts.
  useLayoutEffect(() => () => {
    told.current = {}
    tell({ login })
  }, [])
}
