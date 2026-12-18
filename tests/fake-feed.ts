import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { appendFileSync, mkdtempSync, readFileSync } from 'node:fs'
import { createServer, type IncomingHttpHeaders } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { makeFeed } from '../src/shared/updates'
import { makeApp } from './update-app'

/** The version in package.json: the one the test app runs. A release starts with a bump, so the tests never name a version. */
export const running: string = JSON.parse(readFileSync('package.json', 'utf8')).version
const [major, minor, patch] = running.split('.').map(Number)
export const higher = `${major}.${minor}.${patch + 1}`
export const lower = patch > 0 ? `${major}.${minor}.${patch - 1}` : minor > 0 ? `${major}.${minor - 1}.9` : `${major - 1}.9.9`

/** What can go wrong with a release. */
export type Fault = { id?: string; appVersion?: string; sha256?: string; damaged?: boolean; cut?: boolean; hold?: boolean }
type Reply = { status: number; body?: Buffer; cut?: boolean; hold?: boolean }

/**
 * Releases of an invented repository on 127.0.0.1, in the format of GitHub: the feed at `latest/download`, the zip of each tag at `download/v<version>`.
 * It never talks to github.com.
 */
export async function createFakeFeed() {
  const work = mkdtempSync(join(tmpdir(), 'cairn-feed-'))
  const replies = new Map<string, Reply>()
  const asked: { path: string; headers: IncomingHttpHeaders }[] = []
  const waiting: (() => void)[] = []
  const server = createServer((request, response) => {
    asked.push({ path: request.url!, headers: request.headers })
    const reply = replies.get(request.url!) ?? { status: 404 }
    const answer = () => {
      if (!reply.body) return response.writeHead(reply.status).end()
      response.writeHead(reply.status, { 'content-length': reply.body.length })
      // The connection breaks halfway through the download.
      if (reply.cut) return response.write(reply.body.subarray(0, reply.body.length >> 1), () => response.destroy())
      response.end(reply.body)
    }
    if (reply.hold) waiting.push(answer)
    else answer()
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  const repo = '/invented/cairn/releases'
  const feed = `${url}${repo}/latest/download/cairn-darwin-arm64.json`

  return {
    url,
    feed,
    asked,
    /** Paths only, in order. */
    paths: () => asked.map((a) => a.path),
    /** Makes a tiny invented cairn.app of this version, zips it as the release workflow does, and makes it the latest release. */
    publish(version: string, fault: Fault = {}) {
      const folder = mkdtempSync(join(work, `v${version}-`))
      const app = makeApp(folder, fault.appVersion ?? version, fault.id)
      // A changed file after signing: the strict check of the signature fails.
      if (fault.damaged) appendFileSync(join(app, 'Contents/MacOS/cairn'), 'changed')
      const zip = join(folder, 'cairn.zip')
      execFileSync('/usr/bin/ditto', ['-c', '-k', '--keepParent', app, zip])
      const body = readFileSync(zip)
      const path = `${repo}/download/v${version}/cairn-${version}-darwin-arm64.zip`
      const sha256 = fault.sha256 ?? createHash('sha256').update(body).digest('hex')
      replies.set(path, { status: 200, body, cut: fault.cut, hold: fault.hold })
      this.serve(makeFeed({ version, url: url + path, sha256, size: body.length }, new Date()))
      return path
    },
    /** Any feed file, also a broken one. */
    serve(json: unknown) {
      replies.set(`${repo}/latest/download/cairn-darwin-arm64.json`, { status: 200, body: Buffer.from(typeof json === 'string' ? json : JSON.stringify(json)) })
    },
    missing() {
      replies.delete(`${repo}/latest/download/cairn-darwin-arm64.json`)
    },
    /** Answers the downloads that wait. */
    letGo() {
      for (const answer of waiting.splice(0)) answer()
    },
    close: () => new Promise<void>((done) => (server.closeAllConnections(), server.close(() => done()))),
  }
}
export type FakeFeed = Awaited<ReturnType<typeof createFakeFeed>>
