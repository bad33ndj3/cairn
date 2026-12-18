import { pathOf } from './order'
import type { ChangedFile } from './types'

/**
 * The file tree: the changed files inside their folders. It is built from the files in the reading order,
 * so each file keeps its entry, with its number. A renamed file stands at its new path, a deleted one at its old path.
 */
export type TreeFile<T> = { kind: 'file'; path: string; name: string; entry: T }
export type TreeFolder<T> = { kind: 'folder'; path: string; name: string; children: TreeNode<T>[] }
export type TreeNode<T> = TreeFile<T> | TreeFolder<T>

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'en')

/** Folders before files, both sorted by name. A folder with only one subfolder and no files becomes one row with it. */
export function buildTree<T extends { file: ChangedFile }>(entries: T[]): TreeNode<T>[] {
  const top: TreeFolder<T> = { kind: 'folder', path: '', name: '', children: [] }
  for (const entry of entries) {
    const path = pathOf(entry.file)
    const parts = path.split('/')
    let folder = top
    for (const part of parts.slice(0, -1)) {
      const at = folder.path ? `${folder.path}/${part}` : part
      let next = folder.children.find((c): c is TreeFolder<T> => c.kind === 'folder' && c.path === at)
      if (!next) folder.children.push((next = { kind: 'folder', path: at, name: part, children: [] }))
      folder = next
    }
    folder.children.push({ kind: 'file', path, name: parts[parts.length - 1], entry })
  }
  return tidy(top).children
}

function tidy<T>(folder: TreeFolder<T>): TreeFolder<T> {
  const children = folder.children.map((c) => (c.kind === 'folder' ? tidy(c) : c))
  const folders = children.filter((c) => c.kind === 'folder').sort(byName)
  const files = children.filter((c) => c.kind === 'file').sort(byName)
  const only = folders.length === 1 && !files.length && folder.path ? folders[0] : undefined
  if (only) return { ...only, name: `${folder.name}/${only.name}` }
  return { ...folder, children: [...folders, ...files] }
}

/** The folders that hold this path, from the top down. */
export function foldersOf(path: string): string[] {
  const parts = path.split('/').slice(0, -1)
  return parts.map((_, i) => parts.slice(0, i + 1).join('/'))
}

/** A row on the screen: a file, or a folder that is open or closed. Files inside a closed folder have no row. */
export type TreeRow<T> = { node: TreeNode<T>; level: number; parent?: TreeFolder<T>; open?: boolean }

export function visibleRows<T>(nodes: TreeNode<T>[], isOpen: (folder: string) => boolean, level = 1, parent?: TreeFolder<T>): TreeRow<T>[] {
  return nodes.flatMap((node) => {
    if (node.kind === 'file') return [{ node, level, parent }]
    const open = isOpen(node.path)
    return [{ node, level, parent, open }, ...(open ? visibleRows(node.children, isOpen, level + 1, node) : [])]
  })
}
