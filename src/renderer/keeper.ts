import type { ReadingPlace } from '../shared/types'

export type Reader = {
  scroller: HTMLElement
  /** Leave room below a field when the notes extend past the text. */
  extend?(pixels: number): void
  /** The box of the text at this place, if it is on the page now. */
  locate(place: ReadingPlace): DOMRect | undefined
  /** The first text at or below this height. */
  capture(y: number): ReadingPlace | undefined
  /** Brings the line near the screen. Only for a view that draws the visible lines, and does that after the scroll event. */
  bring?(place: ReadingPlace): void
}

const topOf = (element: Element) => element.getBoundingClientRect().top
const scrollKeys = new Set(['PageUp', 'PageDown', 'Home', 'End', ' ', 'ArrowUp', 'ArrowDown'])

/**
 * Holds one piece of text at one height.
 * Only the user moves it. Everything else that moves the text is corrected.
 */
export class PlaceKeeper {
  private held?: ReadingPlace
  /** The user went to this card. Until the user moves, it keeps its height. */
  private card?: { element: HTMLElement; top: number; sizes: ResizeObserver }
  /** The user types here. It matters more than the text beside it: a longer card above can push it away. */
  private field?: { element: Element; top: number }
  private userUntil = 0
  /** The user scrolled, and the new place is not known yet. */
  private moved = false
  private frame = 0
  private pause = 0
  private tries = 0
  private stop = new AbortController()

  constructor(
    private reader: Reader,
    private onChange: (place: ReadingPlace) => void,
  ) {
    const { scroller } = reader
    const options = { signal: this.stop.signal, passive: true, capture: true }
    const user = () => (this.userUntil = performance.now() + 400)
    scroller.addEventListener('wheel', user, options)
    scroller.addEventListener('touchmove', user, options)
    // The search goes to a match.
    scroller.addEventListener('cairn-go', user, options)
    // A press on the scroll bar lands on the scroller itself.
    scroller.addEventListener('pointerdown', (e) => e.target === scroller && (this.userUntil = Infinity), options)
    addEventListener('pointerup', () => this.userUntil === Infinity && user(), options)
    scroller.addEventListener('keydown', (e) => scrollKeys.has(e.key) && user(), options)
    scroller.addEventListener('scroll', () => this.scrolled(), options)
    scroller.addEventListener('focusin', (e) => (this.field = (e.target as Element).matches('textarea') ? { element: e.target as Element, top: topOf(e.target as Element) } : undefined), options)
    scroller.addEventListener('focusout', () => (this.field = undefined), options)
    // Where the user types is where the user sees the field, also after the page brought it into view.
    scroller.addEventListener('input', (e) => this.field?.element === e.target && (this.field.top = topOf(this.field.element)), options)
    // A file that just opened: Space, Page Down and End read on at once. A button, a row, a field or an open panel keeps the focus.
    if (document.activeElement === document.body && !document.querySelector(':popover-open')) scroller.focus({ preventScroll: true })
  }

  get place() {
    return this.held
  }

  /** The user goes somewhere with the keyboard or a button. What scrolls now, is on purpose. */
  userMoves() {
    this.letGo()
    this.userUntil = performance.now() + 400
  }

  /** The user pointed at this text, or this is the saved place. */
  hold(place: ReadingPlace) {
    this.letGo()
    this.held = place
    this.userUntil = 0
    this.moved = false
    this.tries = 0
    this.onChange(place)
    this.correct()
  }

  /** The user went to this card. The cards above it can still grow, and must not push it away. */
  keep(element: HTMLElement) {
    this.letGo()
    this.userUntil = 0
    this.follow()
    this.card = { element, top: element.getBoundingClientRect().top, sizes: new ResizeObserver(this.correct) }
    this.card.sizes.observe(element.parentElement!)
  }
  private letGo() {
    this.card?.sizes.disconnect()
    this.card = undefined
  }

  /** Call this when the layout changed. */
  correct = () => {
    cancelAnimationFrame(this.frame)
    if (this.moved) return this.reader.bring ? this.followSoon() : this.follow()
    const { top, bottom } = this.reader.scroller.getBoundingClientRect()
    if (this.field?.element.isConnected && this.field.top > top && this.field.top < bottom) {
      const distance = topOf(this.field.element) - this.field.top
      if (Math.abs(distance) >= 0.5) {
        const { scroller } = this.reader
        const target = scroller.scrollTop + distance
        // A growing thread can push the field past the last line of the document.
        const missing = target + scroller.clientHeight - scroller.scrollHeight
        if (missing > 0.5) this.reader.extend?.(Math.ceil(missing))
        scroller.scrollTop = target
      }
      // The text can have moved, because the field stays.
      const box = this.held && this.reader.locate(this.held)
      if (box && Math.abs(box.top - this.held!.top) >= 0.5) this.onChange((this.held = { ...this.held!, top: box.top }))
      return
    }
    if (this.card?.element.isConnected) {
      const distance = this.card.element.getBoundingClientRect().top - this.card.top
      if (Math.abs(distance) >= 0.5) this.reader.scroller.scrollTop += distance
      return
    }
    if (!this.held) return
    const box = this.reader.locate(this.held)
    if (!box) {
      if (this.reader.bring && this.tries++ < 240) {
        this.reader.bring(this.held)
        this.frame = requestAnimationFrame(this.correct)
      }
      return
    }
    this.tries = 0
    const distance = box.top - this.held.top
    if (Math.abs(distance) >= 0.5) this.reader.scroller.scrollTop += distance
  }

  private scrolled() {
    if (performance.now() > this.userUntil) return this.correct()
    this.letGo()
    if (this.field) this.field.top = topOf(this.field.element)
    if (this.userUntil !== Infinity) this.userUntil = performance.now() + 400
    this.moved = true
    if (!this.reader.bring) return this.follow()
    // Right after a scroll the old lines are still on the page. Two frames later the new ones are.
    this.followSoon()
  }

  /** Looking where the text is costs a layout, and while the user scrolls the next lines come at once. So look when the page stands still. */
  private followSoon() {
    clearTimeout(this.pause)
    this.pause = window.setTimeout(() => this.moved && this.follow(), 60)
  }

  /** After the user scrolled: keep the same text while it is on screen, or take new text. */
  private follow() {
    const { top, bottom, height } = this.reader.scroller.getBoundingClientRect()
    const box = this.held && this.reader.locate(this.held)
    const place =
      box && box.top >= top && box.bottom <= bottom
        ? { ...this.held!, top: box.top }
        : this.reader.capture(top + height / 4)
    if (!place || place.top < top || place.top > bottom) return
    this.moved = false
    this.held = place
    this.onChange(place)
  }

  destroy() {
    this.letGo()
    this.stop.abort()
    clearTimeout(this.pause)
    cancelAnimationFrame(this.frame)
  }
}
