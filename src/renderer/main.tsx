import { Fragment, useRef, useState, type RefObject } from 'react'
import { createRoot } from 'react-dom/client'
import type { AccountKey } from '../shared/account'
import { inPlay } from '../shared/account'
import { keyOf, linkOf } from '../shared/link'
import type { Review as ReviewData } from '../shared/types'
import { AccountContext, accountsNow, askAccounts, useAccounts, useChosen } from './account'
import { Covered, useOffer } from './actions'
import { appActions } from './appActions'
import { Boundary, Stopped } from './Boundary'
import { Find } from './Find'
import { Band, StatusBar, type Place } from './Frame'
import { applyLook } from './look'
import { NoAccess } from './NoAccess'
import { Review } from './Review'
import { SearchAnything } from './SearchAnything'
import { Settings } from './Settings'
import { Start } from './Start'
import { UpdateLine } from './UpdateLine'
import './tokens.css'
import './style.css'
import './reading-order.css'
import './find.css'
import './search-anything.css'
import './update-line.css'
import './frame.css'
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
  /** `list`: the account of the list at that moment. The user chose another one: the question is gone. */
  const [missing, setMissing] = useState<{ link: string; account: AccountKey; list: AccountKey }>()
  if (missing && missing.list !== chosen) setMissing(undefined)
  const open = (next: ReviewData & { note?: number }, as = account) => {
    setMissing(undefined)
    last.current = keyOf(next.snapshot.ref)
    // Not on the same page again: that would most likely stop the window again.
    const progress = last.current === stopped ? { ...next.progress, path: undefined, together: undefined } : next.progress
    setReview({ ...next, progress, account: as })
    setOpened((n) => n + 1)
    setPlace('start')
  }
  /** The account of the open merge request was signed in when Settings came over it. A stored one can be open without a login. */
  const [wasIn, setWasIn] = useState(false)
  const go = (next: Place) => {
    setWasIn(inPlay(accountsNow()).some((a) => a.key === review?.account))
    setPlace(next)
    // Settings says how many texts stay here after signing out, and the user can just have written one.
    setSpot({})
    if (next === 'settings') void askAccounts()
  }
  /** The part of Settings to land on. A new object each time, also for the same part. */
  const [spot, setSpot] = useState<{ part?: string }>({})
  /** Settings lies over an open review, which keeps its place and its text. */
  const covered = !!review && place === 'settings'
  const leave = () => (setReview(undefined), setPlace('start'))
  // In Settings the account of the review can be signed out or removed. Its review goes then.
  const accounts = useAccounts()
  if (covered && wasIn && accounts && !inPlay(accounts).some((a) => a.key === review.account)) setReview(undefined)
  useOffer({ extras: () => appActions((part) => (go('settings'), setSpot({ part })), review ? undefined : chosen) })
  const miss = (link: string) => setMissing({ link, account, list: chosen })
  return (
    <AccountContext value={account}>
      <div className="frame">
        <Band place={review ? undefined : place} onPlace={go} onTools={setTools} />
        <div className="screen">
          <div className={covered ? 'screen-body covered' : 'screen-body'} inert={!!missing || covered}>
            {review ? <Covered value={covered}><Review key={opened} first={review} onLeave={leave} onMissing={() => (miss(linkOf(review.snapshot.ref)), leave())} /></Covered> : place === 'start' && <Start key={chosen} tools={tools} covered={!!missing} onOpen={open} onMissing={miss} />}
          </div>
          {place === 'settings' && (
            <div className={review ? 'settings-over' : 'screen-body'} inert={!!missing}>
              <AccountContext value={chosen}><Settings spot={spot} onBack={review && (() => setPlace('start'))} /></AccountContext>
            </div>
          )}
          {missing && <AccountContext value={missing.account}><NoAccess key={missing.link} link={missing.link} onBack={() => setMissing(undefined)} onOpen={open} /></AccountContext>}
        </div>
        <StatusBar />
      </div>
      {/* Search anything before the Cmd+F bar, so that Cmd+F closes this window first. One key for both: they start again together, in this order. */}
      {!missing && <Fragment key={account}><SearchAnything onOpen={open} onMissing={miss} /><Find /></Fragment>}
      <UpdateLine />
    </AccountContext>
  )
}

/** A page that cannot be drawn never leaves an empty window. The way back starts the screens again, on the list. */
function Root() {
  const last = useRef<string>(undefined)
  const [stopped, setStopped] = useState<string>()
  return <Boundary fallback={(again) => <Stopped onBack={() => (setStopped(last.current), again())} />}><App last={last} stopped={stopped} /></Boundary>
}

createRoot(document.getElementById('root')!).render(<Root />)
// The stored list of the chosen account does not wait for this. A login can end while the window is away.
void askAccounts()
window.addEventListener('focus', () => void askAccounts())
