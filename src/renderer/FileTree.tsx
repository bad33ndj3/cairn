import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { pathOf } from '../shared/order'
import type { OrderedFile } from '../shared/reading-order'
import { allViewed, buildTree, folderCounts, visibleRows, type About, type TreeNode } from '../shared/tree'

export const Tick = () => <svg viewBox="0 0 16 16" aria-hidden><path d="M3 8.5 6.5 12 13 4.5" /></svg>

export const Count = ({ n }: { n: number }) => (
  <span className="count" title={`${n} open ${n === 1 ? 'thread' : 'threads'}`}>
    <svg viewBox="0 0 16 16" aria-hidden><path d="M2.5 3h11v8h-6l-3 2.5V11h-2z" /></svg>
    <span className="unseen">Open threads: </span>{n}
  </span>
)

const Chevron = () => <svg className="chevron" viewBox="0 0 16 16" aria-hidden><path d="M6 3.5 10.5 8 6 12.5" /></svg>

/**
 * The changed files inside their folders, as in the tree view pattern of WAI-ARIA.
 * The tree is one stop for Tab. The arrows move inside it, and never reach the page.
 */
export function FileTree({ entries, current, visit, about, complete, isOpen, onFolder, onOpen, file, viewed }: {
  /** The files in view, in the reading order. */
  entries: OrderedFile[]
  /** The path of the open file. */
  current?: string
  /** Goes up each time a file opens, also the same one again. */
  visit: number
  about: About
  /** GitLab gave every file. */
  complete: boolean
  isOpen(folder: string): boolean
  onFolder(folder: string, open: boolean): void
  onOpen(path: string): void
  /** The facts of a file: the same part as in the reading order. */
  file(entry: OrderedFile): ReactNode
  viewed(path: string): boolean
}) {
  const tree = useMemo(() => buildTree(entries), [entries])
  const counts = folderCounts(tree, about)
  const rows = visibleRows(tree, isOpen)
  const shown = (path?: string) => path !== undefined && rows.some((r) => r.node.path === path)
  const [active, setActive] = useState(current)
  /** The one row that Tab goes to. */
  const stop = [active, current].find(shown) ?? rows[0]?.node.path
  const own = useRef<HTMLUListElement>(null)
  const rowOf = (path: string) => own.current?.querySelector<HTMLElement>(`[data-path="${CSS.escape(path)}"]`)

  // A file that opens becomes the stop, and comes into view. The focus stays where it is.
  useEffect(() => {
    setActive(current)
    if (current) rowOf(current)?.scrollIntoView({ block: 'nearest' })
  }, [current, visit])

  const go = (path?: string) => {
    if (path === undefined) return
    setActive(path)
    rowOf(path)?.focus()
  }
  const keyDown = (event: KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return
    const path = (event.target as HTMLElement).closest<HTMLElement>('[role="treeitem"]')?.dataset.path
    const at = rows.findIndex((r) => r.node.path === path)
    const row = rows[at]
    if (!row) return
    const { node } = row
    const folder = node.kind === 'folder'
    if (event.key === 'ArrowDown') go(rows[at + 1]?.node.path)
    else if (event.key === 'ArrowUp') go(rows[at - 1]?.node.path)
    else if (event.key === 'Home') go(rows[0].node.path)
    else if (event.key === 'End') go(rows[rows.length - 1].node.path)
    else if (event.key === 'ArrowRight') {
      if (folder && !row.open) onFolder(node.path, true)
      else if (folder) go(rows[at + 1]?.node.path)
    } else if (event.key === 'ArrowLeft') {
      if (folder && row.open) onFolder(node.path, false)
      else go(row.parent?.path)
    } else if (event.key === 'Enter' || event.key === ' ') {
      if (folder) onFolder(node.path, !row.open)
      else onOpen(node.path)
    } else return
    event.preventDefault()
  }

  const draw = (nodes: TreeNode<OrderedFile>[]): ReactNode => nodes.map((node) => {
    const tab = node.path === stop ? 0 : -1
    if (node.kind === 'file') {
      return (
        <li
          key={node.path} role="treeitem" data-path={node.path} tabIndex={tab} title={node.path}
          className={`file${viewed(node.path) ? ' viewed' : ''}`} aria-current={node.path === current ? 'page' : undefined}
          onClick={() => onOpen(pathOf(node.entry.file))}
        >
          {file(node.entry)}
        </li>
      )
    }
    const open = isOpen(node.path)
    const count = counts.get(node.path)!
    const done = allViewed(count, complete)
    const words = [node.name, `${count.viewed} of ${count.files} viewed`]
    if (!open && count.threads) words.push(`${count.threads} open ${count.threads === 1 ? 'thread' : 'threads'}`)
    if (!open && count.pending) words.push('Pending')
    return (
      <li key={node.path} role="treeitem" data-path={node.path} tabIndex={tab} aria-expanded={open} aria-label={words.join(', ')} className="tree-folder">
        <div className={`folder-row${done ? ' viewed' : ''}`} title={node.path} onClick={() => onFolder(node.path, !open)}>
          <Chevron />
          <span className="name cut">{node.name}</span>
          <span className="folder-count">{done && <Tick />}{count.viewed} of {count.files} viewed</span>
          {!open && count.threads > 0 && <Count n={count.threads} />}
          {!open && count.pending > 0 && <span className="file-changed">Pending</span>}
        </div>
        {open && <ul role="group">{draw(node.children)}</ul>}
      </li>
    )
  })

  return (
    <ul ref={own} className="tree" role="tree" aria-label="File tree" onKeyDown={keyDown} onFocus={(event) => {
      const path = (event.target as HTMLElement).closest<HTMLElement>('[role="treeitem"]')?.dataset.path
      if (path !== undefined && path !== active) setActive(path)
    }} onBlur={(event) => {
      // Inside the tree the stop follows the focus. Coming back with Tab goes to the current file.
      if (!event.currentTarget.contains(event.relatedTarget)) setActive(current)
    }}>
      {draw(tree)}
    </ul>
  )
}
