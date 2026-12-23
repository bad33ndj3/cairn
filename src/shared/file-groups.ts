import { isOpenSpec, pathOf } from './order'
import type { OrderedFile } from './reading-order'

export const largeReviewThreshold = 20
export type FileGroup = { key: string; name: string; reason?: string; files: OrderedFile[]; fold?: boolean }

/** Preserve v1's flat trail. Only a review without an author order falls back to folders. */
export function fileGroups(files: OrderedFile[], explained: boolean, large: boolean): FileGroup[] {
  if (explained) {
    const listed = files.filter((f) => f.level)
    const groups = Array.from(Map.groupBy(listed, (f) => f.heading), ([heading, entries]) => heading
      ? { key: `step-${heading.number}`, name: `${heading.number}. ${heading.name}`, reason: heading.reason, files: entries, fold: true }
      : { key: 'flat', name: 'Reading order', files: entries })
    return [...groups, { key: 'rest', name: 'Not in the reading order, not explained', files: files.filter((f) => !f.level) }]
  }
  if (large) {
    const folders = Map.groupBy(files, (f) => {
      const path = pathOf(f.file)
      return path.slice(0, path.lastIndexOf('/') + 1)
    })
    return Array.from(folders, ([key, files]) => ({ key, files, name: key.slice(0, -1) || 'repository root', fold: true }))
  }
  return [
    { key: 'spec', name: 'OpenSpec', files: files.filter((f) => isOpenSpec(f.file)) },
    { key: 'other', name: 'Other files', files: files.filter((f) => !isOpenSpec(f.file)) },
  ]
}

/** The individually explained files and high risks stay visible. A folder starts with four. */
export function visibleCount(group: FileGroup, current?: string) {
  const files = group.files
  const last = files.findLastIndex((f) => (group.reason && !f.shared) || f.level === 'high' || pathOf(f.file) === current)
  return Math.max(group.reason && files.some((f) => !f.shared) ? 0 : 4, last + 1)
}
