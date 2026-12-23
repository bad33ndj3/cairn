/**
 * When the status bar says that the screen is behind, and in which words.
 * The rule knows only times, limits and whether the last check failed. It knows nothing about the service that is checked.
 */

const minute = 60_000
const hour = 60 * minute
const day = 24 * hour

/**
 * How old the last good check may be before the bar says so. More than one missed check on each screen:
 * a review checks every 30 seconds and waits 1 minute after a miss, the list checks every 5 minutes.
 */
export const behindAfter = { review: 2 * minute, list: 10 * minute }
/** After a hidden window or a sleeping computer the screen checks first. The words wait this long for that check. */
export const patience = 10_000
/** A timer that fires this much too late means that the computer slept. */
export const slept = 5_000

export type Age = {
  /** The time of the last good check. */
  checked?: string
  now: number
  /** One of `behindAfter`. */
  limit: number
  /** When the window came back, or the computer woke up. */
  back?: number
  /** The last check failed, or the screen shows a stored version: nothing to wait for, the age shows at once. */
  failed?: boolean
}

const ageOf = ({ checked, now }: Age) => (checked ? now - Date.parse(checked) : NaN)
/** The first check after coming back still has time to answer. */
const waiting = ({ back, failed, now, checked }: Age) => back !== undefined && !failed && now - back < patience && Date.parse(checked!) <= back

/** In whole minutes, hours or days. Never seconds: the words must not jump. */
export function behindWords(age: number): string {
  if (age < hour) return `${Math.floor(age / minute)} min behind`
  if (age < day) return `${Math.floor(age / hour)} h behind`
  return `${Math.floor(age / day)} d behind`
}

/** The words for the bar, or nothing while the screen is up to date. */
export function behind(age: Age): string {
  const old = ageOf(age)
  if (!(old >= age.limit) || waiting(age)) return ''
  return behindWords(old)
}

/** In how many milliseconds the words can change. The bar needs no clock that ticks in between. */
export function nextChange(age: Age): number | undefined {
  const old = ageOf(age)
  if (Number.isNaN(old)) return undefined
  if (old < age.limit) return age.limit - old
  if (waiting(age)) return age.back! + patience - age.now
  const unit = old < hour ? minute : old < day ? hour : day
  return unit - (old % unit)
}
