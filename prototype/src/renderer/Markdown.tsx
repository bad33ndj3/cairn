import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import remarkGfm from 'remark-gfm'
import remarkParse from 'remark-parse'
import { unified } from 'unified'
import type { ReadingPlace } from '../shared/place'
import { PlaceKeeper } from './keeper'
import { boxAt, offsetIn, quoteAt } from './text'

type Node = { type: string; children?: Node[]; value?: string; depth?: number; ordered?: boolean; lang?: string; position?: any }
type Context = { diagram(source: string, key: number): ReactNode; openCode(): void }

function render(node: Node, key: number, c: Context): ReactNode {
  const children = () => node.children?.map((child, i) => render(child, i, c))
  const lines = {
    key,
    'data-start': node.position?.start.line,
    'data-end': node.position?.end.line,
  }
  switch (node.type) {
    case 'root':
      return children()
    case 'heading': {
      const Tag = `h${node.depth}` as 'h1'
      return <Tag {...lines}>{children()}</Tag>
    }
    case 'paragraph':
      return <p {...lines}>{children()}</p>
    case 'blockquote':
      return <blockquote {...lines}>{children()}</blockquote>
    case 'list':
      return node.ordered ? <ol {...lines}>{children()}</ol> : <ul {...lines}>{children()}</ul>
    case 'listItem':
      return <li {...lines}>{children()}</li>
    case 'table':
      return (
        <table {...lines}>
          <tbody>{children()}</tbody>
        </table>
      )
    case 'tableRow':
      return <tr {...lines}>{children()}</tr>
    case 'tableCell':
      return <td key={key}>{children()}</td>
    case 'code':
      return node.lang === 'mermaid' ? (
        <div {...lines}>{c.diagram(node.value!, node.position.start.line)}</div>
      ) : (
        <pre {...lines}>
          <code>{node.value}</code>
        </pre>
      )
    case 'inlineCode':
      return node.value!.endsWith('.ts') ? (
        <button key={key} className="path" onClick={c.openCode}>
          {node.value}
        </button>
      ) : (
        <code key={key}>{node.value}</code>
      )
    case 'html':
      return node.value!.startsWith('<!--') ? null : <p {...lines}>{node.value}</p>
    case 'strong':
      return <strong key={key}>{children()}</strong>
    case 'emphasis':
      return <em key={key}>{children()}</em>
    case 'text':
      return node.value
    default:
      return children() ?? node.value
  }
}

/** Draws in a sandboxed frame without network. Shows the result as an image, so nothing in it can run. */
function Diagram({ source, delay }: { source: string; delay: number }) {
  const frame = useRef<HTMLIFrameElement>(null)
  const [result, setResult] = useState<{ svg?: string; error?: string }>()
  useEffect(() => {
    const listen = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow) return
      if (event.data.ready) setTimeout(() => frame.current?.contentWindow?.postMessage({ id: 1, source }, '*'), delay)
      else setResult(event.data)
    }
    addEventListener('message', listen)
    return () => removeEventListener('message', listen)
  }, [source, delay])
  if (result?.svg) {
    return <img data-testid="diagram" alt="Diagram" src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(result.svg)}`} />
  }
  return (
    <>
      <pre data-testid="diagram-source">{result?.error ?? 'The diagram is loading.'}</pre>
      <iframe ref={frame} title="Draws the diagram" sandbox="allow-scripts" src="cairn://frame/diagram.html" hidden />
    </>
  )
}

const path = 'spec.md'

export function Markdown(props: {
  text: string
  place?: ReadingPlace
  diagramDelay: number
  onPlace(place: ReadingPlace): void
  openCode(): void
}) {
  const scroller = useRef<HTMLDivElement>(null)
  const page = useRef<HTMLElement>(null)
  const keeper = useRef<PlaceKeeper>(null)
  const content = useMemo(() => {
    const tree = unified().use(remarkParse).use(remarkGfm).parse(props.text) as Node
    return render(tree, 0, {
      diagram: (source) => <Diagram source={source} delay={props.diagramDelay} />,
      openCode: props.openCode,
    })
  }, [props.text])

  const placeAt = (x: number, y: number): ReadingPlace | undefined => {
    const caret = document.caretPositionFromPoint(x, y)
    const block = caret?.offsetNode.parentElement?.closest<HTMLElement>('[data-start]')
    if (!caret || !block || caret.offsetNode.nodeType !== window.Node.TEXT_NODE) return
    const textOffset = offsetIn(block, caret.offsetNode, caret.offset)
    const box = boxAt(block, textOffset)
    if (!box) return
    return {
      path,
      side: 'new',
      startLine: Number(block.dataset.start),
      endLine: Number(block.dataset.end),
      commit: 'sample',
      textOffset,
      quote: quoteAt(block, textOffset),
      top: box.top,
    }
  }

  useLayoutEffect(() => {
    const root = page.current!
    const k = new PlaceKeeper(
      {
        scroller: scroller.current!,
        locate: (p) => {
          // The innermost block wins: a list and its first item start on the same line.
          const all = root.querySelectorAll<HTMLElement>(`[data-start="${p.startLine}"][data-end="${p.endLine}"]`)
          const block = all[all.length - 1]
          return block && boxAt(block, p.textOffset)
        },
        capture: (y) => {
          const { left, bottom } = scroller.current!.getBoundingClientRect()
          const x = Math.max(left, root.getBoundingClientRect().left) + 70
          for (let at = y; at < bottom; at += 6) {
            const place = placeAt(x, at)
            if (place && place.top >= y - 30) return place
          }
        },
      },
      props.onPlace,
    )
    keeper.current = k
    if (props.place) k.hold(props.place)
    // The page changes height when the window changes or a diagram arrives.
    const observer = new ResizeObserver(k.correct)
    observer.observe(root)
    return () => {
      observer.disconnect()
      k.destroy()
    }
  }, [])

  return (
    <div className="reader" ref={scroller} data-testid="markdown" tabIndex={0} role="region" aria-label={path}>
      <article
        ref={page}
        onClick={(event) => {
          if ((event.target as HTMLElement).closest('button')) return
          const place = placeAt(event.clientX, event.clientY)
          if (place) keeper.current!.hold(place)
        }}
      >
        {content}
      </article>
    </div>
  )
}
