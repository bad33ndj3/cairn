import type { ChangedFile } from './types'

export const pathOf = (file: ChangedFile) => (file.kind === 'deleted' ? file.oldPath : file.newPath)
export const isMarkdown = (path: string) => /\.(md|markdown)$/i.test(path)

const change = /^(.*?openspec\/changes\/(?:archive\/)?[^/]+)\/(.+)$/

/** Where a file stands: the change it belongs to, and its step in that change. */
function rank(path: string): [number, string, number, string] {
  if (!isMarkdown(path)) return [2, '', 0, path]
  const match = change.exec(path)
  if (!match) return [1, '', 0, path]
  const rest = match[2]
  const step = rest === 'proposal.md' ? 0 : rest.startsWith('specs/') ? 1 : rest === 'design.md' ? 2 : rest === 'tasks.md' ? 3 : -1
  return step < 0 ? [1, '', 0, path] : [0, match[1], step, path]
}

const compare = (a: string | number, b: string | number) => (a < b ? -1 : a > b ? 1 : 0)

/** OpenSpec first (proposal, specs, design, tasks), then other Markdown, then code. */
export function orderFiles<T extends ChangedFile>(files: T[]): T[] {
  const ranks = new Map(files.map((file) => [file, rank(pathOf(file))]))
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
