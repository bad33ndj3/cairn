/** When cairn looks for news, and how the news lands. GitLab cannot tell cairn that something changed, so cairn asks. */
import { lookup } from './table'
import type { Problem } from './types'

/** Between two looks, while the window can be seen. */
export const every = 30_000
/** Going away and coming back a few times is not a reason to ask again and again. */
const gap = 5_000
const longest = 5 * 60_000
/** GitLab can ask for more patience than cairn has by itself, but a mistake in that number must not stop cairn for a day. */
const longestAsked = 60 * 60_000

/** How long to wait after this many failed looks in a row. */
export const pauseAfter = (fails: number) => Math.min(every * 2 ** fails, longest)

/**
 * Calls `look` again and again while the window can be seen. One look at a time.
 * `look` gives the problem, when there was one. Then the next look comes later, and never before GitLab wants it.
 */
export function createWatch(look: () => Promise<Problem | undefined>, visible: () => boolean) {
  let timer: ReturnType<typeof setTimeout> | undefined
  let last = Date.now()
  let fails = 0
  let until = 0
  let running = false
  let over = false
  const plan = (wait: number) => {
    clearTimeout(timer)
    if (!over && !running && visible()) timer = setTimeout(go, Math.max(0, wait, until - Date.now()))
  }
  /** Also for a look that the user asked for. */
  const done = (problem?: Problem) => {
    last = Date.now()
    fails = problem ? fails + 1 : 0
    until = problem?.wait ? last + Math.min(problem.wait * 1000, longestAsked) : 0
    plan(pauseAfter(fails))
  }
  async function go() {
    if (!visible()) return
    running = true
    const problem = await look().catch((): Problem => ({ kind: 'other', message: 'cairn could not look.' }))
    running = false
    done(problem)
  }
  plan(every)
  return {
    done,
    /** The window comes back or goes away, or there is a connection again. */
    wake: () => plan(last + gap - Date.now()),
    stop() {
      over = true
      clearTimeout(timer)
    },
  }
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/**
 * The new value, made of the old parts where nothing changed. A part that is the same object is not drawn again,
 * so the focus and the chosen text stay, and nothing is asked twice.
 */
export function carry<T>(before: T, after: T): T
export function carry(before: unknown, after: unknown): unknown {
  if (Object.is(before, after)) return before
  if (Array.isArray(before) && Array.isArray(after)) {
    const byId = new Map(before.filter((b) => isObject(b) && 'id' in b).map((b) => [b.id, b]))
    const next = after.map((a, i) => carry(isObject(a) && 'id' in a ? byId.get(a.id) : before[i], a))
    return next.length === before.length && next.every((n, i) => n === before[i]) ? before : next
  }
  if (!isObject(before) || !isObject(after)) return after
  const next = Object.fromEntries(Object.entries(after).map(([k, v]) => [k, carry(lookup(before, k), v)]))
  const names = Object.keys(next)
  return names.length === Object.keys(before).length && names.every((k) => Object.hasOwn(before, k) && next[k] === before[k]) ? before : next
}

/** The new list, where everything that was there before keeps its number. Only when something is gone, the last one takes its place. */
export function keepOrder(before: string[], now: string[]): string[] {
  const left = new Set(now)
  const next: (string | undefined)[] = before.map((key) => (left.delete(key) ? key : undefined))
  for (const key of left) {
    const hole = next.indexOf(undefined)
    if (hole < 0) next.push(key)
    else next[hole] = key
  }
  for (let hole = next.indexOf(undefined); hole >= 0; hole = next.indexOf(undefined)) {
    const last = next.pop()
    if (hole < next.length) next[hole] = last
  }
  return next as string[]
}
