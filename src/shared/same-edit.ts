import { diffArrays } from 'diff'
import type { FileGroup } from './file-groups'
import { newAs } from './files'
import { pathOf } from './order'
import type { OrderedFile } from './reading-order'
import type { ChangedFile } from './types'
import { changedLines } from './viewed'

/** Two equal edits are read as two files. */
export const fewest = 3
/** An edit that looks like a larger one is probably a mistake or an exception. Up to this many files with it stay on their own. */
export const mostOdd = 9

/** Files of one step with the same edit. The page shows the first one, and it stands where the first one stands. */
export type SameEdit = {
  /** `moved`: these files only got another path. */
  kind: 'edit' | 'moved'
  first: string
  files: OrderedFile[]
  paths: string[]
  /** The changed lines, with their sign. Empty for `moved`. */
  lines: string[]
  /** The same edit, but the author gave the file its own reason or a high risk. The user opens these one by one. */
  apart: string[]
  /** Files of the same step with another edit. */
  differs: ChangedFile[]
  /** Files of the same step without a complete diff. cairn cannot say whether they are the same. */
  unknown: string[]
}
export type SameEdits = {
  /** The group that this file is in. */
  of(path: string): SameEdit | undefined
  /** This file is not in a group, but stands next to one. */
  beside(path: string): { word: 'differs' | 'not compared' | 'apart'; group: SameEdit } | undefined
}
export const noEdits: SameEdits = { of: () => undefined, beside: () => undefined }

const linesOf = (file: ChangedFile) => changedLines(file.diff).split('\n').filter(Boolean)

/** The same key means: the same removed and added lines, letter for letter, and the same thing done to the file. Without a complete diff there is none. */
export function editKey(file: ChangedFile): string | undefined {
  if (file.tooLarge) return
  // GitLab leaves the diff out when only the path changed, and also when it did not load it. Only the first has `noLines`.
  if (!file.diff) return file.kind === 'renamed' && file.noLines && !file.modes ? 'moved' : undefined
  const lines = changedLines(file.diff)
  return lines ? `${file.kind} ${file.modes?.join(' ') ?? newAs(file) ?? ''} ${lines}` : undefined
}

/** A line that says something. A bracket or an empty line stands in every edit. */
const telling = (line: string) => line[0] !== '\\' && /[\p{L}\p{N}]/u.test(line)
const share = (telling: Set<string>, file: ChangedFile) => telling.size > 0 && linesOf(file).some((line) => telling.has(line))

/** Finds the same edits inside each part of the file list. Work for once per version, never for each drawing. */
export function sameEdits(parts: FileGroup[]): SameEdits {
  const inside = new Map<string, SameEdit>()
  const beside = new Map<string, NonNullable<ReturnType<SameEdits['beside']>>>()
  for (const part of parts) {
    if (part.files.length < fewest) continue
    const keys = new Map(part.files.map((f) => [f, editKey(f.file)]))
    // A reason that every file of the group has is not a reason of its own.
    const sets = Map.groupBy(part.files.filter((f) => keys.get(f) && f.level !== 'high'), (f) => `${f.shared ? '' : JSON.stringify(f.reasons)} ${keys.get(f)}`)
    const groups: { group: SameEdit; key: string; telling: Set<string> }[] = []
    for (const files of [...sets.values()].filter((s) => s.length >= fewest).sort((a, b) => b.length - a.length)) {
      if (files.length <= mostOdd && groups.some((g) => share(g.telling, files[0].file))) continue
      const paths = files.map((f) => pathOf(f.file))
      const lines = linesOf(files[0].file)
      const group: SameEdit = { kind: lines.length ? 'edit' : 'moved', first: paths[0], files, paths, lines, apart: [], differs: [], unknown: [] }
      groups.push({ group, key: keys.get(files[0])!, telling: new Set(lines.filter(telling)) })
      for (const path of paths) inside.set(path, group)
    }
    if (!groups.length) continue
    // Only the author can say that files belong together. In a folder or a flat list, a file must look like the edit.
    const step = part.files.some((f) => f.heading && f.level)
    for (const f of part.files) {
      const path = pathOf(f.file)
      if (inside.has(path)) continue
      const key = keys.get(f)
      const same = groups.find((g) => g.key === key)
      if (same) {
        same.group.apart.push(path)
        beside.set(path, { word: 'apart', group: same.group })
        continue
      }
      const near = key && groups.find((g) => share(g.telling, f.file))
      if (!near && !step) continue
      const { group } = near || groups[0]
      if (key) group.differs.push(f.file)
      else group.unknown.push(path)
      beside.set(path, { word: key ? 'differs' : 'not compared', group })
    }
  }
  return { of: (path) => inside.get(path), beside: (path) => beside.get(path) }
}

