// The one question that cairn asks in a dialog: what to do when the stored file does not open. The test gives its answers, and reads what was asked.
const { dialog, shell } = require('electron')
const answers = JSON.parse(process.env.CAIRN_ANSWERS)
const unexpected = dialog.showMessageBox
globalThis.asked = []
dialog.showMessageBox = async (options) => {
  globalThis.asked.push(options)
  const response = options.buttons.indexOf(answers.shift())
  return response < 0 ? unexpected() : { response }
}
globalThis.shown = []
shell.showItemInFolder = (path) => void globalThis.shown.push(path)
