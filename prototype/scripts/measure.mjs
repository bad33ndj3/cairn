// Measures the packaged app: start time, memory, size and scrolling. Prints JSON and writes out/numbers.json.
import { _electron } from '@playwright/test'
import { execFileSync, spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs'
import { cpus, loadavg, release, tmpdir, totalmem } from 'node:os'
import { join } from 'node:path'

const folder = join('out', readdirSync('out').find((f) => f.startsWith('cairn-prototype-')))
const bundle = join(folder, 'cairn-prototype.app')
const binary = join(bundle, 'Contents/MacOS/cairn-prototype')
const temp = () => mkdtempSync(join(tmpdir(), 'cairn-measure-'))
const wait = (ms) => new Promise((done) => setTimeout(done, ms))
const round = (n) => Math.round(n * 10) / 10
const at = (sorted, part) => round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * part))])
const kilobytes = (path) => Number(execFileSync('du', ['-sk', path], { encoding: 'utf8' }).split('\t')[0])
const env = (dir, more = {}) => ({ ...process.env, CAIRN_USER_DATA: dir, CAIRN_WINDOW: 'inactive', ...more })
const state = (dir, saved) => (mkdirSync(dir, { recursive: true }), writeFileSync(join(dir, 'state.json'), JSON.stringify(saved)))

/** From starting the process until the content is drawn. No debugger is attached. */
async function startTime(view, path, runs = 15) {
  const times = []
  const dir = temp()
  state(dir, { view })
  for (let i = 0; i < runs; i++) {
    const begin = Date.now()
    const child = spawn(binary, [], { env: env(dir, { CAIRN_PROBE: '1' }), stdio: ['ignore', 'pipe', 'ignore'] })
    const end = await new Promise((done, fail) => {
      const timer = setTimeout(() => fail(new Error('no ready signal')), 30_000)
      child.stdout.on('data', (data) => {
        const found = String(data).match(`ready ${path} ([0-9.]+)`)
        if (found) clearTimeout(timer), done(Number(found[1]))
      })
    })
    times.push(end - begin)
    const gone = new Promise((done) => child.once('exit', done))
    child.kill()
    await gone
    await wait(300)
  }
  const sorted = [...times].sort((a, b) => a - b)
  return { first: round(times[0]), median: at(sorted, 0.5), min: round(sorted[0]), max: round(sorted.at(-1)), runs }
}

async function memory(app) {
  const metrics = await app.evaluate(({ app }) => app.getAppMetrics().map((m) => ({ type: m.type, pid: m.pid, mb: m.memory.workingSetSize / 1024 })))
  // "Footprint" is the number that Activity Monitor shows. It counts shared memory once.
  let footprint
  try {
    const text = execFileSync('footprint', metrics.flatMap((m) => ['-p', String(m.pid)]), { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
    // With several processes the last line is the total, without counting shared memory twice.
    const [, size, unit] = [...text.matchAll(/Footprint: ([\d.]+) (KB|MB|GB)/g)].at(-1)
    footprint = round(Number(size) * { KB: 1 / 1024, MB: 1, GB: 1024 }[unit])
  } catch (error) {
    footprint = String(error.message).split('\n')[0]
  }
  return { processes: metrics.length, workingSetMb: round(metrics.reduce((sum, m) => sum + m.mb, 0)), footprintMb: footprint }
}

/** Frame times while a scroll runs. Wheel events come from outside the page, like from a mouse. */
async function frames(page, action) {
  await page.evaluate(() => {
    const t = (window.__t = { gaps: [], tasks: [], on: true })
    t.observer = new PerformanceObserver((list) => t.tasks.push(...list.getEntries().map((e) => e.duration)))
    t.observer.observe({ type: 'longtask' })
    let last
    requestAnimationFrame(function tick(now) {
      if (last !== undefined) t.gaps.push(now - last)
      last = now
      if (t.on) requestAnimationFrame(tick)
    })
  })
  await action()
  const { gaps, tasks } = await page.evaluate(() => ((window.__t.on = false), window.__t.observer.disconnect(), { gaps: window.__t.gaps, tasks: window.__t.tasks }))
  const sorted = [...gaps].sort((a, b) => a - b)
  return {
    frames: gaps.length, p50: at(sorted, 0.5), p95: at(sorted, 0.95), p99: at(sorted, 0.99), longest: round(sorted.at(-1) ?? 0),
    over50ms: gaps.filter((g) => g > 50).length, longTasks: tasks.length, longestTask: round(Math.max(0, ...tasks)),
  }
}

const scrollTop = (page) => page.evaluate(() => document.querySelector('.reader').scrollTop)
const wheel = (page, by, count) => async () => {
  for (let i = 0; i < count; i++) await page.mouse.wheel(0, by)
  await wait(300)
}

async function launch(saved, more) {
  const dir = temp()
  state(dir, saved)
  const app = await _electron.launch({ executablePath: binary, args: [], env: env(dir, more) })
  const page = await app.firstWindow()
  return { app, page }
}

const result = { date: new Date().toISOString(), computer: { cpu: cpus()[0].model, cores: cpus().length, memoryGb: totalmem() / 2 ** 30, darwin: release(), load: loadavg().map(round) } }
result.sizeMb = {
  app: round(kilobytes(bundle) / 1024),
  ownCode: round(kilobytes(join(bundle, 'Contents/Resources/app.asar')) / 1024),
}
result.start = { markdown: await startTime('doc', 'spec.md'), code: await startTime('code', 'src/quote-service.ts'), big: await startTime('big', 'src/big.ts', 7) }

{
  const { app, page } = await launch({ view: 'doc' })
  result.versions = await app.evaluate(() => ({ electron: process.versions.electron, chrome: process.versions.chrome, node: process.versions.node, v8: process.versions.v8 }))
  await page.getByTestId('diagram').waitFor()
  await wait(3000)
  result.memory = { markdown: await memory(app) }
  await page.locator('header').getByRole('button', { name: 'src/quote-service.ts' }).click()
  await wait(3000)
  result.memory.code = await memory(app)
  await app.close()
}

result.scroll = {}
for (const layout of ['unified', 'split']) {
  const { app, page } = await launch({ view: 'big', layout })
  await page.locator('[data-line]').first().waitFor()
  const begin = Date.now()
  await page.waitForFunction(() => document.querySelector('diffs-container').shadowRoot.querySelector('[data-line] span[style*=color]'), undefined, { timeout: 60_000 }).catch(() => {})
  const colored = Date.now() - begin
  await wait(3000)
  const before = await memory(app)
  await page.mouse.move(600, 500)
  const idle = await frames(page, () => wait(1500))
  const steady = await frames(page, wheel(page, 100, 600))
  const fast = await frames(page, wheel(page, 3000, 340))
  const bottom = await scrollTop(page)
  const height = await page.evaluate(() => document.querySelector('.reader').scrollHeight)
  const jumps = await frames(page, async () => {
    for (const part of [0.1, 0.9, 0.3, 0.7, 0.5, 0.02, 0.98, 0.4]) {
      await page.mouse.wheel(0, height * part - (await scrollTop(page)))
      await wait(250)
    }
  })
  result.scroll[layout] = { coloredAfterMs: colored, idle, steady, fast, jumps, reached: `${Math.round(bottom)} of ${height} px` }
  ;(result.memory.big ??= {})[layout] = { loaded: before, scrolled: await memory(app) }
  await app.close()
}

writeFileSync('out/numbers.json', JSON.stringify(result, null, 2))
console.log(JSON.stringify(result, null, 2))
