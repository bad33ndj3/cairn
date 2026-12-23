import type { ChangedFile } from './types'

/** Reads a changed file from the list of GitLab. */
export function toFile(d: any): ChangedFile {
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
    ...(d.a_mode && d.b_mode && d.a_mode !== d.b_mode && ![d.a_mode, d.b_mode].includes('0') && { modes: [String(d.a_mode), String(d.b_mode)] }),
    ...(d.generated_file === true && { generated: true }),
  }
}
