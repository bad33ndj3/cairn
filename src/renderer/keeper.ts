import type { ReadingPlace } from '../shared/types'

export type Reader = {
  scroller: HTMLElement
  /** The box of the text at this place, if it is on the page now. */
  locate(place: ReadingPlace): DOMRect | undefined
  /** The first text at or below this height. */
  capture(y: number): ReadingPlace | undefined
}

const scrollKeys = new Set(['PageUp', 'PageDown', 'Home', 'End', ' ', 'ArrowUp', 'ArrowDown'])

/**
 * Holds one piece of text at one height.
 * Only the user moves it. Everything else that moves the text is corrected.
 */
export class PlaceKeeper {
  private held?: ReadingPlace
  private userUntil = 0
  /** The user scrolled, and the new place is not known yet. */
  private moved = false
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
    // A press on the scroll bar lands on the scroller itself.
    scroller.addEventListener('pointerdown', (e) => e.target === scroller && (this.userUntil = Infinity), options)
    addEventListener('pointerup', () => this.userUntil === Infinity && user(), options)
    scroller.addEventListener('keydown', (e) => scrollKeys.has(e.key) && user(), options)
    scroller.addEventListener('scroll', () => this.scrolled(), options)
  }

  get place() {
    return this.held
  }

  /** The user goes somewhere with the keyboard or a button. What scrolls now, is on purpose. */
  userMoves() {
    this.userUntil = performance.now() + 400
  }

  /** The user pointed at this text, or this is the saved place. */
  hold(place: ReadingPlace) {
    this.held = place
    this.userUntil = 0
    this.moved = false
    this.onChange(place)
    this.correct()
  }

  /** Call this when the layout changed. */
  correct = () => {
    if (this.moved) return this.follow()
    if (!this.held) return
    const box = this.reader.locate(this.held)
    if (!box) return
    const distance = box.top - this.held.top
    if (Math.abs(distance) >= 0.5) this.reader.scroller.scrollTop += distance
  }

  private scrolled() {
    if (performance.now() > this.userUntil) return this.correct()
    if (this.userUntil !== Infinity) this.userUntil = performance.now() + 400
    this.moved = true
    this.follow()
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
    this.stop.abort()
  }
}
