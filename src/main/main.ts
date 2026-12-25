import { app, BrowserWindow, clipboard, ipcMain, Menu, protocol, screen, session, shell, type IpcMainEvent, type IpcMainInvokeEvent, type MenuItemConstructorOptions } from 'electron'
import { readFile } from 'node:fs/promises'
import { extname, isAbsolute, join, normalize, sep } from 'node:path'
import type { CairnApi, Result } from '../shared/types'
import { choose, projectChoices } from '../shared/settings'
import { releasePage } from '../shared/updates'
import * as check from './check'
import { createFaces, type Faces } from './faces'
import { createGitLab } from './gitlab'
import { createJobLogs } from './logs'
import { clientId, createOAuth, oauthHost } from './oauth'
import { ProblemError } from './problem'
import { createOverview } from './overview'
import { createReviews } from './reviews'
import { openStore } from './store'
import { createUpdater, updateSettings, type Updater } from './updates'
import { openVault } from './vault'

const env = process.env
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

const trusted = (event: IpcMainEvent | IpcMainInvokeEvent) => {
  const frame = event.senderFrame
  return frame?.parent === null && frame.origin === 'cairn://app'
}

app.on('web-contents-created', (_, contents) => {
  contents.setWindowOpenHandler(() => ({ action: 'deny' }))
  contents.on('will-navigate', (event) => event.preventDefault())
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
  const store = openStore(app.getPath('userData'))
  const vault = openVault(app.getPath('userData'), testKeychain())
  const server = testServer()
  // A test can give its own client id. Empty means the built-in one: the login of cairn is the only way to GitLab.
  const oauth = createOAuth({ clientId: env.CAIRN_CLIENT_ID || clientId, vault, openBrowser: (url) => shell.openExternal(url), server })
  // It refuses every host other than gitlab.com before a request goes out.
  const gitlab = createGitLab(oauth.send, (person) => faces.hear(person))
  const faces: Faces = createFaces({ store, last: gitlab.last, server, show: (person, picture) => window?.webContents.send('face:changed', person, picture) })
  const reviews = createReviews(gitlab, store)
  const overview = createOverview(gitlab, store)
  // The key of the login can take a moment. Ask for it now, while the window is made.
  void oauth.login().catch(() => {})
  const jobLog = createJobLogs(gitlab)
  app.on('quit', () => store.close())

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
      if (trusted(event)) work(...args)
    })

  on('login', () => oauth.login())
  on('signIn', async () => {
    await oauth.signIn()
    gitlab.forgetPeople()
    // It can be someone else now.
    overview.forget()
    reviews.forgetAhead()
    reviews.signedIn()
    faces.signedIn()
    if (!quiet) {
      app.focus({ steal: true })
      window?.show()
    }
    return oauth.login()
  })
  tell('stopSignIn', () => oauth.stopSignIn())
  on('signOut', async () => {
    faces.forget()
    overview.forget()
    reviews.forgetAhead()
    const sure = await oauth.signOut()
    // An answer that was on its way.
    overview.forget()
    reviews.forgetAhead()
    gitlab.forgetPeople()
    return sure
  })
  on('recent', () => reviews.recent())
  on('overview', () => overview())
  on('overviewStates', () => overview.states())
  on('overviewSoon', () => overview.soon())
  on('lastOverview', async () => ((await oauth.login()) === 'out' ? null : overview.last()))
  // The screen says when the list is on it. A hidden window reads nothing ahead.
  tell('listShown', () => reviews.visitAhead(overview.top()))
  on('open', (link) => reviews.begin(check.text(link)))
  on('confirm', (ref) => reviews.confirm(check.ref(ref)))
  on('refresh', (ref) => reviews.refresh(check.ref(ref)))
  on('look', (ref) => reviews.look(check.ref(ref)))
  on('file', (ref, at, path, reviewed) => reviews.file(check.ref(ref), check.version(at), check.text(path), check.yes(reviewed)))
  on('since', (ref, at) => reviews.since(check.ref(ref), check.version(at)))
  tell('readAhead', (ref, at, paths) => reviews.readAhead(check.ref(ref), check.version(at), check.paths(paths)))
  on('unseen', (ref, at) => reviews.unseen(check.ref(ref), check.version(at)))
  on('happened', (ref, at, thread) => reviews.happened(check.ref(ref), check.version(at), check.id(thread)))
  on('find', (ref, at, paths) => reviews.find(check.ref(ref), check.version(at), check.paths(paths)))
  on('sizes', (ref, at, path) => reviews.sizes(check.ref(ref), check.version(at), check.text(path)))
  on('image', (ref, at, path, side, source) => reviews.image(check.ref(ref), check.version(at), check.text(path), check.side(side), check.text(source)))
  on('outsideImage', (url) => reviews.outsideImage(check.website(url)))
  on('face', (person) => faces.picture(check.number(person)))
  on('saveDraft', (ref, draft) => reviews.saveDraft(check.ref(ref), check.draft(draft)))
  on('deleteDraft', (ref, id) => reviews.deleteDraft(check.ref(ref), check.id(id)))
  on('send', (ref, id, asFile) => reviews.send(check.ref(ref), check.id(id), check.yes(asFile)))
  on('add', (ref, id, asFile) => reviews.add(check.ref(ref), check.id(id), check.yes(asFile)))
  on('finish', (ref, at, decision, seen, anyway) => reviews.finish(check.ref(ref), check.version(at), check.decision(decision), check.seen(seen), check.yes(anyway)))
  on('takeBack', (ref) => reviews.takeBack(check.ref(ref)))
  on('merge', (ref, at, how) => reviews.merge(check.ref(ref), check.version(at), check.howToMerge(how)))
  // The screens have no right to use the clipboard themselves.
  on('copy', (text) => (clipboard.writeText(check.text(text, 1_000_000)), null))
  on('resolve', (ref, thread, resolved) => reviews.resolve(check.ref(ref), check.id(thread), check.yes(resolved)))
  on('mark', (ref, at, paths, viewed, as) => reviews.mark(check.ref(ref), check.version(at), check.files(paths), check.yes(viewed), as === undefined ? undefined : check.text(as)))
  on('searchText', (ref, at, words) => reviews.searchText(check.ref(ref), check.version(at), check.words(words)))
  tell('stopSearch', (ref) => reviews.stopSearch(check.ref(ref)))
  tell('saveProgress', (ref, progress) => reviews.saveProgress(check.ref(ref), check.progress(progress)))
  on('knownText', async (ref, at, path) => reviews.knownText(check.ref(ref), check.version(at), check.text(path)))
  tell('openLink', (url) => void shell.openExternal(check.website(url)))
  on('projects', () => projectChoices(store.projects()))
  on('chooseProject', (name, on) => {
    store.putProjects(choose(store.projects(), check.text(name, 1000), check.yes(on)))
    return projectChoices(store.projects())
  })
  on('checkConnection', () => {
    gitlab.forgetPeople()
    return gitlab.me(oauthHost)
  })
  // Commits and pipelines only read.
  on('commitList', (ref) => gitlab.commits(check.ref(ref)))
  on('commitChanges', (ref, sha) => gitlab.commitChanges(check.ref(ref), check.id(sha)))
  on('pipelines', (ref) => gitlab.pipelines(check.ref(ref)))
  on('pipeline', (ref, id) => gitlab.pipeline(check.ref(ref), check.number(id)))
  on('jobLog', (ref, job, before) => jobLog(check.ref(ref), check.number(job), check.maybeLine(before)))
  on('updates', () => updater.updates())
  tell('checkForUpdates', () => updater.check(true))
  tell('restartNow', () => updater.restartNow())
  // macOS shows this beside the page while the user makes the window larger. Another color looks like a flash.
  tell('windowColor', (color) => window?.setBackgroundColor(check.color(color)))
  tell('openReleases', () => void shell.openExternal(releasePage))
}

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
  window.loadURL('cairn://app/index.html')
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
    listen(updater)
    createWindow()
  })
  app.on('window-all-closed', () => app.quit())
}
