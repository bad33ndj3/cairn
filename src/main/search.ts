import { viewOf } from '../shared/code'
import { matcher } from '../shared/find'
import { keyOf } from '../shared/link'
import { pathOf } from '../shared/order'
import { readingOrder } from '../shared/reading-order'
import { sameRefs } from '../shared/refs'
import { linesWith, type LineHit } from '../shared/search'
import type { ChangedFile, MrRef, Problem, Snapshot, TextLine, TextSearch } from '../shared/types'
import { wordsOf, type Words } from '../shared/words'
import { ProblemError } from './problem'

/** The text of a file, or why cairn does not search it. */
export type Readable = string | { skip: string }

export const notText = 'It is not text.'
export const tooLarge = 'It is larger than cairn reads.'

const atOnce = 4
/** So many files go in one question, when the source can read many at once. */
const together = 100
const shownLines = 500
/** Without a connection, cairn tries again after this many milliseconds. */
const offlinePause = 5000

type Reading = {
  s: Snapshot
  files: ChangedFile[]
  texts: Map<string, string>
  skipped: Map<string, string>
  busy: Set<string>
  /** Requests that are on their way. */
  asking: number
  /** Files that the question for many files did not give. They are asked one by one. */
  alone: Set<string>
  offline: Set<string>
  stopped: boolean
  /** No new request before this moment. */
  pause: number
  timer?: ReturnType<typeof setTimeout>
  problem?: Problem
  /** What the last words found in each file. While files are read, the window asks for the same words again and again. */
  last?: { words: string; found: Map<string, Found> }
}
/** `room`: how many lines it could give. With `count` 0, longer words are not in the file either. */
type Found = { room: number; lines: LineHit[]; count: number }

/**
 * Searches the text of all changed files of a version. Reading the files is apart from the words:
 * a question searches what is there now, and asks for the files that are not there yet, four at a time.
 */
