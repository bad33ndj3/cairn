// Finds words on the page on the screen, and goes to them. `Find.tsx` is the bar for it.
import { useLayoutEffect, useRef, use } from 'react'
import { Covered } from './actions'
import { parseTree, plainText } from '../shared/blocks'
import type { Words } from '../shared/compare'
import { countUnits, firstFrom, hitsIn, matchAt, matcher, numberOf, partsOf, type Match, type Unit, type UnitText } from '../shared/find'

/** A unit that is on the page now. */
export type Drawn = {
  key: string
  parts: Element[]
  /** The button that shows the rest of its words. */
  opener?: Element
}
/** A page that is not drawn completely. It knows its words, and brings them on the screen. */
export type PartlyDrawn = {
  units(): Unit[]
  drawn(): Drawn[]
  /** False: not yet, ask again in the next frame. */
  bring(key: string): boolean
}

let partly: PartlyDrawn | undefined
export function usePartlyDrawn(page: PartlyDrawn) {
  const now = useRef(page)
  now.current = page
  // A screen that another one covers is not on the screen to find in.
  const covered = use(Covered)
  useLayoutEffect(() => {
    if (covered) return
    const own = (partly = { units: () => now.current.units(), drawn: () => now.current.drawn(), bring: (key) => now.current.bring(key) })
    return () => void (partly === own && (partly = undefined))
  }, [covered])
}

const held = new WeakMap<Element, () => UnitText>()
/** For `ref`: this element stands for words that are not on the page. A click on a button shows them. */
export const holds = (words: () => UnitText) => (element: Element | null) => {
  if (!element) return
  held.set(element, words)
  return () => void held.delete(element)
}

/** The words of a comment as `drawnUnits` reads them from the page. */
export const commentWords = (author: string, text: string) => `${author}\n${plainText(parseTree(text))}`

const threadParts = ':scope > .one-line, :scope > .card-body > .comment:not([data-draft]) > header > strong, :scope > .card-body > .comment:not([data-draft]) > .text'
const draftParts = ':scope > .text, :scope > textarea, :scope > .one-line'

/** The units in a part of the page, in the order of reading. */
export function drawnUnits(root: Element): Drawn[] {
  const units: Drawn[] = []
  let other = 0
  for (const element of root.querySelectorAll<HTMLElement>('.row, [data-thread], [data-draft], .text, .card-head > strong, .talk .btn-link[title], .recent button, .outdated > pre, .same-text, .same-name, .edit-line')) {
    if (element.closest('[inert]')) continue
    const { row, thread, draft } = element.dataset
    if (row) {
      const bar = element.querySelector(':scope > .bar')
      units.push({ key: `row:${row}`, parts: [...element.querySelectorAll(':scope > .block')], opener: bar && held.has(bar) ? bar : undefined })
      const below = element.querySelector(':scope > .spec-note > button')
      if (below && held.has(below)) units.push({ key: `below:${row}`, parts: [], opener: below })
    } else if (thread) {
      const parts = [...element.querySelectorAll(threadParts)]
      // The one line of an open thread only repeats its first words.
      units.push({ key: `thread:${thread}`, parts: parts.filter((p) => !p.matches('.one-line') || held.has(p)) })
    } else if (draft) units.push({ key: `draft:${draft}`, parts: [...element.querySelectorAll(draftParts)] })
    else if (element.matches('.recent button')) units.push({ key: `other:${other++}`, parts: [...element.children] })
    else if (!element.closest('[data-thread], [data-draft]')) {
      const reason = element.closest<HTMLElement>('[data-reason]')?.dataset.reason
      units.push({ key: reason ? `reason:${reason}` : `other:${other++}`, parts: [element] })
    }
  }
  return units
}

/** A piece of text of the page. Without a text node, the element stands for it. */
type Piece = Words & { node?: Text; element?: Element }
const blocks = 'p, li, td, th, pre, h1, h2, h3, h4, h5, h6, blockquote, div, details, summary, dt, dd, button'
/** Messages and buttons of cairn between the words of the author. */
const notText = 'button, [role="status"]'

