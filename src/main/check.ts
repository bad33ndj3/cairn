import type { Decision, Draft, HowToMerge, MrRef, Pin, Progress, ReadingPlace, Seen, Side, StoredTab, VersionId } from '../shared/types'
import { pinLimit } from '../shared/pin'

/** Checks everything that a screen sends. A screen shows text of others, so it is not trusted. */

const bad = (): never => {
  throw new Error('unexpected message')
}
export const text = (value: unknown, max = 4000): string => (typeof value === 'string' && value.length <= max ? value : bad())
const object = (value: unknown): Record<string, unknown> => (value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : bad())
const whole = (value: unknown, min = 0, max = 10_000_000): number => (Number.isInteger(value) && (value as number) >= min && (value as number) <= max ? (value as number) : bad())
export const yes = (value: unknown): boolean => (typeof value === 'boolean' ? value : bad())
export const side = (value: unknown): Side => (value === 'old' || value === 'new' ? value : bad())
export const id = (value: unknown): string => (/^[\w-]{1,80}$/.test(text(value)) ? (value as string) : bad())

export const count = (value: unknown): number => whole(value)
/** A number that GitLab gave, such as the id of a job. */
export const number = (value: unknown): number => whole(value, 1, Number.MAX_SAFE_INTEGER)
/** A place in a list, or nothing. */
export const maybeLine = (value: unknown): number | undefined => (value === undefined ? undefined : whole(value, 0, Number.MAX_SAFE_INTEGER))

/** A color of a theme. */
export const color = (value: unknown): string => (/^#([0-9a-f]{3}){1,2}$/i.test(text(value)) ? (value as string) : bad())

/** The words of a search. */
export const words = (value: unknown): string => text(value, 1000)

/** Files to mark at once. GitLab gives at most 3,000 for one merge request. */
export const files = (value: unknown): string[] => (Array.isArray(value) && value.length <= 5000 ? value.map((p) => text(p)) : bad())

/** Never more than fits on one page. */
export const paths = (value: unknown): string[] => (Array.isArray(value) && value.length <= 1000 ? value.map((p) => text(p, 1500)) : bad())

export function ref(value: unknown): MrRef {
  const { host, project, iid } = object(value)
  return { host: text(host, 300), project: text(project, 1000), iid: whole(iid, 1, 9_999_999_999) }
}

/** Nobody has this many tabs. A title is text of somebody else. */
export const tabs = (value: unknown): StoredTab[] =>
  Array.isArray(value) && value.length <= 1000 ? value.map((t) => ({ ref: ref(object(t).ref), title: text(object(t).title), at: whole(object(t).at) })) : bad()

export function version(value: unknown): VersionId {
  const { head, base } = object(value)
  return { head: id(head), base: id(base) }
}

export function draft(value: unknown): Draft {
  const d = object(value)
  const own = { id: id(d.id), text: text(d.text, 1_000_000), state: 'draft' as const }
  if (d.kind === 'general' || d.kind === 'summary') return { ...own, kind: d.kind }
  if (d.kind === 'reply') return { ...own, kind: 'reply', threadId: id(d.threadId) }
  if (d.kind !== 'thread') return bad()
  // 0 is the whole file.
  const start = whole(d.start)
  return { ...own, kind: 'thread', path: text(d.path), side: side(d.side), start, end: whole(d.end, start), head: id(d.head), ...(d.base !== undefined && { base: id(d.base) }), quote: text(d.quote ?? '', 1_000_000) }
}

export function howToMerge(value: unknown): HowToMerge {
  const h = object(value)
  return { target: text(h.target), squash: yes(h.squash), deleteBranch: yes(h.deleteBranch), whenReady: yes(h.whenReady) }
}

export const decision = (value: unknown): Decision => (value === 'comment' || value === 'approve' || value === 'request' ? value : bad())
export const seen = (value: unknown): Seen[] =>
  Array.isArray(value) && value.length <= 1000 ? value.map((v) => ({ id: id(object(v).id), text: text(object(v).text, 1_000_000) })) : bad()

const pixels = (value: unknown): number => (Number.isFinite(value) ? (value as number) : bad())

function place(value: unknown): ReadingPlace {
  const p = object(value)
  return { path: text(p.path), side: side(p.side), startLine: whole(p.startLine), endLine: whole(p.endLine), textOffset: whole(p.textOffset), quote: text(p.quote, 200), top: pixels(p.top), ...(p.near !== undefined && { near: whole(p.near) }) }
}

function pin(value: unknown): Pin {
  const p = object(value)
  const under = p.under === undefined ? undefined : object(p.under)
  if (p.kind !== 'section' && p.kind !== 'blocks' && p.kind !== 'sentences') return bad()
  if (!Array.isArray(p.parts) || p.parts.length > pinLimit) return bad()
  const parts = p.parts.map((part) => text(part, pinLimit))
  text(parts.join(''), pinLimit)
  return {
    path: text(p.path), head: id(p.head), kind: p.kind, parts, start: whole(p.start), end: whole(p.end),
    ...(under && { under: { text: text(under.text), line: whole(under.line) } }), ...(p.unchanged !== undefined && { unchanged: id(p.unchanged) }), ...(p.folded !== undefined && { folded: yes(p.folded) }),
  }
}

function talk(value: unknown): Progress['talk'] {
  const t = object(value)
  const at = t.talk === undefined ? undefined : object(t.talk)
  return { scroll: pixels(t.scroll), ...(at && { talk: { thread: text(at.thread), top: pixels(at.top) } }) }
}

export function progress(value: unknown): Progress {
  const p = object(value)
  const places = Object.entries(object(p.places)).slice(0, 5000)
  return { ...(p.path !== undefined && { path: text(p.path) }), ...(p.together !== undefined && { together: yes(p.together) }), ...(p.unchanged !== undefined && { unchanged: yes(p.unchanged) }), ...(p.last !== undefined && { last: text(p.last) }), places: Object.fromEntries(places.map(([k, v]) => [text(k), place(v)])), ...(p.talk !== undefined && { talk: talk(p.talk) }), ...(p.pin !== undefined && { pin: pin(p.pin) }) }
}

/** Only links to websites open, and only in the browser. */
export function website(value: unknown): string {
  const url = new URL(text(value, 8000))
  return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : bad()
}
