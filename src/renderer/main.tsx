import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { Review as ReviewData } from '../shared/types'
import { Find } from './Find'
import { Review } from './Review'
import { SearchAnything } from './SearchAnything'
import { Start } from './Start'
import { UpdateLine } from './UpdateLine'
import './tokens.css'
import './style.css'
import './reading-order.css'
import './find.css'
import './search-anything.css'
import './update-line.css'

function App() {
  const [review, setReview] = useState<ReviewData & { note?: number }>()
  // Another merge request from Cmd+K starts a new review screen.
  const [opened, setOpened] = useState(0)
  const open = (next: ReviewData & { note?: number }) => {
    setReview(next)
    setOpened((n) => n + 1)
  }
  return (
    <>
      {review ? <Review key={opened} first={review} onLeave={() => setReview(undefined)} /> : <Start onOpen={open} />}
      {/* Before the Cmd+F bar, so that Cmd+F closes this window first. */}
      <SearchAnything onOpen={open} />
      <Find />
      <UpdateLine />
    </>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
