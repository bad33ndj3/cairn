// The pictures of people. Every person is asked once for each account, however many cards show them. The main process has the pictures.
import { useSyncExternalStore } from 'react'
import type { AccountKey } from '../shared/account'
import { callsOf, useAccount } from './account'

function newFace(account: AccountKey, person: number) {
  const listeners = new Set<() => void>()
  let picture: string | undefined
  let turn = 0
  const put = (next: string | undefined) => {
    if (next === picture) return
    picture = next
    for (const listener of listeners) listener()
  }
  /** The letter stays until the picture can be drawn at once. A broken one never takes its place. */
  async function take(next: string | null) {
    const own = ++turn
    const image = new Image()
    if (next) image.src = next
    const good = !!next && (await image.decode().then(() => true, () => false))
    if (own === turn) put(good ? next : undefined)
  }
  let asked = false
  return {
    take,
    read: () => picture,
    subscribe(listener: () => void) {
      listeners.add(listener)
      // GitLab always gives a number. Without one, there is nothing to ask.
      if (!asked && person > 0) {
        asked = true
        // Something newer can have come in between.
        void callsOf(account).face(person).then((a) => (a.ok && turn === 0 ? take(a.value) : undefined))
      }
      return () => void listeners.delete(listener)
    },
  }
}

const faces = new Map<string, ReturnType<typeof newFace>>()
function faceOf(account: AccountKey, person: number) {
  const key = `${account} ${person}`
  const face = faces.get(key) ?? newFace(account, person)
  faces.set(key, face)
  return face
}
window.cairn.onFace((account, person, picture) => void faceOf(account, person).take(picture))

/** The picture of this person. Undefined while there is none: then the letter stands there. */
export function useFace(person: number): string | undefined {
  const { subscribe, read } = faceOf(useAccount(), person)
  return useSyncExternalStore(subscribe, read)
}
