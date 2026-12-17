// Makes one app for this computer in out/. Not signed, only for measuring.
import { packager } from '@electron/packager'
const [folder] = await packager({
  dir: '.', out: 'out', overwrite: true, name: 'cairn-prototype', asar: true, quiet: true,
  ignore: [/^\/(src|tests|scripts|samples|out|node_modules)($|\/)/, /^\/(\.gitignore|README\.md|.*config\.(ts|json)|package-lock\.json)$/],
})
console.log(folder)