export function createTextSearch(source: {
  /** The words of the service that it asks. */
  service?: Words
  /** What this computer has stored, without a request. */
  stored(ref: MrRef, path: string, commit: string): Readable | undefined
  /** Asks GitLab, and stores the text. */
  read(ref: MrRef, path: string, commit: string): Promise<Readable>
  /**
   * Asks for many files of one commit with one question, and stores the texts. `later` did not fit in the question.
   * A path that is in neither is asked alone. Undefined: this source only reads one by one.
   */
  readMany?(ref: MrRef, commit: string, paths: string[]): Promise<{ found: Map<string, Readable>; later: string[] } | undefined>
}) {
  const noAccess = `${(source.service ?? wordsOf.gitlab).name} does not have it, or your account has no access to it.`
  /** One version for each merge request: the one of the last question. */
  const readings = new Map<string, Reading>()

  const commitOf = (r: Reading, file: ChangedFile) => (file.kind === 'deleted' ? r.s.refs.base : r.s.refs.head)
  const take = (r: Reading, path: string, found: Readable) => (typeof found === 'string' ? r.texts.set(path, found) : r.skipped.set(path, found.skip))

  function start(s: Snapshot): Reading {
    const r: Reading = { s, files: readingOrder(s.description, s.files).files.map((f) => f.file), texts: new Map(), skipped: new Map(), busy: new Set(), asking: 0, alone: new Set(), offline: new Set(), stopped: false, pause: 0 }
    for (const file of r.files) {
      const path = pathOf(file)
      if (viewOf(file) === 'binary') r.skipped.set(path, notText)
      else {
        const found = source.stored(s.ref, path, commitOf(r, file))
        if (found !== undefined) take(r, path, found)
      }
    }
    return r
  }

  const waiting = (r: Reading) => r.files.filter((f) => !r.texts.has(pathOf(f)) && !r.skipped.has(pathOf(f)) && !r.busy.has(pathOf(f)))

  function pump(r: Reading) {
    if (r.stopped || r.problem) return
    const wait = r.pause - Date.now()
    if (wait > 0) {
      r.timer ??= setTimeout(() => {
        r.timer = undefined
        pump(r)
      }, wait)
      return
    }
    while (r.asking < atOnce) {
      const next = waiting(r)
      if (!next.length) return
      const commit = commitOf(r, next[0])
      const group = source.readMany ? next.filter((f) => !r.alone.has(pathOf(f)) && commitOf(r, f) === commit).slice(0, together).map(pathOf) : []
      // One file costs one request either way.
      const paths = group.length > 1 ? group : [pathOf(next[0])]
      for (const path of paths) r.busy.add(path)
      r.asking++
      const failed = (error: unknown) => {
        const problem = error instanceof ProblemError ? error.problem : undefined
        // A file counts once: offline, or not searched, or still to read after a sign-in.
        for (const path of paths) r.offline.delete(path)
        if (problem?.kind === 'sign-in') r.problem = problem
        else if (problem?.kind === 'offline' || problem?.kind === 'too-many') {
          for (const path of paths) r.offline.add(path)
          r.pause = Math.max(r.pause, Date.now() + (problem.wait ? problem.wait * 1000 : offlinePause))
        } else for (const path of paths) r.skipped.set(path, problem?.kind === 'no-access' ? noAccess : (problem?.message ?? 'cairn could not read it.'))
      }
      const asked = paths.length > 1
        ? source.readMany!(r.s.ref, commit, paths).then((many) => {
          const later = new Set(many?.later)
          for (const path of paths) {
            const found = many?.found.get(path)
            r.offline.delete(path)
            if (found !== undefined) take(r, path, found)
            else if (!later.has(path)) r.alone.add(path)
          }
        }, (error: unknown) => {
          const kind = error instanceof ProblemError ? error.problem.kind : undefined
          const known = kind === 'sign-in' || kind === 'too-many'
          // One by one is the way that always worked, and it says what is wrong with a file.
          if (!known) for (const path of paths) r.alone.add(path)
          if (known || kind === 'offline') failed(error)
        })
        : source.read(r.s.ref, paths[0], commit).then((found) => {
          r.offline.delete(paths[0])
          take(r, paths[0], found)
        }, failed)
      void asked.finally(() => {
        for (const path of paths) r.busy.delete(path)
        r.asking--
        pump(r)
      })
    }
  }

  function search(r: Reading, words: string): TextSearch {
    const find = matcher(words)
    const lines: TextLine[] = []
    let total = 0
    const before = r.last
    const last = { words, found: new Map<string, Found>() }
    r.last = last
    const longer = !!before && before.words !== words && words.startsWith(before.words)
    for (const file of r.files) {
      const path = pathOf(file)
      const text = r.texts.get(path)
      if (text === undefined || !find) continue
      const room = shownLines - lines.length
      const known = before?.words === words || (longer && before.found.get(path)?.count === 0) ? before!.found.get(path) : undefined
      const found = known && (known.room >= room || known.lines.length === known.count) ? known : { room, ...linesWith(text, find, room) }
      last.found.set(path, found)
      total += found.count
      for (const line of found.lines.slice(0, room)) lines.push({ ...line, path, ...(file.kind === 'deleted' && { deleted: true }) })
    }
    const offline = r.files.filter((f) => r.offline.has(pathOf(f)) && !r.busy.has(pathOf(f))).length
    return {
      lines,
      total,
      searched: r.texts.size,
      files: r.files.length,
      skipped: r.files.flatMap((f) => (r.skipped.has(pathOf(f)) ? [{ path: pathOf(f), reason: r.skipped.get(pathOf(f))! }] : [])),
      offline,
      reading: !!find && !r.stopped && !r.problem && (r.busy.size > 0 || waiting(r).length > 0),
      ...(r.problem && { problem: r.problem }),
    }
  }

  return {
    ask(s: Snapshot, words: string): TextSearch {
      const key = keyOf(s.ref)
      const before = readings.get(key)
      const r = before && sameRefs(before.s.refs, s.refs) ? before : start(s)
      if (r !== before) {
        if (before) stop(before)
        readings.set(key, r)
      }
      // Only the merge request on the screen keeps its texts.
      for (const [other, gone] of readings) {
        if (other === key) continue
        stop(gone)
        readings.delete(other)
      }
      r.stopped = false
      if (matcher(words)) pump(r)
      return search(r, words)
    },
    /** The user signed in again, so cairn can read again. */
    signedIn() {
      for (const r of readings.values()) r.problem = undefined
    },
    stop(ref: MrRef) {
      const r = readings.get(keyOf(ref))
      if (r) stop(r)
    },
  }
}

function stop(r: Reading) {
  r.stopped = true
  clearTimeout(r.timer)
  r.timer = undefined
}
