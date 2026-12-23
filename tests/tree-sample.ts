/** An invented merge request of 87 files in 12 folders, for the file tree. */
import type { Files } from './fake-gitlab'

/** Every file has another edit, so none of them are read together. */
const code = (name: string, version: number) => `// ${name}\nexport const version = '${name} ${version}'\n`
const add = (files: Files, folder: string, names: string[]) => {
  for (const name of names) files[`${folder}/${name}`] = { old: code(`${folder}/${name}`, 1), new: code(`${folder}/${name}`, 2) }
}
const numbered = (prefix: string, n: number, end: string) => Array.from({ length: n }, (_, i) => `${prefix}-${String(i + 1).padStart(2, '0')}${end}`)

export const large: Files = {}
const change = 'openspec/changes/retry-parcels'
large[`${change}/proposal.md`] = { new: '# Send failed parcels again\n\nA refused parcel is offered again.\n' }
large[`${change}/design.md`] = { new: '# Design\n\nThe wait grows after each attempt.\n' }
large[`${change}/tasks.md`] = { new: '# Tasks\n\n- [ ] 1.1 Count the attempts.\n' }
large[`${change}/specs/delivery/spec.md`] = { new: '# Delivery\n\n## Requirement: Attempt limit\n\nThe system SHALL offer a parcel at most 8 times.\n' }
add(large, 'src/api', numbered('route', 12, '.go'))
add(large, 'src/delivery', ['courier.go', 'queue.go', 'worker.go'])
add(large, 'src/delivery/retry', ['limit.go', 'wait.go'])
add(large, 'src/labels', numbered('label', 10, '.go'))
add(large, 'src/parcels', numbered('parcel', 14, '.go'))
add(large, 'docs', numbered('guide', 8, '.md').map((n) => n.replace('.md', '.txt')))
add(large, 'tests/delivery', numbered('case', 15, '_test.go'))
add(large, 'web/screens', numbered('screen', 12, '.tsx'))
add(large, 'migrations', numbered('step', 7, '.sql'))

/** The rows of the tree with every folder open: 12 folders. */
export const folders = [
  'docs', 'migrations', 'openspec/changes/retry-parcels', 'specs/delivery', 'src', 'api', 'delivery', 'retry', 'labels', 'parcels', 'tests/delivery', 'web/screens',
]
if (Object.keys(large).length !== 87) throw new Error(`The large sample has ${Object.keys(large).length} files`)
