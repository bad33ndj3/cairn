import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import patch from '../../samples/quote-service.patch?raw'
import spec from '../../samples/spec.md?raw'
import type { CairnApi, ReadingPlace, Saved, View } from '../shared/place'
import { CodeDiff, type Thread } from './CodeDiff'
import { Markdown } from './Markdown'
import { bigPatch } from './samples'
import './style.css'

declare global {
  interface Window {
    cairn: CairnApi
  }
}

const threads: Thread[] = [
  { id: 'a', startLine: 36, endLine: 41, text: 'What happens when the clock of the sender is wrong?' },
  { id: 'b', startLine: 44, endLine: 44, text: 'Should this also return the key?' },
]
const none: Thread[] = []
const files: Record<View, string> = { doc: 'spec.md', code: 'src/quote-service.ts', big: 'src/big.ts' }

function App({ first, diagramDelay }: { first: Saved; diagramDelay: number }) {
  const [state, setState] = useState(first)
  const [place, setPlace] = useState<ReadingPlace>()
  // The place changes on every scroll, so it lives beside the React state.
  const saved = useRef(first)
  const timer = useRef(0)
  const write = () => {
    clearTimeout(timer.current)
    timer.current = 0
    window.cairn.save(saved.current)
  }
  const change = (next: Partial<Saved>) => {
    saved.current = { ...saved.current, ...next }
    write()
    setState(saved.current)
  }
  const onPlace = useCallback((p: ReadingPlace) => {
    saved.current = { ...saved.current, places: { ...saved.current.places, [p.path]: p } }
    setPlace(p)
    if (!timer.current) timer.current = window.setTimeout(write, 100)
  }, [])
  useEffect(() => {
    const flush = () => timer.current && write()
    addEventListener('pagehide', flush)
    return () => removeEventListener('pagehide', flush)
  }, [])

  const open = (view: View) => view !== saved.current.view && change({ view, back: [...saved.current.back, saved.current.view] })
  const back = () => {
    const stack = [...saved.current.back]
    const view = stack.pop()
    if (view) change({ view, back: stack })
  }
  const big = useMemo(() => (state.view === 'big' ? bigPatch() : ''), [state.view === 'big'])
  const path = files[state.view]
  // After the first frame with content.
  useEffect(() => void (state.view === 'doc' && requestAnimationFrame(() => setTimeout(() => window.cairn.ready(path)))), [path])

  return (
    <>
      <header>
        <button onClick={back} disabled={state.back.length === 0}>
          Back
        </button>
        {(Object.keys(files) as View[]).map((v) => (
          <button key={v} aria-pressed={v === state.view} onClick={() => open(v)}>
            {files[v]}
          </button>
        ))}
        <span className="gap" />
        {state.view !== 'doc' && (
          <button onClick={() => change({ layout: state.layout === 'split' ? 'unified' : 'split' })}>
            Layout: {state.layout === 'split' ? 'side by side' : 'inline'}
          </button>
        )}
        <output data-testid="place">
          {place?.path === path ? `Line ${place.startLine}, character ${place.textOffset}` : 'No place yet'}
        </output>
      </header>
      {state.view === 'doc' ? (
        <Markdown
          text={spec}
          place={saved.current.places[path]}
          diagramDelay={diagramDelay}
          onPlace={onPlace}
          openCode={() => open('code')}
        />
      ) : (
        <CodeDiff
          key={path}
          path={path}
          patch={state.view === 'big' ? big : patch}
          layout={state.layout}
          threads={state.view === 'big' ? none : threads}
          place={saved.current.places[path]}
          onPlace={onPlace}
          onReady={() => requestAnimationFrame(() => window.cairn.ready(path))}
        />
      )}
    </>
  )
}

const { saved, diagramDelay } = await window.cairn.load()
createRoot(document.getElementById('root')!).render(<App first={saved} diagramDelay={diagramDelay} />)
