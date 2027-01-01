/**
 * Cards that ask what happened to their lines, in the order in which they came. A few at a time, so the first card on the page is complete
 * first. `now`: the user opened this one, so it does not wait.
 */
export function createTurns(atOnce: number) {
  type Ask = () => Promise<unknown>
  const waiting = new Set<Ask>()
  const asking = new Set<Ask>()
  function begin(ask: Ask) {
    waiting.delete(ask)
    asking.add(ask)
    void ask().finally(() => done(ask))
  }
  function done(ask: Ask) {
    asking.delete(ask)
    // The cards of a page go away one after another. Only then is it clear who still waits.
    queueMicrotask(() => {
      for (const next of waiting) if (asking.size < atOnce) begin(next)
    })
  }
  /** Gives the function for a card that goes away. Then it does not ask anymore, and nobody waits for it. */
  return (ask: Ask, now = false) => {
    if (now || asking.size < atOnce) begin(ask)
    else waiting.add(ask)
    return () => {
      waiting.delete(ask)
      done(ask)
    }
  }
}
/** All cards on the screen together. */
export const inTurn = createTurns(2)
