import { processFile, type FileDiffMetadata } from '@pierre/diffs'

export type DiffInput = { patch: string; name: string; before: string; after: string; cacheKey: string }
/** What the library needs of a diff. */
export const readDiff = ({ patch, name, before, after, cacheKey }: DiffInput): FileDiffMetadata =>
  processFile(patch, {
    cacheKey,
    // Without this the library changes the order of changed lines, so it differs from GitLab.
    disableLineMatching: true,
    oldFile: { name, contents: before },
    newFile: { name, contents: after },
  })!
