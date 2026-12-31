// The page of files with the same edit: what is the same, which files they are, and what is different next to them.
import { useMemo, type ReactNode } from 'react'
import { compareWords } from '../shared/compare'
import { newAs } from '../shared/files'
import { pathOf } from '../shared/order'
import { differences, type Difference, type OtherLine, type SameEdit } from '../shared/same-edit'
import type { ChangedFile } from '../shared/types'
import { useWords } from './account'
import { Tick } from './FileTree'

const count = (n: number) => `${n} ${n === 1 ? 'file' : 'files'}`
export const groupTitle = (group: SameEdit) => `${group.kind === 'moved' ? 'Only moved' : 'Same edit'} · ${count(group.paths.length)}`
/** In a sentence, such as "Next: …". */
export const groupWords = (group: SameEdit) => (group.kind === 'moved' ? `${count(group.paths.length)} that only moved` : `the same edit in ${count(group.paths.length)}`)

/** Characters that nobody sees, for lines where they can be the difference. */
const visible = (text: string, spaces: boolean) => (spaces ? text.replaceAll(' ', '·') : text).replaceAll('\t', '⇥\t').replaceAll('\r', '␍')
const bare = (text: string) => text.replace(/\s/g, '')

function EditLine({ line, children, note }: { line: string; children?: ReactNode; note?: string }) {
  const sign = line[0]
  return (
    <div className={`edit-line${note === 'not here' ? '' : sign === '+' ? ' added' : sign === '-' ? ' removed' : ''}`}>
      {note && <span className="muted">{note}</span>}
      <code><span className="unseen">{sign === '+' ? 'Added: ' : sign === '-' ? 'Removed: ' : ''}</span>{sign}{children ?? visible(line.slice(1), false)}</code>
    </div>
  )
}

/** The changed lines without the file around them, for when the file cannot be read. */
export const EditLines = ({ lines }: { lines: string[] }) => <div className="edit-lines">{lines.map((line, i) => <EditLine key={i} line={line} />)}</div>

const most = 12

function OtherLines({ lines }: { lines: OtherLine[] }) {
  // A line that is only here, and the line of the group that it replaces. Each shows the words that the other does not have.
  const pairs = new Map<number, string>()
  for (let i = 0; i < lines.length; ) {
    let middle = i
    while (middle < lines.length && !lines[middle].here) middle++
    let end = middle
    while (end < lines.length && lines[end].here) end++
    for (let k = 0; k < Math.min(middle - i, end - middle); k++) if (lines[i + k].line[0] === lines[middle + k].line[0] && lines[i + k].line[0] !== '\\') pairs.set(middle + k, lines[i + k].line).set(i + k, lines[middle + k].line)
    i = end
  }
  const space = [...pairs].some(([i, line]) => bare(line) === bare(lines[i].line))
  return (
    <>
      {space && <p className="muted same-text">In a line, only the white space differs. A dot is a space.</p>}
      <div className="edit-lines">
        {lines.slice(0, most).map(({ here, line }, i) => {
          const other = pairs.get(i)
          const spaces = other !== undefined && bare(other) === bare(line)
          const [was, now] = here ? [other, line] : [line, other]
          const own = here ? 'new' : 'removed'
          const Mark = here ? 'ins' : 'del'
          return (
            <EditLine key={i} line={line} note={here ? 'only here' : 'not here'}>
              {was !== undefined && now !== undefined ? compareWords(was.slice(1), now.slice(1), true).flatMap((w, k) => (w.change === own ? <Mark key={k}>{visible(w.text, spaces)}</Mark> : w.change === 'same' ? visible(w.text, false) : [])) : undefined}
            </EditLine>
          )
        })}
      </div>
      {lines.length > most && <p className="muted">And {lines.length - most} more lines. Open the file to read them.</p>}
    </>
  )
}

type Names = { viewed(path: string): boolean; onOpen(path: string): void }

const FileNames = ({ files, viewed, onOpen }: Names & { files: { path: string; from?: string }[] }) => (
  <ul className="same-names">
    {files.map(({ path, from }) => (
      <li key={path}>
        <button className="btn-link same-name" onClick={() => onOpen(path)}>{viewed(path) && <><Tick /><span className="unseen">Viewed, </span></>}{from && <span className="muted">{from} → </span>}{path}</button>
      </li>
    ))}
  </ul>
)
const nameOf = (file: ChangedFile) => ({ path: pathOf(file), ...(file.kind === 'renamed' && { from: file.oldPath }) })

