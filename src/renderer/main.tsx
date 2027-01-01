import { Fragment, useRef, useState, type RefObject } from 'react'
import { createRoot } from 'react-dom/client'
import type { AccountKey } from '../shared/account'
import { keyOf, linkOf } from '../shared/link'
import { neighbour, tabKey, type Tab } from '../shared/tabs'
import type { Problem, Review as ReviewData } from '../shared/types'
import { AccountContext, askAccounts, callsOf, useChosen, useWords } from './account'
import { Covered, useOffer } from './actions'
import { appActions } from './appActions'
import { Boundary, Stopped } from './Boundary'
import { Find } from './Find'
import { Band, StatusBar, type Place } from './Frame'
import { applyLook } from './look'
import { CannotOpen, NoAccess } from './NoAccess'
import { Review } from './Review'
import { SearchAnything } from './SearchAnything'
import { Settings } from './Settings'
import { Start } from './Start'
import { addTab, dropTab, dropTabsOf, loadTabs, tabsNow, tabsOn, turnTabs, useTabs, useTabsOn } from './tabs'
import { TabStrip } from './TabStrip'
import { UpdateLine } from './UpdateLine'
import './tokens.css'
import './style.css'
import './reading-order.css'
import './find.css'
import './search-anything.css'
import './update-line.css'
import './frame.css'
import './tabs.css'
import './list.css'
import './settings.css'
import './states.css'
import './pipelines.css'
import './conversation.css'
import './file-list.css'
import './same-edit.css'
import './same-edit.css'
import './file-icons.css'

// Before the first paint, so a stored theme never flashes Black first.
applyLook()

