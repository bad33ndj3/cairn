import { gitlab } from './connection'
import type { MrRef } from './types'
import { wordsOf } from './words'

const part = /^[\p{L}\p{N}_][\p{L}\p{N}_.-]*$/u

/** What cairn says about a link to another server than gitlab.com. */
export const onlyGitLabCom = `cairn works with gitlab.com only for now. Other ${wordsOf.gitlab.name} servers come later.`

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
/** What cairn says about a link that it cannot open. Nobody knows of which service it is, so there is an example of each one instead of a name. */
export const notALink = `cairn does not know this link. It opens a link such as ${linkOf({ host: gitlab.host, project: 'group/project', iid: 12 })}`
/** The link to one comment. Undefined when the number is not one of a comment in GitLab. */
export const noteLinkOf = (ref: MrRef, note: number) => (Number.isSafeInteger(note) && note > 0 && note < 1e15 ? `${linkOf(ref)}#note_${note}` : undefined)
export const keyOf = (ref: MrRef) => `${ref.host}/${ref.project}!${ref.iid}`

export type Target = { kind: 'website'; url: string } | { kind: 'file'; path: string; heading?: string } | { kind: 'heading'; heading: string }

/** A path from the top of the repository. Undefined when it leaves the repository, or is the top itself. */
function resolve(path: string, from: string) {
  const parts = path.startsWith('/') ? [] : from.split('/').slice(0, -1)
  for (const part of path.split('/')) {
    if (part === '..') {
      if (!parts.length) return
      parts.pop()
    } else if (part && part !== '.') parts.push(part)
  }
  return parts.join('/') || undefined
}

/** The files that words between backticks can mean, the best one first. Most words are not a path at all. */
export function pathsOf(words: string, from: string): string[] {
  const path = words.trim().replace(/(?:(?::\d+){1,2}(?:-\d+)?|#L\d+(?:-L?\d+)?)$/, '')
  if (!path || path.length > 300 || /[\n\0]|\/\/|(^|\/)\.{0,2}$/.test(path)) return []
  const found = [...(/^\.\.?\//.test(path) ? [] : [resolve(`/${path}`, from)]), ...(path.startsWith('/') ? [] : [resolve(path, from)])]
  return [...new Set(found.filter((p) => p !== undefined))]
}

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
  const full = resolve(path, from)
  return full ? { kind: 'file', path: full, ...(heading && { heading }) } : undefined
}

/** The name of a heading in a link, made like GitLab does. */
export const slugOf = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').trim().replace(/\s/g, '-')
