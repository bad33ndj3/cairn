import type { MrRef } from './types'

const part = /^[\p{L}\p{N}_][\p{L}\p{N}_.-]*$/u

/** Reads a link to a merge request, or to a part of it. */
export function parseLink(text: string): (MrRef & { note?: number }) | undefined {
  let url: URL
  try {
    url = new URL(text.trim())
  } catch {
    return
  }
  if (!/^https?:$/.test(url.protocol) || url.username || url.password) return
  let path: string
  try {
    path = decodeURIComponent(url.pathname)
  } catch {
    return
  }
  const match = /^\/(.+?)(?:\/-)?\/merge_requests\/([1-9]\d{0,9})(?:\/.*)?$/.exec(path)
  if (!match) return
  const parts = match[1].split('/')
  if (parts.length < 2 || !parts.every((p) => part.test(p))) return
  const note = /^#note_(\d{1,15})$/.exec(url.hash)
  return { host: url.host, project: match[1], iid: Number(match[2]), ...(note && { note: Number(note[1]) }) }
}

export const linkOf = (ref: MrRef) => `https://${ref.host}/${ref.project}/-/merge_requests/${ref.iid}`
export const keyOf = (ref: MrRef) => `${ref.host}/${ref.project}!${ref.iid}`
