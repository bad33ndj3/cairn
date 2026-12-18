import { chmodSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { StoredDraft } from '../shared/pending'
import type { Mark, Marks, Progress, Recent, Refs, Snapshot } from '../shared/types'

/** The commit of the target branch that a spec is compared with. */
export const targetOf = (s: Snapshot) => s.target ?? s.refs.start

const keep = 20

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
  }
  return {
    snapshot: (mr: string) => read<Snapshot>(sql.getContent.get(mr, 'snapshot')),
    putSnapshot: (mr: string, s: Snapshot) => void sql.putContent.run(mr, 'snapshot', JSON.stringify(s)),
    file: (mr: string, commit: string, path: string) => read<string>(sql.getContent.get(mr, `file:${commit}:${path}`)),
    putFile: (mr: string, commit: string, path: string, text: string) => void sql.putContent.run(mr, `file:${commit}:${path}`, JSON.stringify(text)),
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
    putMark: (mr: string, path: string, mark: Mark) => void sql.putMark.run(mr, path, JSON.stringify(mark)),
    dropMark: (mr: string, path: string) => void sql.dropMark.run(mr, path),
    recent: () => (sql.recent.all() as unknown[]).map((row) => read<Recent>(row)!),
    putRecent: (mr: string, recent: Recent) => void sql.putRecent.run(mr, JSON.stringify(recent), Date.parse(recent.opened)),
    close: () => db.close(),
  }
}
export type Store = ReturnType<typeof openStore>
