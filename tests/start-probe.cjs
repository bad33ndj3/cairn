// Says when the start screen, the first rows, the list and the statuses are on the screen, without a debugger that slows the start.
// Only `speed.spec.ts` loads it. CAIRN_PROBE_ROWS and CAIRN_PROBE_STATUSES are how many there must be.
const { app } = require('electron')
const number = (name) => Number(process.env[name] ?? 0)
app.on('browser-window-created', (_, window) => {
  // As in `start` of app.ts: Linux does not draw a hidden window.
  if (process.platform === 'linux') setImmediate(() => window.showInactive())
  window.webContents.once('dom-ready', async () => {
    const found = await window.webContents.executeJavaScript(`new Promise((done) => {
      const found = {}
      const seen = new Set()
      const all = (selector) => [...document.querySelectorAll(selector)].filter((e) => e.textContent.trim() && !e.textContent.includes('Checking'))
      const looks = {
        rows: () => document.querySelector('.mr-row'),
        list: () => document.querySelectorAll('.mr-row').length === ${number('CAIRN_PROBE_ROWS')} && all('.mr-next').length === ${number('CAIRN_PROBE_ROWS')},
        statuses: () => seen.has('list') && all('.mr-status').length >= ${number('CAIRN_PROBE_STATUSES')},
        // The bar has no words while all is well. Its sign that GitLab confirmed the list: not stored, not checking, not failed.
        confirmed: () => document.querySelector('.status-bar .sb-check')?.dataset.check === 'confirmed',
      }
      const end = () => found.screen && Object.keys(looks).every((name) => found[name]) && done(found)
      const look = () => {
        for (const [name, there] of Object.entries(looks)) if (!seen.has(name) && there()) {
          seen.add(name)
          requestAnimationFrame(() => setTimeout(() => (found[name] = performance.timeOrigin + performance.now(), end())))
        }
      }
      new PerformanceObserver((list) => {
        const first = list.getEntries().find((e) => e.name === 'first-contentful-paint')
        if (first) found.screen = performance.timeOrigin + first.startTime
        end()
      }).observe({ type: 'paint', buffered: true })
      // The sign of the bar is an attribute, and on a small list nothing else changes after it.
      new MutationObserver(look).observe(document, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['data-check'] })
      look()
      setTimeout(() => done(found), 60_000)
    })`)
    console.log(`cairn-start ${JSON.stringify(found)}`)
    app.quit()
  })
})
