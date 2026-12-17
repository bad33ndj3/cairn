// Only for test runs. Electron shows a window when the main process breaks. Here it goes to the log, and the app stops.
const { dialog } = require('electron')
const stop = (error) => {
  console.error('cairn: the main process broke:', error)
  process.exit(70)
}
process.on('uncaughtException', stop)
process.on('unhandledRejection', stop)
dialog.showErrorBox = (title, content) => stop(`${title}\n${content}`)
