#!/usr/bin/env node
// Takes the place of glab in the tests. It answers from a folder and never uses the network.
import { readFileSync } from 'node:fs'
const args = process.argv.slice(2)
const after = (name) => args[args.indexOf(name) + 1]
if (args[0] !== 'api' || !args.includes('--method') || !args.includes('--include') || after('--hostname') !== 'gitlab.example.com') {
  console.error('fake glab: unexpected call', args.join(' '))
  process.exit(1)
}
const { handle } = await import('../out/fake-gitlab.mjs')
const method = after('--method')
const path = after('--include')
const body = args.includes('--input') ? JSON.parse(readFileSync(0, 'utf8')) : undefined
if (method === 'GET' && body) process.exit(1)
const folder = process.env.CAIRN_FAKE
const delay = Number(process.env.CAIRN_FAKE_DELAY ?? 0)
if (delay) await new Promise((done) => setTimeout(done, delay))
const answer = handle(folder, method, path, body)
if (!answer) {
  console.error('Get "https://gitlab.example.com": EOF')
  process.exit(1)
}
const head = Object.entries(answer.headers ?? {}).map(([k, v]) => `${k}: ${v}\r\n`).join('')
process.stdout.write(`HTTP/2.0 ${answer.status} X\r\n${head}\r\n`)
process.stdout.write(answer.body)
process.exitCode = answer.status >= 400 ? 1 : 0
