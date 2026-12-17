import { app, BrowserWindow, ipcMain, protocol, session, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize, sep } from 'node:path'
import { emptySaved } from '../shared/place'

const env = process.env
if (env.CAIRN_USER_DATA) app.setPath('userData', env.CAIRN_USER_DATA)

// Only the tests and the measurements read these.
const probe = { outside: [] as string[], ready: {} as Record<string, number>, started: performance.timeOrigin }
;(globalThis as any).__probe = probe

const rendererDir = join(import.meta.dirname, '../renderer')
const hidden = env.CAIRN_WINDOW === 'hidden'
const quiet = hidden || env.CAIRN_WINDOW === 'inactive'

// The app and the diagram frame have different hosts, so different origins.
protocol.registerSchemesAsPrivileged([
  { scheme: 'cairn', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
])
app.enableSandbox()
if (quiet) app.setActivationPolicy('accessory')

const csp: Record<string, string> = {
  app: "default-src 'none'; script-src 'self'; worker-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; frame-src cairn://frame; base-uri 'none'; form-action 'none'",
  // The frame has an opaque origin, so 'self' does not match there.
  frame: "default-src 'none'; script-src cairn://frame; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'",
}

const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }

async function serve(request: Request): Promise<Response> {
  const url = new URL(request.url)
  const file = normalize(join(rendererDir, decodeURIComponent(url.pathname)))
  if (!csp[url.host] || !file.startsWith(rendererDir + sep)) return new Response('Not found', { status: 404 })
  // Read with fs: net.fetch('file://…') also goes through the request filter below and is refused there.
  const body = await readFile(file).catch(() => undefined)
  if (!body) return new Response('Not found', { status: 404 })
  const headers = new Headers({
    'Content-Type': types[extname(file)] ?? 'application/octet-stream',
    'Content-Security-Policy': csp[url.host],
    'X-Content-Type-Options': 'nosniff',
  })
  if (url.host === 'frame') headers.set('Access-Control-Allow-Origin', '*')
  return new Response(new Uint8Array(body), { headers })
}

const stateFile = () => join(app.getPath('userData'), 'state.json')

function trusted(event: IpcMainEvent | IpcMainInvokeEvent) {
  return event.senderFrame?.parent === null && new URL(event.senderFrame.url).host === 'app'
}

ipcMain.handle('load', (event) => {
  if (!trusted(event)) throw new Error('unknown sender')
  let saved = emptySaved
  try {
    saved = { ...emptySaved, ...JSON.parse(readFileSync(stateFile(), 'utf8')) }
  } catch {
    // First start.
  }
  return { saved, diagramDelay: Number(env.CAIRN_DIAGRAM_DELAY ?? 800) }
})
ipcMain.on('save', (event, saved) => {
  if (!trusted(event)) return
  writeFileSync(stateFile() + '.tmp', JSON.stringify(saved))
  renameSync(stateFile() + '.tmp', stateFile())
})
ipcMain.on('ready', (event, name: string) => {
  if (!trusted(event) || probe.ready[name]) return
  probe.ready[name] = performance.timeOrigin + performance.now()
  if (env.CAIRN_PROBE) console.log(`ready ${name} ${probe.ready[name]}`)
})

app.on('web-contents-created', (_, contents) => {
  contents.setWindowOpenHandler(() => ({ action: 'deny' }))
  contents.on('will-navigate', (event) => event.preventDefault())
  contents.on('will-attach-webview', (event) => event.preventDefault())
})

app.whenReady().then(() => {
  mkdirSync(app.getPath('userData'), { recursive: true })
  protocol.handle('cairn', serve)
  session.defaultSession.setPermissionRequestHandler((_, __, done) => done(false))
  session.defaultSession.webRequest.onBeforeRequest((details, done) => {
    const local = /^(cairn|data|blob|devtools):/.test(details.url)
    if (!local) probe.outside.push(details.url)
    done({ cancel: !local })
  })
  const window = new BrowserWindow({
    width: Number(env.CAIRN_WIDTH ?? 1440),
    height: Number(env.CAIRN_HEIGHT ?? 900),
    show: false,
    paintWhenInitiallyHidden: true,
    backgroundColor: '#1f1f1f',
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
      backgroundThrottling: !quiet,
    },
  })
  window.once('ready-to-show', () => {
    if (hidden) return
    if (quiet) window.showInactive()
    else window.show()
  })
  window.loadURL('cairn://app/index.html')
})
app.on('window-all-closed', () => app.quit())