/** One row of the file list. With `group`, it stands for all files of the group. */
export type ListRow = { entry: OrderedFile; group?: SameEdit; /** This file also counts in the row of its group. */ member?: boolean }

/**
 * The rows of one part of the list. A group is one row, and below it the files that `shown` keeps in sight, such as one with an open thread.
 * When a filter leaves out a part of a group, the files that fit stand on their own.
 */
export function listRows(files: OrderedFile[], edits: SameEdits, shown: (path: string) => boolean): ListRow[] {
  const there = new Set(files.map((f) => pathOf(f.file)))
  const whole = new Map<SameEdit, boolean>()
  return files.flatMap((entry): ListRow[] => {
    const path = pathOf(entry.file)
    const group = edits.of(path)
    if (!group) return [{ entry }]
    if (!whole.has(group)) whole.set(group, group.paths.every((p) => there.has(p)))
    if (!whole.get(group)) return [{ entry }]
    if (path !== group.first) return []
    return [{ entry, group }, ...group.files.filter((f) => shown(pathOf(f.file))).map((entry) => ({ entry, member: true }))]
  })
}

/** How many files these rows stand for. */
export const filesIn = (rows: ListRow[]) => rows.reduce((sum, r) => sum + (r.member ? 0 : r.group ? r.group.paths.length : 1), 0)

/** `here`: only in this file. Else it is a line of the group that this file does not have. */
export type OtherLine = { here: boolean; line: string }
export type Difference = {
  /** The files with this other edit. */
  files: ChangedFile[]
  /** What else is different: the file is new, deleted or renamed, or has another mode. */
  also?: string
  lines: OtherLine[]
  /** Not one line is the same. */
  another: boolean
}

const kinds = { new: 'The file is new.', deleted: 'The file is deleted.', renamed: 'The file is also moved.', changed: 'The file is not moved.' }

/** What is different in the files of the step that are not in the group. Files with the same other edit stand together. */
export function differences(group: SameEdit): Difference[] {
  const example = group.files[0].file
  const modes = example.modes?.join(' to ')
  return [...Map.groupBy(group.differs, (file) => editKey(file)!).values()].map((files) => {
    const [file] = files
    const own = linesOf(file)
    const parts = diffArrays(group.lines, own, { timeout: 1000 })
    const lines = parts?.flatMap((p) => (p.added || p.removed ? p.value.map((line) => ({ here: !!p.added, line })) : [])) ?? [...group.lines.map((line) => ({ here: false, line })), ...own.map((line) => ({ here: true, line }))]
    const mode = file.modes?.join(' to ')
    const also = [
      ...(file.kind === example.kind ? [] : [kinds[file.kind]]),
      ...(newAs(file) === newAs(example) ? [] : newAs(file) ? [`The file is ${newAs(file)}.`] : file.kind === 'new' ? [`The file is not ${newAs(example)}.`] : []),
      ...(mode === modes ? [] : [mode ? `The mode changed from ${mode}.` : 'The mode did not change.']),
    ].join(' ')
    return { files, ...(also && { also }), lines, another: group.lines.length > 0 && lines.length === group.lines.length + own.length }
  })
}
