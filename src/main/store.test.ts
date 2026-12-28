import { copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, renameSync, truncateSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { describe, expect, test, vi } from 'vitest'
import { openStore, setAside, StoreError } from './store'

const newFolder = () => mkdtempSync(join(tmpdir(), 'cairn-store-'))
const failure = (folder: string) => {
  try {
    openStore(folder)
  } catch (error) {
    return error as StoreError
  }
}

describe('Damaged database', () => {
  const wrong = 'These are not the words of a database. '.repeat(300)
  /** As after a computer that stopped at once: the last text is only in the second file. */
  const stored = () => {
    const from = newFolder()
    const store = openStore(from)
    for (let i = 0; i < 300; i++) store.putFile('mr', 'commit', `file ${i}`, 'words '.repeat(50))
    store.close()
    const again = openStore(from)
    again.putDraft('mr', { id: 'text', text: 'A text that is not sent' } as never)
    const folder = newFolder()
    for (const name of ['cairn.db', 'cairn.db-wal']) copyFileSync(join(from, name), join(folder, name))
    again.close()
    return folder
  }
  test.each([
    ['the start is not a database', (file: string) => writeFileSync(file, wrong)],
    ['a part is gone', (file: string) => (truncateSync(file, 6000), writeFileSync(`${file}-wal`, ''))],
    ['both files are not a database', (file: string) => (writeFileSync(file, wrong), writeFileSync(`${file}-wal`, wrong))],
  ])('%s: cairn says so, and opening and closing it takes nothing away', (_, damage) => {
    const folder = stored()
    const file = join(folder, 'cairn.db')
    damage(file)
    const before = [file, `${file}-wal`].map((f) => readFileSync(f))
    // Also when the user asks more than once.
    for (let i = 0; i < 2; i++) expect(failure(folder)).toMatchObject({ file, damaged: true })
    expect(readFileSync(file).equals(before[0])).toBe(true)
    expect(readFileSync(`${file}-wal`).subarray(0, before[1].length).equals(before[1])).toBe(true)

    const kept = [file, `${file}-wal`].map((f) => readFileSync(f))
    const to = setAside(folder)
    expect(join(to, '..')).toBe(folder)
    expect(['cairn.db', 'cairn.db-wal'].map((name, i) => readFileSync(join(to, name)).equals(kept[i]))).toEqual([true, true])
    const next = openStore(folder)
    expect(next.drafts('mr')).toEqual([])
    next.close()
    expect(readFileSync(join(to, 'cairn.db')).equals(before[0])).toBe(true)
  })
  test.each([
    ['the first file is gone', 'cairn.db-wal', (file: string) => renameSync(file, `${file}.moved`)],
    ['the first file was damaged, and the user moved it away', 'cairn.db-wal', (file: string) => (writeFileSync(file, wrong), failure(join(file, '..')), renameSync(file, `${file}.moved`))],
    ['the first file is empty', 'cairn.db', (file: string) => truncateSync(file, 0)],
    ['the start of the second file is gone', 'cairn.db', (file: string) => writeFileSync(`${file}-wal`, readFileSync(`${file}-wal`).fill(0, 0, 32))],
  ])('Only the last changes are left: %s', (_, name, damage) => {
    const folder = stored()
    const file = join(folder, 'cairn.db')
    damage(file)
    const before = readFileSync(`${file}-wal`)
    expect(before.includes('A text that is not sent')).toBe(true)
    // Also when the user asks more than once.
    for (let i = 0; i < 2; i++) expect(failure(folder)).toMatchObject({ file: join(folder, name), damaged: true })
    expect(readFileSync(`${file}-wal`).equals(before)).toBe(true)

    const to = setAside(folder)
    expect(readFileSync(join(to, 'cairn.db-wal')).equals(before)).toBe(true)
    openStore(folder).close()
    expect(readFileSync(join(to, 'cairn.db-wal')).equals(before)).toBe(true)
  })
  test('a second file that is not there, is empty, or has only its start is normal', () => {
    const folder = stored()
    const wal = join(folder, 'cairn.db-wal')
    const texts = () => {
      const store = openStore(folder)
      const count = store.drafts('mr').length
      store.close()
      return count
    }
    expect(texts()).toBe(1)
    expect(existsSync(wal)).toBe(false)
    expect(texts()).toBe(1)
    for (const size of [0, 32]) {
      writeFileSync(wal, Buffer.alloc(size))
      expect(texts()).toBe(1)
    }
    // SQLite empties the file, and goes on with it.
    const other = new DatabaseSync(join(folder, 'cairn.db'))
    other.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    expect(texts()).toBe(1)
    other.exec('CREATE TABLE more (a)')
    expect(texts()).toBe(1)
    other.close()
  })
  test('a second damaged file gets a folder of its own', () => {
    const folder = newFolder()
    const file = join(folder, 'cairn.db')
    const places = ['one', 'two'].map((words) => {
      writeFileSync(file, words.padEnd(5000, '.'))
      return setAside(folder)
    })
    expect(places.map((to) => readFileSync(join(to, 'cairn.db'), 'utf8').slice(0, 3))).toEqual(['one', 'two'])
    expect(readdirSync(folder)).toHaveLength(2)
  })
  test('alone: another program that puts new rows beside the database, right before the lock, is noticed', () => {
    const folder = newFolder()
    const store = openStore(folder)
    const other = new DatabaseSync(join(folder, 'cairn.db'))
    const { exec } = DatabaseSync.prototype
    const spy = vi.spyOn(DatabaseSync.prototype, 'exec').mockImplementation(function (this: DatabaseSync, sql) {
      if (sql === 'BEGIN EXCLUSIVE') exec.call(other, "PRAGMA journal_mode = WAL; INSERT INTO draft VALUES ('mr', 'other', '{}')")
      return exec.call(this, sql)
    })
    const work = vi.fn()
    expect(() => store.alone(work)).toThrow('another program has the database open')
    expect(work).not.toHaveBeenCalled()
    spy.mockRestore()
    other.close()
    store.alone(work)
    expect(work).toHaveBeenCalledOnce()
    store.close()
  })
  test('what SQLite left beside the database goes along, so the new one does not get it', () => {
    const folder = newFolder()
    const names = ['cairn.db', 'cairn.db-journal', 'cairn.db-wal']
    for (const name of names) writeFileSync(join(folder, name), name)
    expect(readdirSync(setAside(folder)).sort()).toEqual(names)
    expect(readdirSync(folder)).toEqual(['damaged-1'])
  })
  test('a file that another program has, or that has no access, is not damaged', () => {
    const folder = newFolder()
    openStore(folder).close()
    const other = new DatabaseSync(join(folder, 'cairn.db'))
    other.exec('PRAGMA locking_mode = EXCLUSIVE; BEGIN EXCLUSIVE')
    expect(failure(folder)).toMatchObject({ damaged: false })
    other.close()
    openStore(folder).close()
    // There is a file where the folder should be.
    const taken = newFolder()
    writeFileSync(join(taken, 'file'), '')
    expect(failure(join(taken, 'file'))).toMatchObject({ damaged: false })
  })
})
