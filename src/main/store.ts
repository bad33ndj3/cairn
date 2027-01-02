import { createHash, randomUUID } from 'node:crypto'
import { chmodSync, closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { asText, goesAlong, type StoredDraft } from '../shared/pending'
import type { StoredFace } from './faces'
import type { StoredOverview } from './overview'
import { storedProjects, type StoredProjects } from '../shared/settings'
import type { ChangedFile, Mark, Marks, Person, Progress, Recent, Refs, Snapshot, StoredTab } from '../shared/types'

/** The commit of the target branch that a spec is compared with. */
export const targetOf = (s: Snapshot) => s.target ?? s.refs.start

const keep = 20
/** The pictures of this many people. */
const keepFaces = 1000

/** What the lists need of a stored version: enough to count the viewed files, without reading all its text. */
export type Brief = { refs: Refs; files: Pick<ChangedFile, 'oldPath' | 'newPath' | 'kind' | 'print' | 'mode'>[] }
const briefOf = (s: Snapshot): Brief => ({ refs: s.refs, files: s.files.map(({ oldPath, newPath, kind, print, mode }) => ({ oldPath, newPath, kind, ...(print && { print }), ...(mode && { mode }) })) })

/** The version that the user reviewed last. `after` is the last note that GitLab had then: a decision after it is a newer review. */
export type StoredReview = { refs: Refs; after: number }

/** Whose folder this is. `signedOut` is only there when the user signed out. An older cairn does not know this row, and leaves it alone. */
export type StoredAccount = { forge: 'gitlab' | 'github'; host: string; user: string; username: string; name: string; added: string; signedOut?: true }

/** One row of a merge request that goes to another folder. `name` is the rest of its key. */
type Row = { part: 'content' | 'draft' | 'progress' | 'viewed' | 'recent'; name: string | null; value: string; opened: number | null }
/** A merge request that waits for the folder of the person who read it. */
export type Aside = { batch: string; mr: string; user: string; username: string; name: string }
const parts = { content: 'name', draft: 'id', progress: 'NULL', viewed: 'path', recent: 'NULL' }

/** A text beside the ones that are there, because a merge request has one summary, and one text by each name. The same words always get the same name. */
const beside = (d: StoredDraft): StoredDraft => ({ ...asText(d), id: `text-${createHash('sha256').update(JSON.stringify(d)).digest('hex').slice(0, 24)}` })

/** The database does not open. When it is `damaged`, trying again does not help. */
export class StoreError extends Error {
  readonly damaged: boolean
  constructor(readonly file: string, cause: unknown) {
    super(cause instanceof Error ? cause.message : 'unknown', { cause })
    // SQLITE_CORRUPT and SQLITE_NOTADB. The bits above these only say more about the same.
    this.damaged = [11, 26].includes(((cause as { errcode?: number }).errcode ?? 0) & 0xff)
  }
}

/** Everything that stays on this computer. Only this file knows the database. */
export function openStore(folder: string) {
  const file = join(folder, 'cairn.db')
  let db: DatabaseSync | undefined
  try {
    mkdirSync(folder, { recursive: true, mode: 0o700 })
    chmodSync(folder, 0o700)
    checkLastTexts(file)
    // Another cairn that just stops can still have it for a moment.
    db = new DatabaseSync(file, { timeout: 2000 })
    chmodSync(file, 0o600)
    return storeIn(file, db)
  } catch (error) {
    if (db) closeAsItIs(file, db)
    // The user can have moved the first file already. Name the one that is still there.
    const wal = `${file}-wal`
    throw new StoreError(!existsSync(file) && existsSync(wal) ? wal : file, error)
  }
}

/**
 * The last texts can be only in `cairn.db-wal`. Without the database that it belongs to, or without its own start,
 * SQLite skips that file and writes over it, and gives no error. So this looks before SQLite opens anything.
 */
function checkLastTexts(file: string) {
  const wal = `${file}-wal`
  const size = (f: string) => statSync(f, { throwIfNoEntry: false })?.size ?? 0
  const damaged = (words: string) => Object.assign(new Error(words), { errcode: 11 })
  if (size(wal) && !size(file)) throw damaged('cairn.db-wal is there without its cairn.db')
  // Its first 32 bytes say what it is. SQLite makes sure that they are on the disk before the texts, so a normal stop never leaves texts without them.
  if (size(wal) <= 32) return
  const start = Buffer.alloc(4)
  const open = openSync(wal, 'r')
  readSync(open, start)
  closeSync(open)
  if (![0x377f0682, 0x377f0683].includes(start.readUInt32BE())) throw damaged('the start of cairn.db-wal is damaged')
}

/** The last one that closes a database moves `cairn.db-wal` into it. In a damaged one that writes over what is there, so here a reader closes last. */
function closeAsItIs(file: string, db: DatabaseSync) {
  let reader: DatabaseSync | undefined
  try {
    reader = new DatabaseSync(file, { readOnly: true })
    reader.prepare('SELECT 1 FROM sqlite_master').get()
  } catch {}
  db.close()
  reader?.close()
}

/** Makes the first of `name-1`, `name-2`… that is not there yet. */
function newFolder(folder: string, name: string): string {
  let to: string
  for (let n = 1; existsSync((to = join(folder, `${name}-${n}`))); n++);
  mkdirSync(to, { mode: 0o700 })
  return to
}

/** Puts the damaged database of this folder in a new folder inside it, and gives that one. Unsent texts can be in it, so nothing is removed. */
export function setAside(folder: string): string {
  const file = join(folder, 'cairn.db')
  const to = newFolder(folder, 'damaged')
  // The database itself goes last. When this stops halfway, the next start finds it damaged again, and never a new one with an old `-wal` or `-journal`.
  for (const f of [`${file}-wal`, `${file}-shm`, `${file}-journal`, file]) if (existsSync(f)) renameSync(f, join(to, basename(f)))
  return to
}
/** The damaged databases that were put aside in this folder. */
export const damagedIn = (folder: string) => readdirSync(folder).filter((name) => /^damaged-\d+$/.test(name)).map((name) => join(folder, name))

/** Takes a file or a folder out of cairn: in one step it goes to a new folder that no cairn ever opens. */
export const moveAway = (folder: string, path: string) => renameSync(path, join(newFolder(folder, 'removed'), basename(path)))
/** Removes what was taken out of cairn, and nothing else. Answers whether all of it is gone: the next start tries again. */
export function dropRemoved(folder: string): boolean {
  // The first start of cairn.
  if (!existsSync(folder)) return true
  let gone = true
  for (const name of readdirSync(folder).filter((name) => /^removed-\d+$/.test(name))) {
    try {
      rmSync(join(folder, name), { recursive: true })
    } catch (error) {
      gone = false
      console.error(`cairn: a removed account is still on the disk: ${error instanceof Error ? error.message : 'unknown'}`)
    }
  }
  return gone
}

function storeIn(file: string, db: DatabaseSync) {
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS content (mr TEXT, name TEXT, value TEXT, PRIMARY KEY (mr, name));
    CREATE TABLE IF NOT EXISTS draft (mr TEXT, id TEXT, value TEXT, PRIMARY KEY (mr, id));
    CREATE TABLE IF NOT EXISTS progress (mr TEXT PRIMARY KEY, value TEXT);
    CREATE TABLE IF NOT EXISTS viewed (mr TEXT, path TEXT, value TEXT, PRIMARY KEY (mr, path));
    CREATE TABLE IF NOT EXISTS recent (mr TEXT PRIMARY KEY, value TEXT, opened INTEGER);
    CREATE TABLE IF NOT EXISTS setting (name TEXT PRIMARY KEY, value TEXT);
    CREATE TABLE IF NOT EXISTS face (person INTEGER PRIMARY KEY, value TEXT, written INTEGER);
  `)
  const read = <T>(row: unknown) => (row ? (JSON.parse((row as { value: string }).value) as T) : undefined)
  const sql = {
    getContent: db.prepare('SELECT value FROM content WHERE mr = ? AND name = ?'),
    putContent: db.prepare('INSERT OR REPLACE INTO content VALUES (?, ?, ?)'),
    oldFiles: db.prepare("DELETE FROM content WHERE mr = ? AND name LIKE 'file:%' AND name NOT LIKE ? AND name NOT LIKE ? AND name NOT LIKE ? AND name NOT LIKE ? AND name NOT LIKE ?"),
    getDraft: db.prepare('SELECT value FROM draft WHERE mr = ? AND id = ?'),
    drafts: db.prepare('SELECT value FROM draft WHERE mr = ? ORDER BY rowid'),
    putDraft: db.prepare('INSERT INTO draft VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET value = excluded.value'),
    dropDraft: db.prepare('DELETE FROM draft WHERE mr = ? AND id = ?'),
    texts: db.prepare("SELECT COUNT(*) AS count FROM draft WHERE json_valid(value) AND NOT COALESCE(json_extract(value, '$.gone'), 0) AND trim(json_extract(value, '$.text'), char(32, 9, 10, 13)) <> ''"),
    getProgress: db.prepare('SELECT value FROM progress WHERE mr = ?'),
    putProgress: db.prepare('INSERT OR REPLACE INTO progress VALUES (?, ?)'),
    marks: db.prepare('SELECT path, value FROM viewed WHERE mr = ?'),
    putMark: db.prepare('INSERT OR REPLACE INTO viewed VALUES (?, ?, ?)'),
    dropMark: db.prepare('DELETE FROM viewed WHERE mr = ? AND path = ?'),
    recent: db.prepare('SELECT value FROM recent ORDER BY opened DESC LIMIT 20'),
    putRecent: db.prepare('INSERT OR REPLACE INTO recent VALUES (?, ?, ?)'),
    trim: db.prepare('DELETE FROM content WHERE mr NOT IN (SELECT mr FROM recent ORDER BY opened DESC LIMIT ?)'),
    getSetting: db.prepare('SELECT value FROM setting WHERE name = ?'),
    dropSetting: db.prepare('DELETE FROM setting WHERE name = ?'),
    putSetting: db.prepare('INSERT OR REPLACE INTO setting VALUES (?, ?)'),
    getFace: db.prepare('SELECT value FROM face WHERE person = ?'),
    putFace: db.prepare('INSERT OR REPLACE INTO face VALUES (?, ?, ?)'),
    dropFace: db.prepare('DELETE FROM face WHERE person = ?'),
    trimFaces: db.prepare('DELETE FROM face WHERE person NOT IN (SELECT person FROM face ORDER BY written DESC LIMIT ?)'),
    dropFaces: db.prepare('DELETE FROM face'),
    // A person has a number of their own on every server, so only this one counts.
    readers: db.prepare("SELECT mr, CAST(json_extract(value, '$.me.id') AS TEXT) AS user, json_extract(value, '$.me.username') AS username, json_extract(value, '$.me.name') AS name FROM content WHERE name = 'snapshot' AND json_valid(value) AND substr(mr, 1, length(?1) + 1) = ?1 || '/'"),
    allDrafts: db.prepare("SELECT mr, value FROM draft WHERE substr(mr, 1, length(?1) + 1) = ?1 || '/'"),
    hasAside: db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'aside'"),
    unread: db.prepare("DELETE FROM recent WHERE substr(mr, 1, length(?1) + 1) = ?1 || '/' AND mr NOT IN (SELECT mr FROM content WHERE name = 'snapshot')"),
    opened: db.prepare('SELECT opened FROM recent WHERE mr = ?'),
  }
  const together = (work: () => void) => {
    db.exec('BEGIN')
    try {
      work()
      db.exec('COMMIT')
    } catch (error) {
      // SQLite does this itself when the disk is full, and then a second time would hide why.
      if (db.isTransaction) db.exec('ROLLBACK')
      throw error
    }
  }
  return {
    snapshot: (mr: string) => read<Snapshot>(sql.getContent.get(mr, 'snapshot')),
    putSnapshot(mr: string, s: Snapshot) {
      sql.putContent.run(mr, 'snapshot', JSON.stringify(s))
      sql.putContent.run(mr, 'brief', JSON.stringify(briefOf(s)))
    },
    brief(mr: string): Brief | undefined {
      const known = read<Brief>(sql.getContent.get(mr, 'brief'))
      if (known) return known
      // An older cairn stored only the whole version.
      const s = this.snapshot(mr)
      if (s) sql.putContent.run(mr, 'brief', JSON.stringify(briefOf(s)))
      return s && briefOf(s)
    },
    file: (mr: string, commit: string, path: string) => read<string>(sql.getContent.get(mr, `file:${commit}:${path}`)),
    putFile: (mr: string, commit: string, path: string, text: string) => void sql.putContent.run(mr, `file:${commit}:${path}`, JSON.stringify(text)),
    /** Many files of one commit, written to the disk together. */
    putFiles(mr: string, commit: string, files: [path: string, text: string][]) {
      db.exec('BEGIN')
      try {
        for (const [path, text] of files) sql.putContent.run(mr, `file:${commit}:${path}`, JSON.stringify(text))
        db.exec('COMMIT')
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
    },
    review: (mr: string) => read<StoredReview>(sql.getContent.get(mr, 'review')),
    putReview: (mr: string, review: StoredReview) => void sql.putContent.run(mr, 'review', JSON.stringify(review)),
    /** Removes files of versions that nobody compares with, and the content of all but the last merge requests. */
    tidy(mr: string, s: Snapshot) {
      const then = this.review(mr)?.refs ?? s.refs
      const [a, b, c, d, e] = [s.refs.head, s.refs.base, targetOf(s), then.head, then.base].map((commit) => `file:${commit}:%`)
      sql.oldFiles.run(mr, a, b, c, d, e)
      sql.trim.run(keep)
    },
    drafts: (mr: string) => (sql.drafts.all(mr) as unknown[]).map((row) => read<StoredDraft>(row)!),
    draft: (mr: string, id: string) => read<StoredDraft>(sql.getDraft.get(mr, id)),
    putDraft: (mr: string, draft: StoredDraft) => void sql.putDraft.run(mr, draft.id, JSON.stringify(draft)),
    dropDraft: (mr: string, id: string) => void sql.dropDraft.run(mr, id),
    /** How many texts of the user are here, in all merge requests. A pending comment counts too: the others do not see it yet. */
    texts: () => (sql.texts.get() as { count: number }).count,
    progress: (mr: string) => read<Progress>(sql.getProgress.get(mr)),
    putProgress: (mr: string, progress: Progress) => void sql.putProgress.run(mr, JSON.stringify(progress)),
    /** The files that the user viewed. A refresh never removes them. */
    marks: (mr: string): Marks => Object.fromEntries((sql.marks.all(mr) as { path: string; value: string }[]).map((row) => [row.path, JSON.parse(row.value) as Mark])),
    /** All of them or none, and one write to the disk. */
    putMarks: (mr: string, marks: Marks) => together(() => Object.entries(marks).forEach(([path, mark]) => sql.putMark.run(mr, path, JSON.stringify(mark)))),
    dropMarks: (mr: string, paths: string[]) => together(() => paths.forEach((path) => sql.dropMark.run(mr, path))),
    recent: () => (sql.recent.all() as unknown[]).map((row) => read<Recent>(row)!),
    putRecent: (mr: string, recent: Recent) => void sql.putRecent.run(mr, JSON.stringify(recent), Date.parse(recent.opened)),
    /** The projects of the last list and the ones that are off. A broken value counts as nothing stored. */
    projects: () => storedProjects(read<unknown>(sql.getSetting.get('projects'))),
    putProjects: (projects: StoredProjects) => void sql.putSetting.run('projects', JSON.stringify(projects)),
    /** The last list of merge requests. Titles are text of others. It goes when the user signs out. */
    overview: () => read<StoredOverview>(sql.getSetting.get('overview')),
    putOverview: (overview: StoredOverview) => void sql.putSetting.run('overview', JSON.stringify(overview)),
    /** The tabs of open merge requests. Titles are text of others. They go when the user signs out. */
    tabs: () => read<StoredTab[]>(sql.getSetting.get('tabs')) ?? [],
    putTabs: (tabs: StoredTab[]) => void (tabs.length ? sql.putSetting.run('tabs', JSON.stringify(tabs)) : sql.dropSetting.run('tabs')),
    dropTabs: () => void sql.dropSetting.run('tabs'),
    dropOverview: () => void sql.dropSetting.run('overview'),
    /** Until then, GitLab does not answer the short question for the list. */
    onlyListsUntil: () => read<number>(sql.getSetting.get('only-lists-until')) ?? 0,
    putOnlyListsUntil: (until: number) => void sql.putSetting.run('only-lists-until', JSON.stringify(until)),
    /** The picture of a person, and where it came from. All of them go when the user signs out. */
    face: (person: number) => read<StoredFace>(sql.getFace.get(person)),
    /** Many people, written to the disk together. Undefined takes one away. */
    putFaces: (faces: [person: number, face: StoredFace | undefined][]) => together(() => {
      for (const [person, face] of faces) face ? sql.putFace.run(person, JSON.stringify(face), Date.now()) : sql.dropFace.run(person)
      sql.trimFaces.run(keepFaces)
    }),
    dropFaces: () => void sql.dropFaces.run(),
    account: () => read<StoredAccount>(sql.getSetting.get('account')),
    putAccount: (account: StoredAccount) => void sql.putSetting.run('account', JSON.stringify(account)),
    putSignedOut() {
      const account = this.account()
      if (account) this.putAccount({ ...account, signedOut: true })
    },
    /**
     * Gives the folder its owner, and takes out what is not of the owner. All of it or nothing, in one write.
     * A merge request that someone else read last goes aside, where no screen and no older cairn sees it.
     * When there is such a merge request, or when `another` person was here for sure, words that would go out by themselves become a normal text.
     * Otherwise only the owner is written.
     * Answers whether anything changed.
     */
    giveOwner(account: StoredAccount, another = false): boolean {
      let changed = false
      together(() => {
        const readers = sql.readers.all(account.host) as (Omit<Aside, 'batch' | 'user'> & { user: string | null })[]
        const others = readers.flatMap((r) => (r.user !== null && r.user !== account.user ? [{ ...r, user: r.user }] : []))
        if (others.length || another) {
          // The last reader is not always the writer. So nothing says of whom a text is, also not in what the owner read last.
          for (const row of sql.allDrafts.all(account.host) as { mr: string; value: string }[]) {
            const d = read<StoredDraft>(row)!
            if (!goesAlong(d)) continue
            if (d.kind === 'summary') this.dropDraft(row.mr, d.id)
            this.putDraft(row.mr, d.kind === 'summary' ? beside(d) : asText(d))
            changed = true
          }
        }
        if (others.length) {
          // Only made when it is needed. Most folders never have it, and opening one needs no room on the disk.
          db.exec('CREATE TABLE IF NOT EXISTS aside (batch TEXT, user TEXT, username TEXT, person TEXT, mr TEXT, part TEXT, name TEXT, value TEXT, opened INTEGER)')
          // These came after the last 20 in the recent list, so no screen had them. They would move up now, with the titles of someone else.
          sql.unread.run(account.host)
          changed = true
        }
        for (const { mr, user, username, name } of others) {
          const batch = randomUUID()
          for (const [part, key] of Object.entries(parts)) {
            db.prepare(`INSERT INTO aside SELECT ?, ?, ?, ?, mr, '${part}', ${key}, value, ${part === 'recent' ? 'opened' : 'NULL'} FROM ${part} WHERE mr = ? ORDER BY rowid`).run(batch, user, username, name, mr)
            db.prepare(`DELETE FROM ${part} WHERE mr = ?`).run(mr)
          }
        }
        this.putAccount(account)
      })
      return changed
    },
    /** The one person who read everything that is here, when there is one. */
    onlyReader(host: string): Person | undefined {
      const all = new Map((sql.readers.all(host) as { user: string | null; username: string; name: string }[]).flatMap((r) => (r.user === null ? [] : [[r.user, r]])))
      const [one, other] = all.values()
      return one && !other ? { id: Number(one.user), username: one.username, name: one.name } : undefined
    },
    aside: () => (sql.hasAside.get() ? (db.prepare('SELECT DISTINCT batch, mr, user, username, person AS name FROM aside').all() as unknown as Aside[]) : []),
    asideRows: (batch: string) => db.prepare('SELECT part, name, value, opened FROM aside WHERE batch = ? ORDER BY rowid').all(batch) as unknown as Row[],
    /** Only after the other folder has them. */
    dropAside: (batch: string) => void db.prepare('DELETE FROM aside WHERE batch = ?').run(batch),
    /**
     * Takes over a merge request from another folder, in one write, and reads it back from the disk. An error means: not taken over.
     * A second time, the same batch does nothing: the user can have changed the texts since.
     */
    receive({ batch, mr }: Aside, rows: Row[]) {
      const mark = `received:${batch}`
      if (sql.getSetting.get(mark)) return
      const recent = sql.opened.get(mr) as { opened: number } | undefined
      const newer = !recent || (rows.find((r) => r.part === 'recent')?.opened ?? 0) > recent.opened
      const written: { part: Row['part']; name: string | null; value: string }[] = []
      together(() => {
        for (const row of rows) {
          let { part, name, value } = row
          if (part === 'draft') {
            const own = sql.getDraft.get(mr, name) as { value: string } | undefined
            if (own && own.value !== value) {
              // Two texts with one name, such as two summaries. Both stay.
              const d = read<StoredDraft>(row)!
              if (d.gone) continue
              const text = beside(d)
              name = text.id
              value = JSON.stringify(text)
            }
            sql.putDraft.run(mr, name, value)
          } else {
            // What this folder already has only changes when the other one is newer.
            const values = part === 'recent' ? [mr, value, row.opened] : part === 'progress' ? [mr, value] : [mr, name, value]
            if (!db.prepare(`INSERT OR ${newer ? 'REPLACE' : 'IGNORE'} INTO ${part} VALUES (${values.map(() => '?').join()})`).run(...values).changes) continue
          }
          written.push({ part, name, value })
        }
        sql.putSetting.run(mark, 'true')
      })
      const check = new DatabaseSync(file, { readOnly: true, timeout: 2000 })
      try {
        for (const { part, name, value } of written) {
          const key = parts[part]
          const found = check.prepare(`SELECT value FROM ${part} WHERE mr = ?${key === 'NULL' ? '' : ` AND ${key} = ?`}`).get(...(key === 'NULL' ? [mr] : [mr, name])) as { value: string } | undefined
          if (found?.value !== value) throw new Error('A row that was written is not there')
        }
      } catch (error) {
        sql.dropSetting.run(mark)
        throw error
      } finally {
        check.close()
      }
    },
    /**
     * Does this while no other program can read or write here, and with everything in the one file `cairn.db`. An error means that another program has it open, or comes from `work`.
     * SQLite holds the lock until `work` is done, so nothing is written in between. When the file moved, a program that still has it open gets an error at its next write.
     */
    alone<T>(work: () => T): T {
      db.exec('PRAGMA journal_mode = DELETE')
      db.exec('BEGIN EXCLUSIVE')
      try {
        // Only now: another program can undo the first line until the lock is there.
        const { journal_mode: mode } = db.prepare('PRAGMA journal_mode').get() as { journal_mode: string }
        if (mode !== 'delete') throw new Error('another program has the database open')
        return work()
      } finally {
        db.exec('ROLLBACK')
      }
    },
    isOpen: () => db.isOpen,
    close: () => db.close(),
  }
}
export type Store = ReturnType<typeof openStore>
