import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { firstAccount } from '../shared/account'
import { linkOf } from '../shared/link'
import type { Review as ReviewData } from '../shared/types'
import { AccountContext, callsOf, pageAccount, showAccount } from './account'
import { Find } from './Find'
import { Band, StatusBar, type Place } from './Frame'
import { applyLook } from './look'
import { Review } from './Review'
import { SearchAnything } from './SearchAnything'
import { Settings } from './Settings'
import { Start } from './Start'
import { NoAccess } from './StateCard'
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

function App() {
  const [review, setReview] = useState<ReviewData & { note?: number }>()
  // Another merge request from Cmd+K starts a new review screen.
  const [opened, setOpened] = useState(0)
  // Outside a merge request: the list or the settings page.
  const [place, setPlace] = useState<Place>('start')
  // A link that GitLab does not give. It covers the screen until Back.
  const [tools, setTools] = useState<HTMLDivElement | null>(null)
  const [missing, setMissing] = useState<string>()
  const open = (next: ReviewData & { note?: number }) => {
    setMissing(undefined)
    setReview(next)
    setOpened((n) => n + 1)
    setPlace('start')
  }
  return (
    <>
      <div className="frame">
        <Band place={review ? undefined : place} onPlace={setPlace} onTools={setTools} />
        <div className="screen">
          <div className="screen-body" inert={!!missing}>
            {review ? <Review key={opened} first={review} onLeave={() => setReview(undefined)} onMissing={() => (setMissing(linkOf(review.snapshot.ref)), setReview(undefined))} /> : place === 'settings' ? <Settings /> : <Start tools={tools} covered={!!missing} onOpen={open} onMissing={setMissing} />}
          </div>
          {missing && <NoAccess link={missing} onBack={() => setMissing(undefined)} />}
        </div>
        <StatusBar />
      </div>
      {/* Before the Cmd+F bar, so that Cmd+F closes this window first. */}
      {!missing && <SearchAnything onOpen={open} onMissing={setMissing} />}
      {!missing && <Find />}
      <UpdateLine />
    </>
  )
}

// The folder of this account can be gone, or its database does not open. The first account is always there.
if (pageAccount !== firstAccount) void callsOf(pageAccount).login().then((answer) => !answer.ok && showAccount(firstAccount))

createRoot(document.getElementById('root')!).render(<AccountContext value={pageAccount}><App /></AccountContext>)
