import { expect, test } from 'vitest'
import { fileType, type FileType } from './file-type'

const cases: Record<string, [string, FileType][]> = {
  'the extension decides': [
    ['src/delivery/worker.go', 'go'], ['src/retry.ts', 'typescript'], ['web/list.tsx', 'react-typescript'], ['web/list.jsx', 'react'], ['build.mjs', 'javascript'],
    ['data.json', 'json'], ['ci.yml', 'yaml'], ['ci.yaml', 'yaml'], ['app.toml', 'toml'], ['docs/a.md', 'markdown'], ['a.css', 'css'], ['a.html', 'html'],
    ['step.sql', 'sql'], ['run.sh', 'shell'], ['a.py', 'python'], ['a.rs', 'rust'], ['A.java', 'java'], ['parcel.proto', 'protobuf'], ['logo.png', 'image'], ['logo.svg', 'image'],
  ],
  'the full name goes before the extension': [
    ['go.mod', 'go'], ['go.sum', 'go'], ['Dockerfile', 'docker'], ['deploy/Dockerfile.dev', 'docker'], ['package.json', 'json'], ['package-lock.json', 'lock'], ['pnpm-lock.yaml', 'lock'], ['yarn.lock', 'lock'], ['Cargo.lock', 'lock'],
  ],
  'upper case makes no difference': [['README.MD', 'markdown'], ['MAIN.GO', 'go'], ['DOCKERFILE', 'docker'], ['Go.Mod', 'go'], ['Package-Lock.JSON', 'lock'], ['List.Test.TSX', 'test-react']],
  'a double extension': [
    ['types.d.ts', 'typescript'], ['retry.test.ts', 'test-typescript'], ['retry.spec.ts', 'test-typescript'], ['list.test.tsx', 'test-react'], ['list.spec.jsx', 'test-react'], ['a.test.js', 'test-javascript'],
    ['worker_test.go', 'go'], ['jquery.min.js', 'javascript'], ['a.test.json', 'json'],
  ],
  'no extension, or one cairn does not know': [
    ['LICENSE', 'file'], ['src.go/notes', 'file'], ['.gitignore', 'file'], ['.ts', 'file'], ['name.', 'file'], ['a.xyz', 'file'], ['a.constructor', 'file'], ['constructor', 'file'], ['Dockerfiles', 'file'], ['go.mod.txt', 'file'], ['test.ts', 'typescript'], ['', 'file'],
  ],
}
for (const [name, all] of Object.entries(cases)) {
  test.each(all)(`${name}: %s is %s`, (path, type) => expect(fileType(path)).toBe(type))
}
