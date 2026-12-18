// Makes out/cairn.app for this Mac: Electron, with cairn inside, its name and its icon. Run it with `npm run mac`.
// It uses the tools that macOS has (plutil, sips, iconutil, ditto, codesign) and one small package, @electron/fuses.
import { flipFuses, FuseV1Options, FuseVersion } from '@electron/fuses'
import electron from 'electron'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

if (process.platform !== 'darwin') throw new Error('npm run mac only works on a Mac.')

const name = 'cairn'
const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
// Only for the tests: a copy that Playwright can start, because it keeps the switch for `--inspect` on.
const inspectable = process.env.CAIRN_MAC_INSPECT === '1'
const app = join('out', inspectable ? 'inspect' : '', `${name}.app`)
const contents = join(app, 'Contents')
const run = (command, ...args) => execFileSync(command, args, { stdio: ['ignore', 'ignore', 'inherit'] })
const plist = (file, values) => {
  for (const [key, value] of Object.entries(values)) run('plutil', '-replace', key, '-string', value, file)
}

// Start from the Electron that npm installed: the same version as `npm start`.
const electronApp = join(dirname(electron), '../..')
rmSync(app, { recursive: true, force: true })
mkdirSync(dirname(app), { recursive: true })
// The frameworks are made of links. A plain copy would break them.
cpSync(electronApp, app, { recursive: true, verbatimSymlinks: true })

// The app itself: the built files and a small package.json. The name stays "cairn", so the data folder is the same as with `npm start`.
const files = join(contents, 'Resources/app')
mkdirSync(files, { recursive: true })
cpSync('dist', join(files, 'dist'), { recursive: true })
// Only a release build gets the address of its feed. A build without it never looks for updates.
const updateFeed = process.env.CAIRN_UPDATE_FEED
if (updateFeed !== undefined && !/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/releases\/latest\/download\/cairn-darwin-arm64\.json$/.test(updateFeed)) {
  throw new Error('CAIRN_UPDATE_FEED must be https://github.com/<owner>/<repo>/releases/latest/download/cairn-darwin-arm64.json')
}
writeFileSync(join(files, 'package.json'), JSON.stringify({ name, version, type: 'module', main: 'dist/main/main.js', ...(updateFeed ? { updateFeed } : {}) }, null, 2) + '\n')
rmSync(join(contents, 'Resources/default_app.asar'))

// The icon: draw the logo, make every size, and join them into one .icns file. At 16 pixels the simple drawing is clearer.
const work = mkdtempSync(join(tmpdir(), 'cairn-icon-'))
const [big, small] = [join(work, 'icon.png'), join(work, 'small.png')]
run(electron, 'scripts/icon.cjs', 'assets/icon.svg', big)
run(electron, 'scripts/icon.cjs', 'assets/icon-small.svg', small)
const set = join(work, `${name}.iconset`)
mkdirSync(set)
for (const size of [16, 32, 128, 256, 512]) {
  for (const [pixels, suffix] of [[size, ''], [size * 2, '@2x']]) {
    run('sips', '-z', String(pixels), String(pixels), pixels <= 16 ? small : big, '--out', join(set, `icon_${size}x${size}${suffix}.png`))
  }
}
rmSync(join(contents, 'Resources/electron.icns'))
run('iconutil', '-c', 'icns', set, '--output', join(contents, `Resources/${name}.icns`))
rmSync(work, { recursive: true, force: true })

// The name. Electron looks for its helper programs by this name, so they change too.
const id = 'app.cairn'
plist(join(contents, 'Info.plist'), {
  CFBundleName: name,
  CFBundleDisplayName: name,
  CFBundleExecutable: name,
  CFBundleIdentifier: id,
  CFBundleIconFile: `${name}.icns`,
  CFBundleShortVersionString: version,
  CFBundleVersion: version,
  LSApplicationCategoryType: 'public.app-category.developer-tools',
})
// default_app.asar is gone, so the checksum of it must go too.
run('plutil', '-remove', 'ElectronAsarIntegrity', join(contents, 'Info.plist'))
renameSync(join(contents, 'MacOS/Electron'), join(contents, `MacOS/${name}`))
const frameworks = join(contents, 'Frameworks')
for (const kind of ['', ' (GPU)', ' (Plugin)', ' (Renderer)']) {
  const from = `Electron Helper${kind}`
  const to = `${name} Helper${kind}`
  const helper = join(frameworks, `${to}.app`)
  renameSync(join(frameworks, `${from}.app`), helper)
  renameSync(join(helper, 'Contents/MacOS', from), join(helper, 'Contents/MacOS', to))
  plist(join(helper, 'Contents/Info.plist'), { CFBundleName: to, CFBundleDisplayName: to, CFBundleExecutable: to, CFBundleIdentifier: `${id}.helper${kind ? `.${kind.slice(2, -1)}` : ''}` })
}

// Fuses are switches inside the Electron program. These close what a normal app never needs: it cannot start as plain Node.js, or take Node.js options from outside.
await flipFuses(join(contents, `MacOS/${name}`), {
  version: FuseVersion.V1,
  resetAdHocDarwinSignature: true,
  [FuseV1Options.RunAsNode]: false,
  [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
  [FuseV1Options.EnableNodeCliInspectArguments]: inspectable,
  [FuseV1Options.GrantFileProtocolExtraPrivileges]: false,
})

// Ad-hoc signing, with no certificate: the signature only says "these files were not changed". macOS needs one on Apple silicon.
run('codesign', '--force', '--deep', '--sign', '-', app)
run('codesign', '--verify', '--deep', '--strict', app)
console.log(`Made ${app}`)
