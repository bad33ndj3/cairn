/** How `speed.spec.ts` measures. Everything runs in the real window, and times end when the screen is painted. */
import type { ElectronApplication, Page } from '@playwright/test'
import { readdirSync, readFileSync } from 'node:fs'
import { loadavg } from 'node:os'

export const measuring = !!process.env.CAIRN_MEASURE
/**
 * With `npm run measure`, most numbers come from this many runs. A check only needs a few. What happens once in a test, such as the memory
 * after scrolling, needs `CAIRN_RUNS=1` with `--repeat-each=15`.
 */
export const runs = Number(process.env.CAIRN_RUNS) || (measuring ? 15 : 3)

/** Other work on this computer. A number with a clearly higher load is not comparable. */
export const load = () => Math.round(loadavg()[0] * 10) / 10

const at = (sorted: number[], part: number) => sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * part) - 1)]
export function numbers(all: number[]) {
  const sorted = [...all].sort((a, b) => a - b)
  return { median: at(sorted, 0.5), high: at(sorted, 0.95), slowest: sorted[sorted.length - 1], runs: sorted.length }
}

/** Puts the tools in the page. After a reload they are gone. */
export const tools = (page: Page) => page.evaluate(() => {
  const w = window as any
  const painted = () => new Promise<number>((done) => requestAnimationFrame(() => {
    const { port1, port2 } = new MessageChannel()
    port1.onmessage = () => done(performance.now())
    port2.postMessage(0)
  }))
  /** Does something, and gives the time until `ready` is true and painted. `ready` is looked at after every change of the page. */
  w.timed = async (act: () => void, ready: () => unknown, limit = 60_000) => {
    const from = performance.now()
    act()
    // React draws a click at the end of its task.
    await Promise.resolve()
    while (!ready()) {
      if (performance.now() - from > limit) throw new Error(`Not there after ${limit} ms: ${ready}`)
      await new Promise((done) => setTimeout(done))
    }
    return (await painted()) - from
  }
  /** Time that the work itself takes in the window: the event, the drawing and the layout. */
  w.work = async (act: () => void) => {
    const from = performance.now()
    act()
    await Promise.resolve()
    document.body.getBoundingClientRect()
    return performance.now() - from
  }
  /** The longest time that the window could not do anything else. */
  w.blocked = () => {
    let last = performance.now()
    let most = 0
    let on = true
    const { port1, port2 } = new MessageChannel()
    port1.onmessage = () => {
      const now = performance.now()
      most = Math.max(most, now - last)
      last = now
      if (on) port2.postMessage(0)
    }
    port2.postMessage(0)
    return () => ((on = false), Math.max(most, performance.now() - last))
  }
  w.frames = () => {
    const gaps: number[] = []
    const work: number[] = []
    let last = 0
    let on = true
    // A message that comes back at once found an idle window. Everything longer was work.
    let busy = 0
    let sent = performance.now()
    const { port1, port2 } = new MessageChannel()
    port1.onmessage = () => {
      const now = performance.now()
      if (now - sent > 0.3) busy += now - sent
      sent = now
      if (on) port2.postMessage(0)
    }
    port2.postMessage(0)
    requestAnimationFrame(function tick(now) {
      if (last) {
        gaps.push(now - last)
        work.push(busy)
      }
      busy = 0
      last = now
      if (on) requestAnimationFrame(tick)
    })
    return () => ((on = false), { gaps, work })
  }
  w.type = (field: HTMLInputElement | HTMLTextAreaElement, value: string) => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')!.set!.call(field, value)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  }
})

/** Frames per second of the window now. A window that nobody draws gets one per second, and then every number is wrong. */
export const frameRate = (page: Page) => page.evaluate(() => new Promise<number>((done) => {
  let first = 0
  let n = 0
  requestAnimationFrame(function tick(now) {
    first ||= now
    if (n++ < 20) requestAnimationFrame(tick)
    else done(Math.round((1000 * (n - 1)) / (now - first)))
  })
}))

/** Scrolls with the wheel, as a person does, and gives the time between frames and the longest pause. */
export async function scroll(page: Page, by: number, count: number, what = '.reader, main .page, .start') {
  const box = (await page.locator(what).last().boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.evaluate(() => {
    const w = window as any
    w.stopFrames = w.frames()
    w.stopBlocked = w.blocked()
  })
  for (let i = 0; i < count; i++) await page.mouse.wheel(0, by)
  await page.waitForTimeout(300)
  return page.evaluate(() => ({ blocked: (window as any).stopBlocked() as number, ...((window as any).stopFrames() as { gaps: number[]; work: number[] }) }))
}

/** The memory of all processes of the app in MB. Shared memory counts once, where the system says it. */
export async function memory(app: ElectronApplication): Promise<number> {
  const all = await app.evaluate(({ app }) => app.getAppMetrics().map((m) => ({ pid: m.pid, kb: m.memory.workingSetSize })))
  if (process.platform === 'linux') {
    const own = app.process().pid!
    const children = (pid: number): number[] => [pid, ...readdirSync(`/proc/${pid}/task`).flatMap((t) => readFileSync(`/proc/${pid}/task/${t}/children`, 'utf8').trim().split(' ').filter(Boolean).flatMap((c) => children(Number(c))))]
    return children(own).reduce((sum, pid) => sum + Number(/^Pss:\s+(\d+)/m.exec(readFileSync(`/proc/${pid}/smaps_rollup`, 'utf8'))?.[1] ?? 0), 0) / 1024
  }
  if (process.platform === 'darwin') {
    const { execFileSync } = await import('node:child_process')
    try {
      const text = execFileSync('footprint', all.flatMap((m) => ['-p', String(m.pid)]), { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
      const [, size, unit] = [...text.matchAll(/Footprint: ([\d.]+) (KB|MB|GB)/g)].at(-1)!
      return Number(size) * { KB: 1 / 1024, MB: 1, GB: 1024 }[unit as 'MB']
    } catch {
      // Without `footprint`, shared memory counts more than once.
    }
  }
  return all.reduce((sum, m) => sum + m.kb, 0) / 1024
}
