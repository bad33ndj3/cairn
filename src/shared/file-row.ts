import { cutMiddle } from './header'
import { shortName } from './order'
import type { Level, Reason } from './reading-order'

/** A file name longer than this is cut in the middle. */
export const nameLength = 30
/** A folder longer than this is cut at the start, so the part next to the file shows. */
export const folderLength = 34

/** One state per stone: the open file wins, then viewed, then skip, then high. `same`: viewed on the page of its group, not opened. */
export type Stone = 'current' | 'viewed' | 'same' | 'skip' | 'high' | 'plain'

export type FileRow = {
  name: string
  /** The first reason, or the folder when there is none. */
  second: { kind: 'why' | 'folder'; text: string }
  stone: Stone
  /** Only high and skip have a word in the row. */
  risk?: 'high' | 'skip'
  /** The full path, then every reason on its own line. */
  tip: string
}

/** Cuts the start of a text, so its end shows. */
export function cutStart(text: string, max = folderLength): string {
  if (text.length <= max) return text
  return `…${text.slice(text.length - (max - 1))}`
}

export function fileRow({ path, level, reasons, viewed, same, current }: {
  path: string
  level?: Level
  reasons: Reason[]
  viewed: boolean
  same?: boolean
  current: boolean
}): FileRow {
  const { name, folder } = shortName(path)
  const reason = reasons[0]?.text
  const stone: Stone = current ? 'current' : viewed ? (same ? 'same' : 'viewed') : level === 'skip' ? 'skip' : level === 'high' ? 'high' : 'plain'
  return {
    name: cutMiddle(name, nameLength),
    second: reason ? { kind: 'why', text: reason } : { kind: 'folder', text: cutStart(folder || 'repository root') },
    stone,
    risk: level === 'high' || level === 'skip' ? level : undefined,
    tip: [path, ...reasons.map((r) => r.text)].join('\n'),
  }
}

/** The line to a stone has the accent colour when this file and the one before it are viewed. */
export const walked = (viewed: boolean[], at: number) => viewed[at] && (at === 0 || viewed[at - 1])
