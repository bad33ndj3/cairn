export type Place = {
  path: string
  side: 'old' | 'new'
  startLine: number
  endLine: number
  commit: string
}

export type ReadingPlace = Place & {
  /** Characters from the start of the block or line. */
  textOffset: number
  /** A few words from this offset on. */
  quote: string
  /** Distance from the text to the top of the window, in pixels. */
  top: number
}

export type View = 'doc' | 'code' | 'big'
export type Layout = 'unified' | 'split'

export type Saved = {
  view: View
  layout: Layout
  places: Record<string, ReadingPlace>
  /** Where "Back" goes. */
  back: View[]
  viewed: string[]
}

export const emptySaved: Saved = { view: 'doc', layout: 'unified', places: {}, back: [], viewed: [] }

export type CairnApi = {
  load(): Promise<{ saved: Saved; diagramDelay: number }>
  save(saved: Saved): void
  ready(name: string): void
}
