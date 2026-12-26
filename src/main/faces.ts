import type { Store } from './store'

/**
 * The pictures of people. GitLab gives an address with every person. Only this file reads it: a screen asks by the number of the person,
 * and gets a picture or nothing. An uploaded picture on gitlab.com needs no login, so the login never goes along:
 * https://gitlab.com/gitlab-org/gitlab/-/blob/master/app/controllers/uploads_controller.rb
 */

const gitlabCom = 'https://gitlab.com'
const day = 24 * 60 * 60_000
/** GitLab takes no picture larger than this. */
export const faceLimit = 200 * 1024
/** Twice the size on the screen. GitLab makes it small for the widths that it knows, and this is one of them. */
const width = 64
/** Without an answer, or after "too many requests", no picture is asked for this long. */
const rest = 5 * 60_000

/** `picture` is null when there is none to show. `checked` is 0 until GitLab answered. */
export type StoredFace = { path: string; picture: string | null; checked: number }

/** The path of a picture that somebody uploaded to gitlab.com. Any other place, such as Gravatar, would see who the user reads and when. */
export function uploadOf(address: unknown): string | undefined {
  if (typeof address !== 'string' || address.length > 1000) return
  const url = URL.parse(address, gitlabCom)
  if (url?.origin !== gitlabCom || url.username || url.password) return
  // Without the rest of the address: its number changes with everything that the person does.
  return /^\/uploads\/-\/system\/user\/avatar\/\d+\/[^/]+$/.test(url.pathname) ? url.pathname : undefined
}

/** The first bytes say what it is, not GitLab. An SVG is a program too, so that is not a picture here. */
export function rasterType(b: Buffer): string | undefined {
  const words = (from: number, to: number) => b.toString('latin1', from, to)
  if (words(0, 8) === '\x89PNG\r\n\x1a\n') return 'image/png'
  if (words(0, 3) === '\xff\xd8\xff') return 'image/jpeg'
  if (['GIF87a', 'GIF89a'].includes(words(0, 6))) return 'image/gif'
  if (words(0, 4) === 'RIFF' && words(8, 12) === 'WEBP') return 'image/webp'
}

/** Undefined when it is larger than the limit. It stops reading then. */
export async function bodyOf(answer: Response, limit: number): Promise<Buffer | undefined> {
  const parts: Uint8Array[] = []
  let size = 0
  if (answer.body) for await (const part of answer.body) {
    if ((size += part.length) > limit) return
    parts.push(part)
  }
  return Buffer.concat(parts)
}

/** The picture, null when there is none to show, or how long to wait when GitLab has no time. */
async function read(address: string): Promise<{ picture: string | null } | { wait: number }> {
  try {
    // No login goes along, and cairn follows no other address.
    const answer = await fetch(address, { credentials: 'omit', redirect: 'manual', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(20_000) })
    if (answer.status !== 200) {
      void answer.body?.cancel().catch(() => {})
      const wait = Number(answer.headers.get('retry-after')) * 1000
      return answer.status === 429 || answer.status >= 500 ? { wait: Math.max(rest, Math.min(wait || 0, day)) } : { picture: null }
    }
    const body = await bodyOf(answer, faceLimit)
    const type = body && rasterType(body)
    return { picture: type ? `data:${type};base64,${body.toString('base64')}` : null }
  } catch {
    return { wait: rest }
  }
}

type Options = {
  store: Pick<Store, 'face' | 'putFaces' | 'dropFaces'>
  /** Does the work when nobody else asks GitLab anything. */
  last<T>(work: () => Promise<T>): Promise<T>
  /** Tells the screen that somebody has another picture now, or none. */
  show(person: number, picture: string | null): void
  /** Only tests change this. */
  server?: string
}

export function createFaces({ store, last, show, server = gitlabCom }: Options) {
  const known = new Map<number, StoredFace | undefined>()
  /** The people that a screen showed. Nobody else is asked for. */
  const wanted = new Set<number>()
  const asking = new Set<number>()
  const unsaved = new Map<number, StoredFace | undefined>()
  let heard = new Map<number, unknown>()
  let signedOut = false
  /** Another one after signing out. */
  let generation = 0
  let pausedUntil = 0
  let timer: ReturnType<typeof setTimeout> | undefined

  function faceOf(person: number) {
    if (!known.has(person)) {
      let stored: StoredFace | undefined
      try {
        stored = store.face(person)
      } catch {
        // cairn is closing. The letter does not need the disk.
      }
      known.set(person, stored)
    }
    return known.get(person)
  }
  function save() {
    const all = [...unsaved]
    unsaved.clear()
    try {
      if (all.length) store.putFaces(all)
    } catch {
      // The disk is full, or cairn is closing. It works without these pictures.
    }
  }
  function keep(person: number, face: StoredFace | undefined) {
    known.set(person, face)
    if (!unsaved.size) setImmediate(save)
    unsaved.set(person, face)
  }

  /** One request for each person, and not again for a day. */
  async function ask(person: number) {
    const face = faceOf(person)
    const age = Date.now() - (face?.checked ?? 0)
    if (!face || signedOut || asking.has(person) || Date.now() < pausedUntil || (age >= 0 && age < day)) return
    asking.add(person)
    const own = generation
    const answer = await last(async () => (own === generation && Date.now() >= pausedUntil ? read(`${server}${face.path}?width=${width}`) : undefined))
    if (own !== generation) return
    asking.delete(person)
    if (!answer) return
    if ('wait' in answer) {
      pausedUntil = Date.now() + answer.wait
      clearTimeout(timer)
      timer = setTimeout(askAll, answer.wait + 5)
      timer.unref()
      return
    }
    const now = faceOf(person)
    // GitLab gave another address in the meantime.
    if (now?.path !== face.path) return void ask(person)
    keep(person, { path: face.path, picture: answer.picture, checked: Date.now() })
    if (answer.picture !== now.picture) show(person, answer.picture)
  }
  function askAll() {
    for (const person of wanted) void ask(person)
  }

  function learn() {
    const all = heard
    heard = new Map()
    for (const [person, address] of all) {
      const path = uploadOf(address)
      const before = faceOf(person)
      if (!path) {
        if (!before) continue
        keep(person, undefined)
        show(person, null)
        continue
      }
      // The old picture stays until the new one is there.
      if (before?.path !== path) keep(person, { path, picture: before?.picture ?? null, checked: 0 })
      if (wanted.has(person)) void ask(person)
    }
  }

  return {
    /** A person as GitLab gave it, in an answer that cairn asked for anyway. The one who asked does not wait for this. */
    hear(person: { id?: unknown; avatar_url?: unknown } | null | undefined) {
      const { id, avatar_url: address } = person ?? {}
      if (signedOut || typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0 || address === undefined) return
      if (!heard.size) setImmediate(learn)
      heard.set(id, address)
    },
    /** A screen shows this person. It gets what is on this computer, and `show` says when there is something else. */
    picture(person: number): string | null {
      wanted.add(person)
      if (signedOut) return null
      void ask(person)
      return faceOf(person)?.picture ?? null
    },
    /** After signing out, no picture stays, also not one that was on its way. */
    forget() {
      signedOut = true
      generation++
      for (const person of known.keys()) if (known.get(person)?.picture) show(person, null)
      for (const all of [known, unsaved, heard, asking]) all.clear()
      store.dropFaces()
    },
    signedIn: () => void (signedOut = false),
  }
}
export type Faces = ReturnType<typeof createFaces>
