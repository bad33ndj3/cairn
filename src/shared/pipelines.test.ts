import { describe, expect, test } from 'vitest'
import { longText } from '../../tests/rule-load'
import { countLine, dayOf, duration, firstJob, logPage, logSlice, lookOf, notRun, readLog, sourceWord, stagesOf, statusWord } from './pipelines'
import type { Job } from './types'

const job = (id: number, stage: string, status: string, more: Partial<Job> = {}): Job => ({ id, name: `job ${id}`, stage, status, allowFailure: false, ...(status !== 'manual' && status !== 'skipped' && status !== 'created' && { started: '2026-01-05T10:00:00Z' }), ...more })

describe('the words of a pipeline', () => {
  test('a status in one word, and its look', () => {
    expect(statusWord('success')).toBe('Passed')
    expect(statusWord('waiting_for_resource')).toBe('Waiting')
    expect(statusWord('something_new')).toBe('Something new')
    expect(lookOf('failed')).toBe('failed')
    expect(lookOf('failed', true)).toBe('warning')
    expect(lookOf('pending')).toBe('running')
    expect(lookOf('manual')).toBe('manual')
    expect(lookOf('canceled')).toBe('skipped')
    expect(lookOf('unknown')).toBe('waiting')
    expect([statusWord('constructor'), lookOf('constructor')]).toEqual(['Constructor', 'waiting'])
  })
  test('where it came from', () => {
    expect(sourceWord('merge_request_event')).toBe('merge request')
    expect(sourceWord('push')).toBe('branch')
    expect(sourceWord('parent_pipeline')).toBe('parent pipeline')
  })
  test('a duration as the design writes it', () => {
    expect(duration(54.2)).toBe('54s')
    expect(duration(852)).toBe('14m 12s')
    expect(duration(72)).toBe('1m 12s')
    expect(duration(3720)).toBe('1h 02m')
    expect(duration(undefined)).toBe('')
    expect(duration(-1)).toBe('')
  })
  test('the count line of all pipelines', () => {
    expect(countLine(['success', 'failed', 'failed', 'success', 'running'])).toBe('2 passed · 2 failed · 1 running')
    expect(countLine(['failed', 'manual', 'success'])).toBe('1 passed · 1 failed · 1 manual')
    expect(countLine([])).toBe('')
  })
})

describe('a job that has not run says so', () => {
  test('one sentence per reason', () => {
    expect(notRun({ status: 'manual' })).toBe('This job starts by hand. It has not run yet.')
    expect(notRun({ status: 'skipped' })).toBe('This job was skipped. It did not run.')
    expect(notRun({ status: 'created' })).toBe('This job waits for an earlier stage. It has not run yet.')
    expect(notRun({ status: 'pending' })).toBe('This job waits for a runner. It has not run yet.')
    expect(notRun({ status: 'canceled' })).toBe('This job was canceled before it started.')
    expect(notRun({ status: 'something_new' })).toBe('This job has not run yet.')
  })
  test('a job that started has a log, also when it was canceled', () => {
    expect(notRun({ status: 'canceled', started: '2026-01-05T10:00:00Z' })).toBeUndefined()
    expect(notRun({ status: 'failed' })).toBeUndefined()
    expect(notRun({ status: 'running' })).toBeUndefined()
  })
})

