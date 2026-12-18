import type { Problem, ProblemKind } from '../shared/types'

/** Something the user must know. Other errors are mistakes in cairn. */
export class ProblemError extends Error {
  constructor(public problem: Problem) {
    super(problem.message)
  }
}

export const fail = (kind: ProblemKind, message: string, host?: string): never => {
  throw new ProblemError({ kind, message, ...(host && { host }) })
}
