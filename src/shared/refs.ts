import type { VersionId } from './types'

// Is this the same version of a merge request? The head commit alone is not enough:
// after another target branch it is the same, and the changes are others.

/** A draft or a place can lack a part. */
type Parts = { head?: string; base?: string }

export const sameRefs = (a: Parts, b: Parts) => a.head === b.head && a.base === b.base

/** One text for one version, for a key. */
export const nameOf = ({ head, base }: VersionId) => `${head} ${base}`
