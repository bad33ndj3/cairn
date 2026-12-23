/** The type of a file, only from its name. It picks an icon; the colors of the code have their own list in `highlight.ts`. */
const names = {
  go: 'go.mod go.sum go.work go.work.sum',
  docker: 'dockerfile containerfile',
  lock: 'package-lock.json npm-shrinkwrap.json pnpm-lock.yaml bun.lockb',
}
const extensions = {
  go: 'go',
  typescript: 'ts mts cts',
  'react-typescript': 'tsx',
  javascript: 'js mjs cjs',
  react: 'jsx',
  'test-typescript': 'test.ts spec.ts test.mts spec.mts test.cts spec.cts',
  'test-react': 'test.tsx spec.tsx test.jsx spec.jsx',
  'test-javascript': 'test.js spec.js test.mjs spec.mjs test.cjs spec.cjs',
  json: 'json jsonc json5',
  yaml: 'yaml yml',
  toml: 'toml',
  markdown: 'md markdown mdx',
  css: 'css',
  html: 'html htm',
  sql: 'sql',
  shell: 'sh bash zsh',
  python: 'py pyi',
  rust: 'rs',
  java: 'java',
  docker: 'dockerfile',
  protobuf: 'proto',
  image: 'png jpg jpeg gif webp avif bmp ico svg tif tiff',
  lock: 'lock',
}
export type FileType = keyof typeof names | keyof typeof extensions | 'file'

const lookup = (list: Record<string, string>) => new Map(Object.entries(list).flatMap(([type, all]) => all.split(' ').map((one) => [one, type as FileType])))
const byName = lookup(names)
const byExtension = lookup(extensions)

/** The full name first, then the longest extension that cairn knows. Upper and lower case are the same. */
export function fileType(path: string): FileType {
  const name = path.slice(path.lastIndexOf('/') + 1).toLowerCase()
  if (name.startsWith('dockerfile.')) return 'docker'
  // A dot at the start makes a hidden file, not an extension.
  const parts = name.split('.').slice(name.startsWith('.') ? 2 : 1)
  return byName.get(name) ?? byExtension.get(parts.slice(-2).join('.')) ?? byExtension.get(parts.at(-1) ?? '') ?? 'file'
}
