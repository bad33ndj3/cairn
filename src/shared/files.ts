import { lookup } from './table'
import type { ChangedFile } from './types'

/** A changed file as GitLab says it. Nobody checked it yet, so a field can be missing or hold something else. */
type GitLabFile = {
  old_path?: unknown
  new_path?: unknown
  diff?: unknown
  too_large?: unknown
  collapsed?: unknown
  new_file?: unknown
  deleted_file?: unknown
  renamed_file?: unknown
  generated_file?: unknown
  a_mode?: unknown
  b_mode?: unknown
}

/** Reads a changed file from the list of GitLab. */
export function toFile(d: GitLabFile): ChangedFile {
  const diff = typeof d.diff === 'string' ? d.diff : ''
  const tooLarge = d.too_large === true
  return {
    oldPath: String(d.old_path),
    newPath: String(d.new_path),
    kind: d.new_file ? 'new' : d.deleted_file ? 'deleted' : d.renamed_file ? 'renamed' : 'changed',
    tooLarge,
    noLines: tooLarge || (!diff && d.renamed_file === true && d.collapsed !== true),
    diff,
    // A new or deleted file has the mode 0 on one side.
    ...(!!d.a_mode && !!d.b_mode && d.a_mode !== d.b_mode && ![d.a_mode, d.b_mode].includes('0') && { modes: [String(d.a_mode), String(d.b_mode)] }),
    // Always there for a new file, so its absence says that an older cairn stored this.
    ...(d.new_file ? { mode: String(d.b_mode ?? '') } : {}),
    ...(d.generated_file === true && { generated: true }),
  }
}

/** The modes of git that make a file something else than a text to read. */
const special: Record<string, string> = { '120000': 'a link to another place', '100755': 'a program' }
/** What a new file is, when it is not a normal file. */
export const newAs = (file: ChangedFile) => (file.mode === undefined ? undefined : lookup(special, file.mode))

/** What the reader must know about the mode of this file. Undefined for a normal file. */
export function modeWords(file: ChangedFile): string | undefined {
  if (file.modes) {
    const [was, now] = file.modes
    const [before, after] = [lookup(special, was), lookup(special, now)]
    return `${after ? `Now ${after}, mode` : before ? `Not ${before} anymore, mode` : 'Another mode,'} ${was} to ${now}`
  }
  return newAs(file)?.replace(/^a/, 'A')
}

/** Does this version say the mode of its new files? One that an older cairn stored does not, and then cairn reads the list again. */
export const knowsModes = (files: ChangedFile[]) => files.every((f) => f.kind !== 'new' || f.mode !== undefined)
