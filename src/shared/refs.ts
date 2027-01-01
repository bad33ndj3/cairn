import type { Side, VersionId } from './types'

// Is this the same version of a merge request? The head commit alone is not enough:
// after another target branch it is the same, and the changes are others.

/** A draft or a place can lack a part. */
type Parts = { head?: string; base?: string }

export const sameRefs = (a: Parts, b: Parts) => a.head === b.head && a.base === b.base

/**
 * A line of old text, from before the merge request went to another target branch. A new line stays the same then, so only the old side needs its base.
 * A place that an older cairn stored can be without a base. Then the head has to do.
 */
export const onOtherOldText = (at: Parts & { side?: Side }, now: VersionId) => at.side === 'old' && at.head === now.head && !!at.base && at.base !== now.base

/** One text for one version, for a key. */
export const nameOf = ({ head, base }: VersionId) => `${head} ${base}`
