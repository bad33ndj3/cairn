import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, protocol, screen, session, shell, type IpcMainEvent, type IpcMainInvokeEvent, type MenuItemConstructorOptions } from 'electron'
import { readFile } from 'node:fs/promises'
import { dirname, extname, isAbsolute, join, normalize, sep } from 'node:path'
import { lookup } from '../shared/table'
import type { CairnApi, Result } from '../shared/types'
import { releasePage } from '../shared/updates'
import { createAccounts } from './accounts'
import { accountCalls } from './calls'
import * as check from './check'
import { githubClientId } from './github-login'
import { clientId } from './oauth'
import { ProblemError } from './problem'
import { setAside, StoreError } from './store'
import { createUpdater, updateSettings, type Updater } from './updates'
import { openVaults } from './vault'

const env = process.env
// cairn always checks the certificate of GitLab. This variable is for other tools.
delete env.NODE_TLS_REJECT_UNAUTHORIZED
process.umask(0o077)
// The window cleans up a little more often, and does not keep hundreds of MB of what scrolled away. The limits in tests/speed.spec.ts guard the speed.
app.commandLine.appendSwitch('js-flags', '--max-semi-space-size=8 --heap-growing-percent=10')
if (env.CAIRN_USER_DATA) app.setPath('userData', env.CAIRN_USER_DATA)

/** Addresses outside the app that a screen tried to load. The tests read this. */
const outside: string[] = []
;(globalThis as any).__outside = outside

const rendererDir = join(import.meta.dirname, '../renderer')
// For tests: a window that nobody sees, or that does not take the focus.
const hidden = env.CAIRN_WINDOW === 'hidden'
const quiet = hidden || env.CAIRN_WINDOW === 'inactive'

// The app and the diagram frame have different hosts, so different origins.
protocol.registerSchemesAsPrivileged([{ scheme: 'cairn', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }])
app.enableSandbox()
if (quiet && process.platform === 'darwin') app.setActivationPolicy('accessory')

const csp: Record<string, string> = {
  app: "default-src 'none'; script-src 'self'; worker-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'none'; frame-src cairn://frame; base-uri 'none'; form-action 'none'",
  // The frame has an opaque origin, so 'self' does not match there.
  frame: "default-src 'none'; script-src cairn://frame; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'",
}
const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' }

async function serve(request: Request): Promise<Response> {
  const url = new URL(request.url)
  const file = normalize(join(rendererDir, decodeURIComponent(url.pathname)))
  const policy = lookup(csp, url.host)
  if (!policy || !file.startsWith(rendererDir + sep)) return new Response('Not found', { status: 404 })
  // Read with fs: net.fetch('file://…') also goes through the request filter below and is refused there.
  const body = await readFile(file).catch(() => undefined)
  if (!body) return new Response('Not found', { status: 404 })
  const headers = new Headers({
    'Content-Type': types[extname(file)] ?? 'application/octet-stream',
    'Content-Security-Policy': policy,
    'X-Content-Type-Options': 'nosniff',
  })
  if (url.host === 'frame') headers.set('Access-Control-Allow-Origin', '*')
  return new Response(new Uint8Array(body), { headers })
}

const trusted = (event: IpcMainEvent | IpcMainInvokeEvent) => {
  const frame = event.senderFrame
  return frame?.parent === null && frame.origin === 'cairn://app'
}

app.on('web-contents-created', (_, contents) => {
  contents.setWindowOpenHandler(() => ({ action: 'deny' }))
  // The page may only load itself again, as another account.
  contents.on('will-navigate', (event) => event.url !== page && event.preventDefault())
  contents.on('will-attach-webview', (event) => event.preventDefault())
})

/** Only a test may use another server: one on this computer, with its own user data. So a real login cannot end up there. */
const testServer = () => {
  const server = env.CAIRN_OAUTH_SERVER
  if (!server) return
  if (!env.CAIRN_USER_DATA || !/^http:\/\/127\.0\.0\.1:\d+$/.test(server)) throw new Error('CAIRN_OAUTH_SERVER is only for tests on this computer')
  return server
}

