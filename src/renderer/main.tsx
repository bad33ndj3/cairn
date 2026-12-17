import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { Review as ReviewData } from '../shared/types'
import { Review } from './Review'
import { Start } from './Start'
import './tokens.css'
import './style.css'
import './reading-order.css'

function App() {
  const [review, setReview] = useState<ReviewData & { note?: number }>()
  return review ? <Review first={review} onLeave={() => setReview(undefined)} /> : <Start onOpen={setReview} />
}

createRoot(document.getElementById('root')!).render(<App />)