describe('stages', () => {
  const jobs = [job(7, 'deploy', 'manual'), job(5, 'quality', 'failed'), job(1, 'build', 'success'), job(6, 'quality', 'success'), job(2, 'build', 'success'), job(3, 'test', 'success')]
  test('in the order of their first job, with passed of all', () => {
    const stages = stagesOf(jobs)
    expect(stages.map((s) => [s.name, s.look, `${s.passed}/${s.jobs.length}`])).toEqual([
      ['build', 'passed', '2/2'],
      ['test', 'passed', '1/1'],
      ['quality', 'failed', '1/2'],
      ['deploy', 'manual', '0/1'],
    ])
    expect(stages[0].jobs.map((j) => j.id)).toEqual([1, 2])
  })
  test('a failure that is allowed is a warning; a running job wins over passed ones', () => {
    expect(stagesOf([job(1, 'lint', 'failed', { allowFailure: true }), job(2, 'lint', 'success')])[0].look).toBe('warning')
    expect(stagesOf([job(1, 'test', 'running'), job(2, 'test', 'success')])[0].look).toBe('running')
    expect(stagesOf([job(1, 'test', 'skipped'), job(2, 'test', 'skipped')])[0].look).toBe('skipped')
    expect(stagesOf([job(1, 'test', 'created')])[0].look).toBe('waiting')
  })
  test('the job to show first is the first that failed', () => {
    expect(firstJob(stagesOf(jobs))?.id).toBe(5)
    expect(firstJob(stagesOf([job(1, 'a', 'success'), job(2, 'b', 'running')]))?.id).toBe(2)
    expect(firstJob(stagesOf([job(1, 'a', 'success')]))).toBeUndefined()
  })
})

describe('the log of a job', () => {
  test('plain text: colour codes and section marks go, the colour stays as a tone', () => {
    const text = [
      'section_start:1700000000:prepare_script\r\x1b[0K\x1b[0K\x1b[36;1mPreparing environment\x1b[0;m',
      'Running on runner-1',
      'section_end:1700000001:prepare_script\r\x1b[0K',
      '\x1b[32;1m$ make test\x1b[0;m',
      'Downloading 10%\rDownloading 100%',
      '<b>not html</b>',
      '',
      '\x1b[31;1mERROR: Job failed: exit code 1\x1b[0;m',
      '',
    ].join('\r\n')
    expect(readLog(text)).toEqual([
      { text: 'Preparing environment' },
      { text: 'Running on runner-1' },
      { text: '$ make test', tone: 'success' },
      { text: 'Downloading 100%' },
      { text: '<b>not html</b>' },
      { text: '' },
      { text: 'ERROR: Job failed: exit code 1', tone: 'danger' },
    ])
  })
  test('a line keeps its words around a section mark, and only the last words after a carriage return', () => {
    const start = 'section_start:1:a\r\x1b[0K'
    expect(readLog(`one ${start}two`)).toEqual([{ text: 'one two' }])
    expect(readLog(`10%\r20%\r${start}30%${start}40%`)).toEqual([{ text: '30%40%' }])
    expect(readLog(`${start}10%\r`)).toEqual([{ text: '' }])
    expect(readLog('section_start:1:a')).toEqual([{ text: 'section_start:1:a' }])
  })
  test('red wins from green, among other codes too', () => {
    const tone = (codes: string) => readLog(`\x1b[${codes}ma\x1b[0m`)[0].tone
    expect(['31', '1;91', '0;31;1', '32', '1;92;4', '33', '131', ''].map(tone)).toEqual(['danger', 'danger', 'danger', 'success', 'success', undefined, undefined, undefined])
    expect(readLog('\x1b[32ma\x1b[31mb')).toEqual([{ text: 'ab', tone: 'danger' }])
  })
  test.each(longText().logs)('a line of a megabyte: %s', (_, text) => expect(readLog(text)).toEqual([{ text }]))
  test('the end comes first, then a page before it', () => {
    expect(logSlice(10_000)).toEqual({ from: 10_000 - logPage, to: 10_000 })
    expect(logSlice(10_000, 9_500)).toEqual({ from: 9_000, to: 9_500 })
    expect(logSlice(10_000, 200)).toEqual({ from: 0, to: 200 })
    expect(logSlice(30)).toEqual({ from: 0, to: 30 })
    expect(logSlice(30, 99)).toEqual({ from: 0, to: 30 })
  })
})

describe('commits by day', () => {
  const now = new Date(2026, 0, 7, 15)
  test('today, yesterday, or the date', () => {
    expect(dayOf(new Date(2026, 0, 7, 9).toISOString(), now)).toBe('Today')
    expect(dayOf(new Date(2026, 0, 6, 23).toISOString(), now)).toBe('Yesterday')
    expect(dayOf(new Date(2026, 0, 2, 12).toISOString(), now)).toBe('2 Jan 2026')
    expect(dayOf('', now)).toBe('Unknown day')
  })
})
