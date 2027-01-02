/** Waiting for the user, without waiting: each pause of a sign-in ends when the test says so. `passed` hears how long it was. */
export function slowClock(passed: (time: number) => void = () => {}) {
  const pauses: { time: number; go(): void }[] = []
  const waits = async () => {
    for (let n = 0; !pauses.length; n++) {
      if (n > 2000) throw new Error('cairn does not wait for the user')
      await new Promise((done) => setTimeout(done, 2))
    }
  }
  return {
    wait: (time: number) => new Promise<void>((go) => void pauses.push({ time, go })),
    /** Until cairn waits. What it asked before that has its answer then. */
    waits,
    /** Ends the pause, and gives its time in milliseconds. */
    async next() {
      await waits()
      const { time, go } = pauses.shift()!
      passed(time)
      go()
      return time
    },
  }
}
