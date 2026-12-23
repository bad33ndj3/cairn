// Draws the cards of a long list only when they come near the screen. Until then a card holds its place, its name and its words.
import { createContext, useEffect, useMemo, useRef, type RefObject } from 'react'

/** With fewer threads than this, everything is drawn at once. */
export const many = 40
/** How far below and above the screen a card is drawn, in pixels. More than a page, so the user reads finished cards. */
const margin = 1500

export type Near = {
  /** `draw`: a card is drawn when it comes near. `ask`: it is drawn at once, and only asks GitLab what happened to its lines when it comes near. */
  does: 'draw' | 'ask'
  /** Is this one of the cards that the user sees first? */
  first(id: string): boolean
  /** Calls `draw` once, when the element comes near the screen. Gives the function that stops looking. */
  watch(element: Element, draw: () => void): () => void
}
/** Not there: every card is drawn. */
export const NearContext = createContext<Near | undefined>(undefined)

/** `scroller` holds the cards. `first` are the ids to draw at once. */
export function useNear(on: boolean, scroller: RefObject<HTMLElement | null>, first: () => Set<string>, does: Near['does'] = 'draw'): Near | undefined {
  const waiting = useRef(new Map<Element, () => void>())
  const observer = useRef<IntersectionObserver>(undefined)
  const near = useMemo<Near | undefined>(() => {
    if (!on) return
    const ids = first()
    const look = (element: Element) => {
      observer.current ??= new IntersectionObserver((entries) => {
        for (const { isIntersecting, target } of entries) if (isIntersecting) waiting.current.get(target)?.()
      }, { root: scroller.current ?? element.closest('.page, .reader'), rootMargin: `${margin}px 0px` })
      observer.current.observe(element)
    }
    return {
      does,
      first: (id) => ids.has(id),
      watch(element, draw) {
        waiting.current.set(element, draw)
        look(element)
        return () => {
          waiting.current.delete(element)
          observer.current?.unobserve(element)
        }
      },
    }
  }, [on])
  useEffect(() => () => {
    observer.current?.disconnect()
    observer.current = undefined
  }, [])
  return near
}

/** Draws this card now, such as for the search. */
export const drawNow = (card: Element) => card.dispatchEvent(new Event('cairn-draw'))
