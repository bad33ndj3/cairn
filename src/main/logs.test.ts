import { describe, expect, test } from 'vitest'
import { logPage } from '../shared/pipelines'
import { createJobLogs, logBytes } from './logs'

const ref = { host: 'gitlab.com', project: 'parcels/api', iid: 12 }
const lines = (n: number) => Array.from({ length: n }, (_, i) => `line ${i + 1}`).join('\n') + '\n'

describe('the log of a job', () => {
  test('the end first, then the page before it from the same read', async () => {
    let reads = 0
    const jobLog = createJobLogs({ trace: async () => (reads++, { status: 200, headers: new Map(), body: Buffer.from(lines(10_000)) }) })
    const end = await jobLog(ref, 7)
    expect(end).toMatchObject({ from: 10_000 - logPage, total: 10_000 })
    expect(end.lines).toHaveLength(logPage)
    expect(end.lines.at(-1)).toEqual({ text: 'line 10000' })
    const before = await jobLog(ref, 7, end.from)
    expect(before.from).toBe(10_000 - 2 * logPage)
    expect(before.lines.at(-1)).toEqual({ text: `line ${10_000 - logPage}` })
    expect(reads).toBe(1)
    // Another job, or the end again, reads the log again.
    await jobLog(ref, 8, 100)
    await jobLog(ref, 7)
    expect(reads).toBe(3)
  })
  test('a log larger than cairn reads keeps its end, and says that the start is cut', async () => {
    const jobLog = createJobLogs({
      async trace(_, __, read) {
        const response = new Response(new ReadableStream({
          start(stream) {
            stream.enqueue(Buffer.from('first\n'))
            for (let i = 0; i < 21; i++) stream.enqueue(Buffer.alloc(1_000_000, 'x'))
            stream.enqueue(Buffer.from('\nlast\n'))
            stream.close()
          },
        }))
        const result = await read(response)
        expect(result.body.length).toBe(logBytes)
        return { status: 200, headers: new Map(), ...result }
      },
    })
    const log = await jobLog(ref, 7)
    expect(log.cut).toBe(true)
    // The line that was cut in two goes too.
    expect(log.lines.map((l) => l.text.length)).toEqual([4])
    expect(log.lines).toEqual([{ text: 'last' }])
  })
})
