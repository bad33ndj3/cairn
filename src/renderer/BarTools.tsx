import { createContext, useContext, type ReactNode } from 'react'

/** What a kind of file adds to the bar above it: its own tools, and the Keys button. */
export const BarTools = createContext<{ extra?: ReactNode; keys?: ReactNode }>({})

/**
 * The end of the bar. The last group stands at the right edge, so its buttons never move. Keys stands first in it: a folded file has no Keys,
 * and then nothing else shifts. What only some files have grows to the left of the group.
 */
export function BarEnd({ extra, open, view }: { extra?: ReactNode; open?: ReactNode; view: ReactNode }) {
  const tools = useContext(BarTools)
  return <>
    <div className="bar-extra">{extra}{tools.extra}</div>
    <div className="bar-fixed">{tools.keys}{open}{view}</div>
  </>
}
