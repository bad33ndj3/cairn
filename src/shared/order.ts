import type { ChangedFile } from './types'

export const pathOf = (file: Pick<ChangedFile, 'oldPath' | 'newPath' | 'kind'>) => (file.kind === 'deleted' ? file.oldPath : file.newPath)
export const isMarkdown = (path: string) => /\.(md|markdown)$/i.test(path)

const steps = [/^proposal\.md$/, /^specs\//, /^design\.md$/, /^tasks\.md$/]

/** Where a file stands: its group, the change it belongs to, and its step in that change. */
function rank(file: ChangedFile): [number, string, number, string] {
  const path = pathOf(file)
  const at = `/${path}`.indexOf('/openspec/')
  if (at < 0) return [2, '', 0, path]
  const [kind, ...rest] = path.slice(at + 'openspec/'.length).split('/')
  if (kind === 'specs') return [0, '', 0, path]
  if (kind !== 'changes' || rest.length < 2) return [2, '', 0, path]
  const archived = rest[0] === 'archive'
  // A change that goes to the archive only moves. There is nothing new to read.
  if (archived && file.kind === 'renamed' && !file.diff && !file.tooLarge && file.noLines) return [3, '', 0, path]
  const inside = rest.slice(archived ? 2 : 1).join('/')
  const step = steps.findIndex((s) => s.test(inside))
  return [1, path.slice(0, path.length - inside.length), step < 0 ? steps.length : step, path]
}

const compare = (a: string | number, b: string | number) => (a < b ? -1 : a > b ? 1 : 0)

export const isOpenSpec = (file: ChangedFile) => rank(file)[0] < 2

/** OpenSpec first (current specs, then each change: proposal, specs, design, tasks), then the rest by path. */
export function orderFiles<T extends ChangedFile>(files: T[]): T[] {
  const ranks = new Map(files.map((file) => [file, rank(file)]))
  return [...files].sort((a, b) => {
    const [x, y] = [ranks.get(a)!, ranks.get(b)!]
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return compare(x[i], y[i])
    return 0
  })
}

/** A short name that tells files with the same name apart. */
export function shortName(path: string) {
  const parts = path.split('/')
  const name = parts.pop()!
  const take = /^(spec|readme|index)\.(md|markdown)$/i.test(name) && parts.length ? `${parts.pop()}/${name}` : name
  return { name: take, folder: parts.join('/') }
}