/** `last`: the merge request that was opened last. `stopped`: the one where the window stopped. */
function App({ last, stopped }: { last: RefObject<string | undefined>; stopped?: string }) {
  const chosen = useChosen()
  /** It stays with the account that opened it, whatever the account of the list is. */
  const [review, setReview] = useState<ReviewData & { note?: number; account: AccountKey }>()
  const account = review?.account ?? chosen
  // Another merge request from Cmd+K starts a new review screen.
  const [opened, setOpened] = useState(0)
  // The list or the settings page. A merge request takes the place of the list, and Settings can lie over it.
  const [place, setPlace] = useState<Place>('start')
  // A link that GitLab does not give. It covers the screen until Back.
  const [tools, setTools] = useState<HTMLDivElement | null>(null)
  /** `list`: the account of the list at that moment. The user chose another one: the question is gone. `problem`: why a tab could not open, other than that. */
  const [missing, setMissing] = useState<{ link: string; account: AccountKey; list: AccountKey; problem?: Problem }>()
  if (missing && missing.list !== chosen) setMissing(undefined)
  const service = useWords()
  const withTabs = useTabsOn()
  const tabs = useTabs()
  /** What the user asked for last, with the key when it is a tab. Every other step makes a new one, so with tabs a late answer never moves the user. */
  const wanted = useRef<{ key?: string }>({})
  /** The key of a tab that takes long enough to say so. */
  const [slow, setSlow] = useState<string>()
  const moved = (key?: string) => (setSlow(undefined), (wanted.current = { key }))
  const asks = () => {
    const own = moved()
    return () => !withTabs || wanted.current === own
  }
  const open = (next: ReviewData & { note?: number }, as = account) => {
    moved()
    addTab({ account: as, ref: next.snapshot.ref, title: next.snapshot.title })
    setMissing(undefined)
    last.current = keyOf(next.snapshot.ref)
    // Not on the same page again: that would most likely stop the window again.
    const progress = last.current === stopped ? { ...next.progress, path: undefined, together: undefined } : next.progress
    setReview({ ...next, progress, account: as })
    setOpened((n) => n + 1)
    setPlace('start')
  }
  /** Is the tab of the page on the screen, or behind Settings, still there? Without tabs every page may stay. */
  const keeps = (now: typeof review) => !!now && (!tabsOn() || tabsNow().some((t) => tabKey(t) === tabKey({ account: now.account, ref: now.snapshot.ref })))
  /** A page whose tab is closed is only there while the neighbour of that tab loads. Every other step takes it away. */
  const dropClosed = () => setReview((now) => (keeps(now) ? now : undefined))
  const go = (next: Place) => {
    moved()
    dropClosed()
    if (withTabs) setMissing(undefined)
    // Only with tabs there is a way to the list from a review here.
    if (next === 'start') setReview(undefined)
    setPlace(next)
    // Settings says how many texts stay here after signing out, and the user can just have written one.
    setSpot({})
    if (next === 'settings') void askAccounts()
  }
  /** The part of Settings to land on. A new object each time, also for the same part. */
  const [spot, setSpot] = useState<{ part?: string }>({})
  /** Settings lies over an open review, which keeps its place and its text. */
  const covered = !!review && place === 'settings'
  const leave = () => (moved(), setReview(undefined), setPlace('start'))
  const inReview = review && tabKey({ account: review.account, ref: review.snapshot.ref })
  /** The tab that cannot open. The screen says why. */
  const lost = missing && tabs.find((t) => t.account === missing.account && linkOf(t.ref) === missing.link)
  /** The tab on the screen. */
  const shown = lost ? tabKey(lost) : covered ? undefined : inReview
  const goTab = async (tab: Tab) => {
    const key = tabKey(tab)
    const own = moved(key)
    if (key === inReview) return moved(), setMissing(undefined), setPlace('start')
    const timer = setTimeout(() => wanted.current === own && setSlow(key), 150)
    const link = linkOf(tab.ref)
    const answer = await callsOf(tab.account).open(link)
    clearTimeout(timer)
    if (wanted.current !== own) return
    if (answer.ok) return open(answer.value, tab.account)
    moved()
    dropClosed()
    setMissing({ link, account: tab.account, list: chosen, problem: answer.problem.kind === 'no-access' ? undefined : answer.problem })
  }
  const closeTab = (tab: Tab) => {
    const key = tabKey(tab)
    const next = neighbour(tabsNow(), key)
    const waits = wanted.current.key
    dropTab(key)
    // The late answer of a closed tab moves nobody.
    if (waits === key) moved()
    if (lost && key === shown) setMissing(undefined)
    // The page on the screen has no tab any more, and no other tab is on its way: the neighbour comes.
    else if (shown && shown === inReview && !keeps(review) && (!waits || waits === key)) next ? void goTab(next) : leave()
    // Its page is behind another screen, or the user already asked for another tab.
    else if (key === inReview) setReview(undefined)
  }
  const turn = (on: boolean) => {
    turnTabs(on)
    if (review) addTab({ account: review.account, ref: review.snapshot.ref, title: review.snapshot.title })
  }
  useOffer({ extras: () => appActions((part) => (go('settings'), setSpot({ part })), review ? undefined : chosen, { title: `Tabs for ${service.thing}s`, turn }) })
  /** Signed out or removed in Settings: the review of that account goes. */
  const accountLeft = (key: AccountKey) => (moved(), dropTabsOf(key), setReview((now) => (now?.account === key ? undefined : now)))
  const miss = (link: string) => setMissing({ link, account, list: chosen })
  return (
    <AccountContext value={account}>
      <div className="frame">
        <Band place={withTabs ? (shown ? undefined : place) : review ? undefined : place} onPlace={go} onTools={setTools} withTabs={withTabs}>
          {tabs.length > 0 && <TabStrip tabs={tabs} current={shown} waiting={() => wanted.current.key} slow={slow} onGo={goTab} onClose={closeTab} />}
        </Band>
        <div className="screen">
          <div className={covered ? 'screen-body covered' : 'screen-body'} inert={!!missing || covered}>
            {review ? <Covered value={covered}><Review key={opened} first={review} onLeave={leave} onShow={() => setPlace('start')} onMissing={() => (miss(linkOf(review.snapshot.ref)), leave())} /></Covered> : place === 'start' && <Start key={chosen} tools={tools} covered={!!missing} asks={asks} onOpen={open} onMissing={miss} />}
          </div>
          {place === 'settings' && (
            <div className={review ? 'settings-over' : 'screen-body'} inert={!!missing}>
              <AccountContext value={chosen}><Settings spot={spot} onTabs={turn} onLeft={accountLeft} onBack={review && (() => setPlace('start'))} /></AccountContext>
            </div>
          )}
          {missing && <AccountContext value={missing.account}>{missing.problem ? <CannotOpen problem={missing.problem} again={() => lost && void goTab(lost)} onBack={() => setMissing(undefined)} /> : <NoAccess key={missing.link} link={missing.link} onBack={() => setMissing(undefined)} onOpen={open} />}</AccountContext>}
        </div>
        <StatusBar />
      </div>
      {/* Search anything before the Cmd+F bar, so that Cmd+F closes this window first. One key for both: they start again together, in this order. */}
      {!missing && <Fragment key={account}><SearchAnything onOpen={open} onTab={(tab) => void goTab(tab)} onMissing={miss} /><Find /></Fragment>}
      <UpdateLine />
    </AccountContext>
  )
}

/** A page that cannot be drawn never leaves an empty window. The way back starts the screens again, on the list. */
function Root() {
  const last = useRef<string>(undefined)
  const service = useWords()
  const [stopped, setStopped] = useState<string>()
  return <Boundary fallback={(again) => <Stopped service={service} onBack={() => (setStopped(last.current), again())} />}><App last={last} stopped={stopped} /></Boundary>
}

createRoot(document.getElementById('root')!).render(<Root />)
// The stored list of the chosen account does not wait for this. A login can end while the window is away.
void askAccounts()
void loadTabs()
window.addEventListener('focus', () => void askAccounts())
