import { AsyncLocalStorage } from 'node:async_hooks'
import { wordsOf, type Words } from '../shared/words'
import type { SendRequest } from './gitlab'
import { ProblemError } from './problem'

/**
 * One budget for every request to GitLab, whoever asks. GitLab.com counts them for each user: 100 a minute on Free, 1,250 on Premium and
 * 2,000 on Ultimate (https://docs.gitlab.com/user/gitlab_com/rate_limits/). Its answers say how many are left.
 */

/** All requests together. */
const atOnce = 6
/**
 * What the user waits for has no lane, and goes first. `cards`: what happened to the lines of the comments on the page. `list`: the details
 * of the list of merge requests. `ahead`: what the user did not ask for yet. Each alone leaves room for a click. Together they can fill
 * everything, and then a click is the first one after the next answer.
 */
export type Lane = {
  kind: 'cards' | 'list' | 'ahead'
  /** The user asks for it now. */
  urgent?: boolean
  /** It belongs to the page that is open, so its texts go to the disk as the others do. */
  opened?: true
}
/** A click on a file asks for two texts, and the cards leave room for both. */
const most = { cards: 4, list: 5, ahead: 4 }
/** Fetching ahead takes at most this part of what GitLab allows in a minute, and never more than `most`. Until GitLab says what it allows: `unknown`. */
const aheadEachMinute = { part: 0.3, most: 200, unknown: 40 }
/** Below this part of what GitLab allows, only the user asks. Below the first one, nothing is fetched ahead. */
const low = { ahead: 0.4, list: 0.15, cards: 0.15 }
const minute = 60_000
/** Pictures of people. They are not in the numbers above: they are no questions to the API, and nothing ever waits for them. */
const lastAtOnce = 2

const lanes = new AsyncLocalStorage<Lane | undefined>()

export function createBudget(sendNow: SendRequest, service: Words = wordsOf.gitlab) {
  const running = { click: 0, cards: 0, list: 0, ahead: 0 }
  const waiting: { lane?: Lane; go(): void; drop(): void }[] = []
  /** The moments of the last requests ahead. */
  let ahead: number[] = []
  /** What GitLab said last about this minute. */
  let left: { count: number; limit: number; until: number } | undefined
  /** After "too many requests", everything waits until then. */
  let stopped = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  /** Work that waits until there is nothing else to do. */
  const later: (() => void)[] = []
  let runningLast = 0

  const kindOf = (lane: Lane | undefined) => (!lane || lane.urgent ? 'click' : lane.kind)
  const total = () => running.click + running.cards + running.list + running.ahead
  const lowOn = (kind: Lane['kind']) => !!left && left.until > Date.now() && left.count - total() < left.limit * low[kind]

  function mayGo(lane: Lane | undefined) {
    const kind = kindOf(lane)
    return kind === 'click' || (running[kind] < most[kind] && !(kind !== 'ahead' && lowOn(kind)))
  }
  function pump() {
    clearTimeout(timer)
    if (Date.now() < stopped) return void (timer = setTimeout(pump, stopped - Date.now() + 5))
    while (total() < atOnce) {
      const next = (['click', 'cards', 'list', 'ahead'] as const).map((kind) => waiting.find((w) => kindOf(w.lane) === kind && mayGo(w.lane))).find(Boolean)
      if (!next) break
      waiting.splice(waiting.indexOf(next), 1)
      next.go()
    }
    const nothingElse = !waiting.length && !total()
    while (runningLast < lastAtOnce && later.length && nothingElse && !lowOn('ahead')) {
      runningLast++
      later.shift()!()
    }
    // The list goes on when GitLab allows more again.
    if ((waiting.length || (later.length && lowOn('ahead'))) && !total() && left) timer = setTimeout(pump, Math.max(100, left.until - Date.now() + 5))
  }

  /** Why this must not go out for work ahead. */
  function tooMuch(lane: Lane) {
    ahead = ahead.filter((at) => at > Date.now() - minute)
    const cap = left ? Math.min(left.limit * aheadEachMinute.part, aheadEachMinute.most) : aheadEachMinute.unknown
    // What belongs to the open page is not a guess.
    if (!lane.opened && ahead.length >= cap) return true
    return Date.now() < stopped || lowOn('ahead')
  }

  function hear(headers: Map<string, string>) {
    const [count, limit] = [headers.get('ratelimit-remaining'), headers.get('ratelimit-limit')].map(Number)
    if (!(limit > 0) || !Number.isFinite(count)) return
    // Seconds since 1970, or a date. Without a moment that makes sense, a minute.
    const seconds = Number(headers.get('ratelimit-reset')) * 1000 || Date.parse(headers.get('ratelimit-resettime') ?? '')
    const until = seconds > Date.now() && seconds < Date.now() + 10 * minute ? seconds : Date.now() + minute
    left = { count, limit, until }
  }

  const send: SendRequest = async (...request) => {
    const lane = lanes.getStore()
    const tooMany = () => new ProblemError({ kind: 'too-many', message: `${service.name} got too many requests. Try again in a minute.`, host: request[0], ...(left && lowOn('list') && { wait: Math.ceil((left.until - Date.now()) / 1000) }) })
    if (lane && kindOf(lane) === 'ahead' && tooMuch(lane)) throw tooMany()
    let kind!: ReturnType<typeof kindOf>
    await new Promise<void>((go, stop) => {
      waiting.push({ lane, drop: () => stop(tooMany()), go: () => {
        running[(kind = kindOf(lane))]++
        go()
      } })
      pump()
    })
    try {
      if (kind === 'ahead') {
        // It can have waited until there was not enough left.
        if (tooMuch(lane!)) throw tooMany()
        if (!lane!.opened) ahead.push(Date.now())
      }
      const answer = await sendNow(...request)
      // It answers again, so an earlier "too many" is over.
      if (answer.status < 400 && left?.count === 0) left = undefined
      hear(answer.headers)
      if (answer.status === 429) {
        const wait = Number(answer.headers.get('retry-after') ?? 10)
        // GitLab can ask for longer than a person waits. Then the one who asked says so, and the next look comes later. A click may still try.
        if (wait <= 60) stopped = Math.max(stopped, Date.now() + Math.max(1, wait) * 1000)
        else {
          left = { count: 0, limit: left?.limit ?? 100, until: Date.now() + Math.min(wait * 1000, 60 * minute) }
          for (const w of [...waiting]) if (kindOf(w.lane) !== 'click') {
            waiting.splice(waiting.indexOf(w), 1)
            w.drop()
          }
        }
      }
      return answer
    } finally {
      running[kind]--
      pump()
    }
  }

  return {
    send,
    /** Everything that `work` asks goes in this lane. */
    inLane: <T>(lane: Lane | undefined, work: () => Promise<T>): Promise<T> => lanes.run(lane, work),
    /** Does this work when nobody asks GitLab anything, and there is plenty left of what GitLab allows. Nothing else waits for it. */
    async last<T>(work: () => Promise<T>): Promise<T> {
      await new Promise<void>((go) => {
        later.push(go)
        pump()
      })
      try {
        return await work()
      } finally {
        runningLast--
        pump()
      }
    },
    /** The user asks for this work now. */
    hurry(lane: Lane) {
      lane.urgent = true
      pump()
    },
    /** Is this for something that the user did not open? */
    onlyAhead: () => kindOf(lanes.getStore()) === 'ahead' && !lanes.getStore()!.opened,
    isAhead: () => kindOf(lanes.getStore()) === 'ahead',
  }
}
