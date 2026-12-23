// Run by Electron, not by Node: `electron scripts/icon.cjs <svg> <png>`.
// Saves a drawing of 1024 by 1024 as a PNG with a clear background. The drawing has its own margin: macOS wants the shape to be 824 of the 1024 pixels.
const { app, BrowserWindow } = require('electron')
const { readFileSync, writeFileSync } = require('node:fs')

const [svg, png] = process.argv.slice(2)
const size = 1024

app.setActivationPolicy('accessory')
app.whenReady().then(async () => {
  const window = new BrowserWindow({ width: size, height: size, useContentSize: true, show: false, frame: false, transparent: true, paintWhenInitiallyHidden: true, webPreferences: { offscreen: true } })
  const image = `data:image/svg+xml;base64,${readFileSync(svg).toString('base64')}`
  const page = `<body style="margin:0;background:transparent"><img src="${image}" width="${size}" height="${size}" style="display:block">`
  await window.loadURL(`data:text/html;base64,${Buffer.from(page).toString('base64')}`)
  await new Promise((done) => setTimeout(done, 300))
  const shot = await window.webContents.capturePage()
  const exact = shot.getSize().width === size ? shot : shot.resize({ width: size, height: size, quality: 'best' })
  writeFileSync(png, exact.toPNG())
  app.quit()
})
