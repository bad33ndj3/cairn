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

export type Target = { kind: 'website'; url: string } | { kind: 'file'; path: string; heading?: string } | { kind: 'heading'; heading: string }

/** Where a link in a text goes. Undefined for an address that cairn does not open, such as `javascript:`. */
export function targetOf(url: string, from: string): Target | undefined {
  if (/^[a-z][a-z\d+.-]*:/i.test(url) || url.startsWith('//')) {
    const full = url.startsWith('//') ? `https:${url}` : url
    return /^https?:\/\/[^/]/i.test(full) && URL.canParse(full) ? { kind: 'website', url: full } : undefined
  }
  const [address, hash] = [url.replace(/[?#].*$/s, ''), /#(.*)$/s.exec(url)?.[1]]
  let path: string
  let heading: string | undefined
  try {
    path = decodeURIComponent(address)
    heading = hash && decodeURIComponent(hash)
  } catch {
    return
  }
  if (!path) return heading ? { kind: 'heading', heading } : undefined
  const parts = path.startsWith('/') ? [] : from.split('/').slice(0, -1)
  for (const part of path.split('/')) {
    if (part === '..') {
      if (!parts.length) return
      parts.pop()
    } else if (part && part !== '.') parts.push(part)
  }
  return parts.length ? { kind: 'file', path: parts.join('/'), ...(heading && { heading }) } : undefined
}

/** The name of a heading in a link, made like GitLab does. */
export const slugOf = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').trim().replace(/\s/g, '-')
