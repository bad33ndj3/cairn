import { chmodSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { StoredDraft } from '../shared/pending'
import type { StoredFace } from './faces'
import type { StoredOverview } from './overview'
import { storedProjects, type StoredProjects } from '../shared/settings'
import type { ChangedFile, Mark, Marks, Progress, Recent, Refs, Snapshot } from '../shared/types'

/** The commit of the target branch that a spec is compared with. */
export const targetOf = (s: Snapshot) => s.target ?? s.refs.start

const keep = 20
/** The pictures of this many people. */
const keepFaces = 1000

/** What the lists need of a stored version: enough to count the viewed files, without reading all its text. */
export type Brief = { refs: Refs; files: Pick<ChangedFile, 'oldPath' | 'newPath' | 'kind' | 'print'>[] }
const briefOf = (s: Snapshot): Brief => ({ refs: s.refs, files: s.files.map(({ oldPath, newPath, kind, print }) => ({ oldPath, newPath, kind, ...(print && { print }) })) })

/** The version that the user reviewed last. `after` is the last note that GitLab had then: a decision after it is a newer review. */
export type StoredReview = { refs: Refs; after: number }

/** Everything that stays on this computer. Only this file knows the database. */
export function openStore(folder: string) {
  mkdirSync(folder, { recursive: true, mode: 0o700 })
  chmodSync(folder, 0o700)
  const file = join(folder, 'cairn.db')
  const db = new DatabaseSync(file)
  chmodSync(file, 0o600)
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
  }
  const together = (work: () => void) => {
    db.exec('BEGIN')
    try {
      work()
      db.exec('COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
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
    close: () => db.close(),
  }
}
export type Store = ReturnType<typeof openStore>
