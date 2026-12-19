import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * A tiny invented cairn.app for the updater: a copy of /usr/bin/true with an Info.plist, signed ad hoc as a release is.
 * It is never opened. It only has to unpack and pass `codesign --verify`.
 */
export function makeApp(folder: string, version: string, id = 'app.cairn') {
  const app = join(folder, 'cairn.app')
  mkdirSync(join(app, 'Contents/MacOS'), { recursive: true })
  copyFileSync('/usr/bin/true', join(app, 'Contents/MacOS/cairn'))
  const keys = { CFBundleIdentifier: id, CFBundleExecutable: 'cairn', CFBundleName: 'cairn', CFBundlePackageType: 'APPL', CFBundleShortVersionString: version, CFBundleVersion: version }
  const entries = Object.entries(keys).map(([k, v]) => `<key>${k}</key><string>${v}</string>`).join('')
  writeFileSync(join(app, 'Contents/Info.plist'), `<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict>${entries}</dict></plist>\n`)
  execFileSync('/usr/bin/codesign', ['--force', '--sign', '-', app], { stdio: 'ignore' })
  return app
}
