// Only for test runs. Electron shows a window when the main process breaks. Here it goes to the log, and the app stops.
const { dialog } = require('electron')
const stop = (error) => {
  console.error('cairn: the main process broke:', error)
  process.exit(70)
}
process.on('uncaughtException', stop)
process.on('unhandledRejection', stop)
// Without a keychain of the test, the login would go to the login keychain of the person who runs the tests.
if (process.platform === 'darwin' && !process.env.CAIRN_KEYCHAIN) stop('a test without CAIRN_KEYCHAIN')
dialog.showErrorBox = (title, content) => stop(`${title}\n${content}`)
// cairn never notifies and never bounces the Dock, also not about an update. It asks one thing in a dialog, and `answer-dialog.cjs` is for the test of that.
for (const name of ['showMessageBox', 'showMessageBoxSync', 'showOpenDialog', 'showOpenDialogSync', 'showSaveDialog', 'showSaveDialogSync']) dialog[name] = () => stop(`unexpected dialog: ${name}`)
const { app, Notification } = require('electron')
Notification.prototype.show = () => stop('unexpected notification')
if (app.dock) app.dock.bounce = () => stop('unexpected bounce of the Dock icon')

// Never use the desktop clipboard or launch a browser from a test.
const { clipboard, shell } = require('electron')
let copied = ''
clipboard.writeText = (text) => { copied = text }
clipboard.readText = () => copied
shell.openExternal = async () => stop('unexpected external link')

// Chromium's resolver rules do not apply to fetch in the main process.
const localFetch = globalThis.fetch
globalThis.blocked = []
globalThis.fetch = async (input, options) => {
  const url = new URL(input.url ?? input)
  if (url.origin !== process.env.CAIRN_OAUTH_SERVER || url.hostname !== '127.0.0.1') {
    globalThis.blocked.push(url.href)
    throw new Error('Offline test')
  }
  return localFetch(input, options)
}