const what = ({ files: [file], lines, another }: Difference) =>
  !file.diff ? 'This file only moved. No line of it changed.' : another ? `Another edit: ${lines.filter((l) => l.here).length} other changed lines, and none of the lines of this group.` : lines.length ? undefined : 'The changed lines are the same.'

/** Goes to a part below. The page must not go back to the text it holds. */
const goTo = (selector: string) => {
  const part = document.querySelector<HTMLElement>(selector)
  part?.closest('.reader, .page')?.dispatchEvent(new Event('cairn-go'))
  part?.scrollIntoView({ block: 'start' })
  part?.focus({ preventScroll: true })
}

const together: Record<ChangedFile['kind'], string | undefined> = { changed: undefined, new: 'All these files are new.', deleted: 'All these files are deleted.', renamed: 'All these files are also moved. The list below names the old paths.' }

/** Above the code of the first file. */
export function SameTop({ group, onOpen }: { group: SameEdit; onOpen(path: string): void }) {
  const { file } = group.files[0]
  const n = group.paths.length
  const service = useWords()
  const others = group.differs.length + group.unknown.length
  const random = () => {
    const rest = group.paths.slice(1)
    onOpen(rest[Math.floor(Math.random() * rest.length)])
  }
  return (
    <section className="same-top" aria-label="What is the same">
      {group.kind === 'moved' ? (
        <p className="same-text">These {n} files only got another path. {service.name} says that no line changed.</p>
      ) : (
        <>
          <p className="same-text">cairn compared the removed and added lines of all {n} files. They are the same, letter for letter. <strong>The lines around them are not compared.</strong></p>
          {together[file.kind] && <p className="same-text">{together[file.kind]}</p>}
          {newAs(file) && <p className="same-text">Each of them is <strong>{newAs(file)}</strong>.</p>}
          {file.modes && <p className="same-text">The mode of every file also changed, from <code>{file.modes[0]}</code> to <code>{file.modes[1]}</code>.</p>}
          <p className="same-text">You see them here in <code>{group.first}</code>. A comment on a line goes to that file.</p>
        </>
      )}
      <div className="actions">
        <button className="btn-small" onClick={random}>Open one at random</button>
        <button className="btn-small" onClick={() => goTo('#same-files')}>Go to the {n} names</button>
        {others > 0 && <button className="btn-small same-warn" onClick={() => goTo('#same-differs')}>{count(others)} here {others === 1 ? 'is' : 'are'} not the same</button>}
      </div>
    </section>
  )
}

/** Below the code: what differs, and every name. */
export function SameBottom({ group, ...names }: Names & { group: SameEdit }) {
  const other = useMemo(() => differences(group), [group])
  const { differs, unknown, apart } = group
  return (
    <div className="same-bottom">
      {differs.length + unknown.length > 0 && (
        <section className="same-differs" id="same-differs" tabIndex={-1} aria-label="Not the same">
          <h2>{count(differs.length + unknown.length)} here {differs.length + unknown.length === 1 ? 'is' : 'are'} not the same</h2>
          <p className="muted same-text">In the list, {differs.length + unknown.length === 1 ? 'it stands on its own, and you view it' : 'they stand on their own, and you view them'} apart from this page.</p>
          {other.map((d) => (
            <div key={pathOf(d.files[0])} className="same-other">
              <FileNames files={d.files.map(nameOf)} {...names} />
              {d.also && <p className="same-text">{d.also}</p>}
              {what(d) && <p className="same-text">{what(d)}</p>}
              {!d.another && d.lines.length > 0 && <OtherLines lines={d.lines} />}
            </div>
          ))}
          {unknown.length > 0 && (
            <div className="same-other">
              <FileNames files={unknown.map((path) => ({ path }))} {...names} />
              <p className="same-text">Without all changed lines, cairn cannot compare {unknown.length === 1 ? 'this file' : 'these files'}.</p>
            </div>
          )}
        </section>
      )}
      {apart.length > 0 && (
        <section aria-label="The same edit, on its own">
          <h2>{count(apart.length)} with the same edit {apart.length === 1 ? 'stays' : 'stay'} on {apart.length === 1 ? 'its' : 'their'} own</h2>
          <p className="muted same-text">The author gave {apart.length === 1 ? 'it' : 'them'} a reason or a high risk. Viewing this page does not count for {apart.length === 1 ? 'it' : 'them'}.</p>
          <FileNames files={apart.map((path) => ({ path }))} {...names} />
        </section>
      )}
      <section id="same-files" tabIndex={-1} aria-label="All files of this group">
        <h2>All {count(group.paths.length)}</h2>
        <FileNames files={group.files.map((f) => nameOf(f.file))} {...names} />
      </section>
    </div>
  )
}
