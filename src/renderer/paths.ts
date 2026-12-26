import { lookup } from '../shared/table'
import type { AccountCalls, MrRef, Result, VersionId } from '../shared/types'

type Kind = 'file' | 'folder'
type Answer = Awaited<ReturnType<AccountCalls['find']>> extends Result<infer T> ? Result<T> : never

/** Gives the first of these paths that exists. It fails when nobody can tell. */
export type Find = (paths: string[]) => Promise<{ path: string; kind: Kind } | undefined>

/** All questions of one page go in one message, and every path is asked once for each version. */
export function createFind(cairn: Pick<AccountCalls, 'find'>, ref: MrRef, now: () => VersionId): Find {
  const known = new Map<string, Promise<Kind | undefined>>()
  let next: { head: string; paths: string[]; answer: Promise<Answer> } | undefined
  const kindOf = async (path: string) => {
    const at = now()
    if (next?.head !== at.head || next.paths.length >= 1000) {
      const own: typeof next = { head: at.head, paths: [], answer: new Promise((done) => setTimeout(done)).then(() => {
        if (next === own) next = undefined
        return cairn.find(ref, at, own!.paths)
      }) }
      next = own
    }
    next.paths.push(path)
    const answer = await next.answer
    if (answer.ok) return lookup(answer.value, path)
    known.delete(`${at.head} ${path}`)
    throw new Error(answer.problem.message)
  }
  return async (paths) => {
    const kinds = await Promise.all(paths.map((path) => {
      const key = `${now().head} ${path}`
      if (!known.has(key)) known.set(key, kindOf(path))
      return known.get(key)!
    }))
    const i = kinds.findIndex(Boolean)
    return i < 0 ? undefined : { path: paths[i], kind: kinds[i]! }
  }
}