function piecesOf(parts: Element[]): Piece[] {
  const pieces: Piece[] = []
  const add = (element: Element, text: UnitText) => pieces.push(...(typeof text === 'string' ? [{ text, change: 'same' as const }] : text).map((w) => ({ ...w, element })))
  for (const part of parts) {
    if (pieces.length) pieces.push({ text: '\n', change: 'same' })
    if (part instanceof HTMLTextAreaElement) add(part, part.value)
    else if (held.has(part)) add(part, held.get(part)!())
    else {
      let block: Element | null = null
      const walker = document.createTreeWalker(part, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, (node) => {
        if (!(node instanceof Element)) return NodeFilter.FILTER_ACCEPT
        const words = held.get(node)?.() ?? (node instanceof HTMLImageElement ? node.alt : undefined)
        if (words !== undefined) return add(node, words), NodeFilter.FILTER_REJECT
        return node.matches(notText) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP
      })
      while (walker.nextNode()) {
        const node = walker.currentNode as Text
        const inside = node.parentElement!
        const own = inside.closest(blocks)
        if (block && own !== block) pieces.push({ text: '\n', change: 'same' })
        block = own
        pieces.push({ text: node.data, node, change: !inside.parentElement?.matches('.words') ? 'same' : inside.tagName === 'INS' ? 'new' : inside.tagName === 'DEL' ? 'removed' : 'same' })
      }
    }
  }
  return pieces
}
export const unitOf = (drawn: Drawn): Unit => ({ key: drawn.key, text: drawn.opener ? held.get(drawn.opener)!() : piecesOf(drawn.parts) })

/** The Cmd+F bar, while it is there. `focus`: the first match from the line with the focus. */
let bar: { open(words?: string, at?: 'focus'): void } | undefined
export const setFindBar = (now: typeof bar) => void (bar = now)
export const findOnPage = () => bar?.open()
let waiting: string | undefined
let waitTimer = 0
/** After the page shows the line of a target, the bar opens with these words, and goes on from that line. */
export function findFromLine(words: string) {
  waiting = words
  clearTimeout(waitTimer)
  // A page that cannot show the line says why. The bar opens anyway.
  waitTimer = window.setTimeout(lineShown, 3000)
}
/** The review closed before its line was shown. */
export function forgetLine() {
  waiting = undefined
  clearTimeout(waitTimer)
}
/** A page calls this when the line of a target has the focus. */
export function lineShown() {
  const words = waiting
  if (words === undefined) return
  waiting = undefined
  clearTimeout(waitTimer)
  bar?.open(words, 'focus')
}

/** Why the text of this page is not searched. */
const missing = () => document.querySelector<HTMLElement>('[data-not-searched]')?.dataset.notSearched

export type Found = { number?: number; total: number; missing?: string }

const all = 'cairn-find'
const now = 'cairn-find-now'

let open: PageSearch | undefined
/** Lines got their colors: the same words, in new elements. The matches move along at once. */
export const wordsMoved = () => open?.moved()

export class PageSearch {
  private find?: RegExp
  private units: Unit[] = []
  private total = 0
  private at?: Match
  /** Where the current match starts. With more letters, the search goes on from there. */
  private from?: { key: string; start: number }
  private page?: PartlyDrawn | Element
  private waiting = false
  private reading = 0
  private going = 0
  private outlined: Element[] = []
  private watch = new MutationObserver((changes) => {
    const from = (node: Node) => (node instanceof Element ? node : node.parentElement)
    if (changes.some((c) => !from(c.target)?.closest('.find'))) this.soon()
  })
  private stopped = new AbortController()

  constructor(private onFound: (found: Found) => void) {
    open = this
    addEventListener('input', (event) => !(event.target as Element).closest?.('.find') && this.soon(), { signal: this.stopped.signal })
  }

  /** The page changed: a comment, colors, a file that is there now. It stays where it is. */
  private soon() {
    this.reading ||= requestAnimationFrame(() => {
      this.reading = 0
      this.read()
      // The user typed while the file was loading.
      if (this.waiting && !missing()) {
        this.waiting = false
        if (this.find && this.total) this.go(firstFrom(this.units, this.find, this.top()))
      }
      this.show()
    })
  }