/** Only a test may use another keychain: a temporary one, with its own user data. So a test never touches the login keychain. */
const testKeychain = () => {
  const keychain = env.CAIRN_KEYCHAIN
  if (!keychain) return
  if (!env.CAIRN_USER_DATA || !isAbsolute(keychain) || !keychain.endsWith('.keychain-db')) throw new Error('CAIRN_KEYCHAIN is only for tests, with a temporary keychain')
  return keychain
}

function listen(updater: Updater) {
  const folder = app.getPath('userData')
  const accounts = createAccounts({
    folder,
    // A test can give its own client id. Empty means the built-in one: the login of cairn is the only way to GitLab.
    clientId: env.CAIRN_CLIENT_ID || clientId,
    vault: openVaults(testKeychain()),
    openBrowser: (url) => shell.openExternal(url),
    copyAddress: async (url) => clipboard.writeText(url),
    changed: () => window?.webContents.send('accounts:changed'),
    showFace: (account, person, picture) => window?.webContents.send('face:changed', account, person, picture),
    startAgain: (account) => void window?.loadURL(account ? `${page}?account=${account}` : page),
    server: testServer(),
    github: { clientId: githubClientId },
  })
  app.on('quit', () => accounts.close())

  const on = (name: keyof CairnApi, work: (...args: unknown[]) => unknown) =>
    ipcMain.handle(name, async (event, ...args): Promise<Result<unknown>> => {
      if (!trusted(event)) throw new Error('unknown sender')
      try {
        return { ok: true, value: await work(...args) }
      } catch (error) {
        if (error instanceof ProblemError) return { ok: false, problem: error.problem }
        // The name and place of the mistake, without any text of a merge request.
        console.error(`cairn: ${name} failed: ${error instanceof Error ? error.stack : 'unknown'}`)
        return { ok: false, problem: { kind: 'other', message: 'Something went wrong in cairn itself.' } }
      }
    })
  const tell = (name: keyof CairnApi, work: (...args: unknown[]) => void) =>
    ipcMain.on(name, (event, ...args) => {
      if (!trusted(event)) return
      try {
        work(...args)
      } catch (error) {
        // As above. There is no answer that a screen can wait for.
        console.error(`cairn: ${name} failed: ${error instanceof Error ? error.stack : 'unknown'}`)
      }
    })

  const calls = accountCalls(accounts)
  for (const { name, work } of calls.asked) on(name, work)
  for (const { name, work } of calls.told) tell(name, work)

  on('accounts', () => accounts.list())
  on('whoCanOpen', (account, link) => accounts.whoCanOpen(account, check.text(link)))
  on('signIn', async (copy) => {
    const signedIn = await accounts.signIn(copy === true)
    if (!quiet) {
      app.focus({ steal: true })
      window?.show()
    }
    return signedIn
  })
  on('removeAccount', (account, unsent) => accounts.remove(account, check.count(unsent)))
  tell('stopSignIn', () => accounts.stopSignIn())
  // The screens have no right to use the clipboard themselves.
  on('copy', (text) => (clipboard.writeText(check.text(text, 1_000_000)), null))
  tell('openLink', (url) => void shell.openExternal(check.website(url)))
  on('updates', () => updater.updates())
  tell('checkForUpdates', () => updater.check(true))
  tell('restartNow', () => updater.restartNow())
  // macOS shows this beside the page while the user makes the window larger. Another color looks like a flash.
  tell('windowColor', (color) => window?.setBackgroundColor(check.color(color)))
  tell('openReleases', () => void shell.openExternal(releasePage))
}

