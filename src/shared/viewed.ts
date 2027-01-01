import { pathOf } from './order'
import { sameRefs } from './refs'
import { lookup } from './table'
import type { ChangedFile, Mark, Marks, Refs } from './types'

/**
 * The added and removed lines of a diff, without where they stand. A rebase keeps them the same.
 * Empty when the diff has no lines, such as for a picture or a file that is too large.
 */
export function changedLines(diff: string): string {
  const lines = diff.split('\n')
  const first = lines.findIndex((line) => line.startsWith('@@'))
  return first < 0 ? '' : lines.slice(first).filter((line) => line[0] === '+' || line[0] === '-' || line[0] === '\\').join('\n')
}

export type ViewState = 'viewed' | 'changed' | undefined

/** A mark counts for the version it was made on, and for every version where the file has the same changes. */
export function viewState(mark: Mark | undefined, file: Pick<ChangedFile, 'print' | 'mode'>, refs: Refs): ViewState {
  if (!mark) return
  if (sameRefs(mark, refs)) return 'viewed'
  // Without a mode on one side, nobody knows that it changed.
  const otherMode = mark.mode !== undefined && file.mode !== undefined && mark.mode !== file.mode
  return mark.print && mark.print === file.print && !otherMode ? 'viewed' : 'changed'
}

/** How many files of this version count as viewed. */
export const countViewed = (marks: Marks, files: Pick<ChangedFile, 'oldPath' | 'newPath' | 'kind' | 'print' | 'mode'>[], refs: Refs) => files.filter((f) => viewState(lookup(marks, pathOf(f)), f, refs) === 'viewed').length

/** The next file that is not viewed, and after the last one the first that was left. */
export function nextUnread(paths: string[], viewed: (path: string) => boolean, current?: string): string | undefined {
  const at = current === undefined ? -1 : paths.indexOf(current)
  return [...paths.slice(at + 1), ...paths.slice(0, Math.max(at, 0))].find((path) => !viewed(path))
}

/** The same marks, with another value for these paths. Without a value, the mark goes. */
export const withMarks = (marks: Marks, paths: string[], value: (path: string) => Mark | undefined): Marks => {
  const next = new Map(Object.entries(marks))
  for (const path of paths) {
    const mark = value(path)
    if (mark) next.set(path, mark)
    else next.delete(path)
  }
  return Object.fromEntries(next)
}