  type(words: string, at?: 'focus') {
    this.find = matcher(words)
    this.read()
    if (at) this.from = this.focused() ?? this.from
    if (this.find && this.total) this.go(firstFrom(this.units, this.find, this.from && this.seen(this.from.key) ? this.from : this.top()))
    else this.at = undefined
    this.waiting = !this.total && !!missing()
    this.show()
  }

  step(by: 1 | -1) {
    if (!this.find || !this.total) return
    const number = this.at && numberOf(this.units, this.at)
    const next = number ? number + by : firstFrom(this.units, this.find, this.top()) - (by < 0 ? 1 : 0)
    this.go(((next - 1 + this.total) % this.total) + 1)
    this.show()
  }

  stop() {
    if (open === this) open = undefined
    this.stopped.abort()
    this.watch.disconnect()
    cancelAnimationFrame(this.reading)
    cancelAnimationFrame(this.going)
    this.clear()
  }

  // Not on a screen that another one covers.
  private root = () => [...document.querySelectorAll('.reader, .page, .start')].find((e) => !e.closest('[inert]')) ?? null
  private drawn = () => partly?.drawn() ?? drawnUnits(this.root() ?? document.body)

  private read() {
    // The lines of a diff stand in a shadow root, where the first observer does not look.
    this.watch.disconnect()
    const options = { childList: true, subtree: true, characterData: true }
    this.watch.observe(document.getElementById('root')!, options)
    for (const host of document.querySelectorAll('diffs-container')) if (host.shadowRoot) this.watch.observe(host.shadowRoot, options)

    const page = partly ?? this.root() ?? undefined
    if (page !== this.page) {
      this.page = page
      this.at = this.from = undefined
      cancelAnimationFrame(this.going)
      document.querySelector('.find')?.removeAttribute('data-low')
    }
    this.units = !this.find ? [] : (partly?.units() ?? this.drawn().map(unitOf))
    this.total = this.find ? countUnits(this.units, this.find) : 0
    // The words of the current match are gone. The next one takes its place, but the page does not move.
    if (this.at && !numberOf(this.units, this.at)) this.at = this.total ? matchAt(this.units, firstFrom(this.units, this.find!, this.from)) : undefined
  }

  moved() {
    if (this.find) this.paint()
  }

  private show() {
    this.paint()
    this.onFound({ total: this.total, number: this.at && numberOf(this.units, this.at), missing: missing() })
  }

  private clear() {
    CSS.highlights.delete(all)
    CSS.highlights.delete(now)
    for (const element of this.outlined.splice(0)) element.removeAttribute('data-found')
  }

  private paint() {
    this.clear()
    if (!this.find) return
    const marks = { [all]: new Highlight(), [now]: new Highlight() }
    marks[now].priority = 1
    for (const unit of this.drawn()) {
      const pieces = piecesOf(unit.parts)
      hitsIn(pieces, this.find).forEach((hit, k) => {
        const current = unit.key === this.at?.key && k === this.at.k
        for (const { index, from, to } of partsOf(pieces, hit)) {
          const { node, element } = pieces[index]
          if (node) marks[current ? now : all].add(new StaticRange({ startContainer: node, startOffset: from, endContainer: node, endOffset: to }))
          else if (element && !element.matches('button') && (current || !element.hasAttribute('data-found'))) {
            element.setAttribute('data-found', current ? 'now' : '')
            this.outlined.push(element)
          }
        }
      })
    }
    for (const name of [all, now] as const) CSS.highlights.set(name, marks[name])
  }

  /** The part of the screen where the text of the page is. */
  private area() {
    const { top, bottom } = this.root()!.getBoundingClientRect()
    return { top: Math.max(top, this.root()!.querySelector('.sheet-head')?.getBoundingClientRect().bottom ?? 0), bottom }
  }
  private inArea(element: Element | undefined) {
    const box = element?.getBoundingClientRect()
    const { top, bottom } = this.area()
    return !!box?.height && box.bottom > top + 4 && box.top < bottom - 4
  }
  private seen = (key: string) => this.drawn().some((u) => u.key === key && u.parts.some((p) => this.inArea(p)))
  /** The unit with the focus, such as the line that a target opened. */
  private focused() {
    let element = document.activeElement
    while (element?.shadowRoot?.activeElement) element = element.shadowRoot.activeElement
    if (!element || element === document.body) return
    const unit = this.drawn().find((u) => u.parts.some((p) => p === element || p.contains(element) || element.contains(p)))
    return unit && { key: unit.key, start: 0 }
  }
  /** The first unit on the screen, where the user reads. */
  private top() {
    const unit = this.drawn().find((u) => u.parts.some((p) => this.inArea(p)))
    return unit && { key: unit.key, start: 0 }
  }