/** Opens what is stored, and then the window. There is no window without it, so a dialog asks the user what to do, until it opens. */
async function open(updater: Updater) {
  for (let failed = ''; ; ) {
    try {
      listen(updater)
      return createWindow()
    } catch (error) {
      if (!(error instanceof StoreError)) throw error
      console.error(`cairn: the stored file does not open: ${error.message}`)
      const { file, damaged } = error
      const buttons = ['Quit', 'Show the file', damaged ? 'Start with a new file' : 'Try again']
      const { response } = await dialog.showMessageBox({
        type: 'warning',
        message: damaged ? 'cairn cannot read what it stored on this computer' : 'cairn cannot open what it stored on this computer',
        detail: `${failed}${damaged
          ? 'This file is damaged, or made by a newer cairn. Texts that you did not send can still be in it, and in the files beside it that start with cairn.db. So keep those files together. When you start with a new file, cairn puts the old ones in a folder of their own, and removes nothing.'
          : 'Another program can have this file open, the disk can be full, or cairn has no access to it. Your texts stay in it.'}\n\n${file}`,
        buttons,
        // Return and Escape change nothing.
        defaultId: 0,
        cancelId: 0,
        noLink: true,
      })
      if (response === 0) return app.quit()
      if (response === 1) shell.showItemInFolder(file)
      if (response === 2 && damaged) {
        try {
          setAside(dirname(file))
        } catch {
          failed = 'cairn cannot move the file. Look if the disk is full.\n\n'
        }
      }
    }
  }
}

const page = 'cairn://app/index.html'
let window: BrowserWindow | undefined

function createWindow() {
  const area = screen.getPrimaryDisplay().workAreaSize
  const width = Number(env.CAIRN_WIDTH ?? Math.min(1440, area.width))
  const height = Number(env.CAIRN_HEIGHT ?? Math.min(1000, area.height))
  window = new BrowserWindow({
    width,
    height,
    minWidth: 600,
    minHeight: 400,
    show: false,
    paintWhenInitiallyHidden: true,
    // The theme Black. The screen gives the color of another theme as soon as it has one.
    backgroundColor: '#000000',
    title: 'cairn',
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
      backgroundThrottling: !quiet,
    },
  })
  // macOS shrinks a new window to the screen. A hidden test window keeps the size the test asks for, also on a small CI screen.
  if (hidden) window.setSize(width, height)
  window.once('ready-to-show', () => {
    if (hidden) return
    if (quiet) window?.showInactive()
    else window?.show()
  })
  window.loadURL(page)
}

// Two copies of cairn could send the same text twice.
if (!app.requestSingleInstanceLock()) app.quit()
else {
  // Started again, for example by `npm start` while the app from the Dock is open: bring the open window forward.
  app.on('second-instance', () => {
    if (!window || quiet) return
    if (window.isMinimized()) window.restore()
    window.show()
    app.focus({ steal: true })
  })
  app.whenReady().then(() => {
    protocol.handle('cairn', serve)
    // `npm start` runs the plain Electron program, so the Dock would show the Electron icon. The app from `npm run mac` has its own.
    if (!app.isPackaged && !quiet) app.dock?.setIcon(join(import.meta.dirname, '../../assets/icon.png'))
    session.defaultSession.setPermissionRequestHandler((_, __, done) => done(false))
    session.defaultSession.setPermissionCheckHandler(() => false)
    session.defaultSession.webRequest.onBeforeRequest((details, done) => {
      const local = /^(cairn|data|blob|devtools):/.test(details.url)
      if (!local) outside.push(details.url)
      done({ cancel: !local })
    })
    const updater = createUpdater(updateSettings(env), join(app.getPath('userData'), 'update'), (updates) => window?.webContents.send('updates:changed', updates))
    // The app menu of macOS, with "Check for Updates…" below "About".
    const appMenu: MenuItemConstructorOptions = {
      label: app.name,
      submenu: [
        { role: 'about' },
        { id: 'check-for-updates', label: 'Check for Updates…', click: () => updater.check(true) },
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' },
      ],
    }
    Menu.setApplicationMenu(
      Menu.buildFromTemplate([
        process.platform === 'darwin' ? appMenu : { role: 'fileMenu' },
        { role: 'editMenu' },
        { label: 'View', submenu: [{ role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }, { role: 'toggleDevTools' }] },
        { role: 'windowMenu' },
      ]),
    )
    void open(updater)
  })
  app.on('window-all-closed', () => app.quit())
}