  /** Goes to a match. Its part can be folded or not drawn, so this can take some frames. */
  private go(number: number) {
    this.at = matchAt(this.units, number)
    const start = this.at && hitsIn(this.units.find((u) => u.key === this.at!.key)!.text, this.find!)[this.at.k].start
    this.from = this.at && { key: this.at.key, start: start! }
    cancelAnimationFrame(this.going)
    let brought = 0
    let calm = 0
    const look = (tries: number) => {
      const { at, find } = this
      if (!at || !find || tries > 180) return
      const again = () => void (this.going = requestAnimationFrame(() => look(tries + 1)))
      const unit = this.drawn().find((u) => u.key === at.key)
      if (!unit) {
        // Once more after a while, because the page can change while it goes there.
        if (tries >= brought && partly?.bring(at.key)) brought = tries + 20
        return again()
      }
      const pieces = piecesOf(unit.parts)
      const hit = hitsIn(pieces, find)[at.k]
      const parts = hit && partsOf(pieces, hit).map((p) => ({ ...p, ...pieces[p.index] }))
      const opener = hit ? parts.find((p) => p.element?.matches('button'))?.element : unit.opener
      if (opener) {
        ;(opener as HTMLElement).click()
        this.going = requestAnimationFrame(() => {
          this.read()
          // The opened part can have other names. The number is still the same.
          if (this.at?.key !== at.key || this.at.k !== at.k) this.at = matchAt(this.units, Math.min(number, this.total))
          this.show()
          look(tries + 1)
        })
        return
      }
      const first = parts?.find((p) => p.node || p.element)
      unfold(first?.node ?? first?.element)
      // Colors and heights can still arrive, so it looks a few times.
      if (!this.bringInView(first?.node ? rangeOf(first.node, first.from, first.to) : (first?.element ?? unit.parts[0]))) calm = 0
      if (calm++ < 8) again()
    }
    look(0)
  }

  /** False: it had to scroll. */
  private bringInView(what: Range | Element | undefined) {
    const root = this.root()
    if (!root || !what) return true
    const element = what instanceof Range ? what.startContainer.parentElement! : what
    const wide = element.closest('.wide')
    if (wide) {
      const [box, frame] = [what.getBoundingClientRect(), wide.getBoundingClientRect()]
      if (box.left < frame.left || box.right > frame.right) wide.scrollLeft += box.left - frame.left - frame.width / 3
    }
    const box = what.getBoundingClientRect()
    const { top, bottom } = this.area()
    const finder = document.querySelector<HTMLElement>('.find')!
    const covers = () => {
      const [box, bar] = [what.getBoundingClientRect(), finder.getBoundingClientRect()]
      return box.top < bar.bottom && box.bottom > bar.top && box.right > bar.left && box.left < bar.right
    }
    const covered = covers()
    if (box.top >= top + 8 && box.bottom <= bottom - 8 && !covered) return true
    const before = root.scrollTop
    // The page must not go back to the text it holds.
    root.dispatchEvent(new Event('cairn-go'))
    root.scrollTop += box.top - top - Math.max((bottom - top - box.height) / 2, 8)
    // At the top or the end of the page it cannot scroll further, so the bar goes to the other side.
    if (covers()) finder.toggleAttribute('data-low', what.getBoundingClientRect().top < (top + bottom) / 2)
    return root.scrollTop === before
  }
}

/** Opens the folded parts of a comment or a description around this. Its first `summary` is always on the page. */
function unfold(node: Node | undefined) {
  for (let inside = node; inside?.parentElement; inside = inside.parentElement) {
    const around = inside.parentElement
    if (around instanceof HTMLDetailsElement && around.closest('.text') && inside !== around.querySelector(':scope > summary')) around.open = true
  }
}

function rangeOf(node: Text, from: number, to: number) {
  const range = document.createRange()
  range.setStart(node, from)
  range.setEnd(node, to)
  return range
}
