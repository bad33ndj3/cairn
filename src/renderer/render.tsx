import { createElement, Fragment, memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { addressOf, definitionsOf, frontMatterRows, isComment, isWordless, parseTree, plainText, type Block, type Node } from '../shared/blocks'
import { pathsOf, slugOf, targetOf, type Target } from '../shared/link'
import { Boundary } from './Boundary'
import { StateCard } from './StateCard'
import { draw, type Drawing } from './draw'
import { highlight, knows } from './highlight'
import { holds } from './page-search'
import type { Find } from './paths'

/** What a text needs from the screen it stands on. */
export type TextContext = {
  /** The file of this text. Links and pictures start there. */
  path: string
  definitions: Map<string, string>
  /** The picture as a `data:` address. Or the address at another website where it is: the user decides about each website. */
  image(source: string): Promise<string>
  go(target: Target): void
  /** Not there inside a link, because a link cannot stand in a link. */
  find?: Find
  /** Inside a link. Another link in it is only words. */
  linked?: boolean
  /** The reader can comment on a part of a diagram here. The screen listens for a click on `[data-part]`. */
  parts?: boolean
  /** The text of a changed file. What GitLab hides stands on the page too, so the reader reviews every word. */
  whole?: boolean
}

/** What GitLab hides, in the text of a changed file. The style adds the words of `--hidden-text`, so a quote has only words of the file. */
const Hidden = ({ words, ...at }: { words: string } & Lines) => <span {...at} className="hidden-text muted small">{words}</span>

/** Words that cairn does not lay out, with the reason. All of them are there, so the user can still read and comment. */
const AsWritten = ({ words, children, ...at }: { words: string; children: string } & Lines) => (
  <div>
    <p className="muted small">{children} It stands here as it was written.</p>
    <pre {...at} className="wide" tabIndex={0} role="region" aria-label="Text as it was written">{words}</pre>
  </div>
)
const failed = 'cairn could not lay out this text.'

/** The words around code that GitLab does not show: after its language, and the comments in a diagram. */
function besideCode({ lang, meta, value }: Node) {
  const words = meta || (lang && !knows(lang)) ? [`${lang} ${meta ?? ''}`.trim()] : []
  return lang?.toLowerCase() === 'mermaid' ? [...words, ...(value!.match(/^[^\S\n]*%%[^\n]*/gm) ?? []).map((line) => line.trim())] : words
}

const lines = (node: Node) => ({ 'data-start': node.position?.start.line, 'data-end': node.position?.end.line })

/** HTML in a sentence has no lines of its own there: the place of the reader is in the sentence. */
function inner(node: Node, c: TextContext) {
  const sentence = !/^(root|blockquote|listItem|footnoteDefinition)$/.test(node.type)
  return node.children?.map((child, i) => render(sentence && child.type === 'html' ? { ...child, position: undefined } : child, i, c))
}

export function render(node: Node, key: number, c: TextContext): ReactNode {
  const children = () => inner(node, c)
  const at = { key, ...lines(node) }
  switch (node.type) {
    case 'root':
      return <Fragment key={key}>{children()}</Fragment>
    case 'heading':
      return createElement(`h${node.depth}`, { ...at, 'data-heading': slugOf(plainText(node)) }, children())
    case 'paragraph':
      return <p {...at}>{children()}</p>
    case 'blockquote':
      return <blockquote {...at}>{children()}</blockquote>
    case 'list':
      return node.ordered ? <ol {...at} start={node.start ?? 1}>{children()}</ol> : <ul {...at}>{children()}</ul>
    case 'listItem':
      return <li {...at} className={node.checked == null ? undefined : 'task'}>{node.checked != null && <Check checked={node.checked} />}{children()}</li>
    case 'table':
      return (
        <div key={key} className="wide" tabIndex={0} role="region" aria-label="Table">
          <table {...lines(node)}>
            <thead>{node.children!.slice(0, 1).map((row, i) => cells(row, i, 'th', node.align, c))}</thead>
            <tbody>{node.children!.slice(1).map((row, i) => cells(row, i, 'td', node.align, c))}</tbody>
          </table>
        </div>
      )
    case 'code': {
      const code = node.lang?.toLowerCase() === 'mermaid' ? <Diagram {...at} source={node.value!} parts={c.parts} /> : <Code {...at} code={node.value!} language={node.lang ?? ''} />
      const hidden = c.whole ? besideCode(node) : []
      return hidden.length ? <Fragment key={key}><p><Hidden words={hidden.join('\n')} /></p>{code}</Fragment> : code
    }
    case 'source':
      return <AsWritten {...at} words={node.value!}>This part has too many levels, signs or lines to lay out.</AsWritten>
    case 'front':
      return <FrontMatter {...at} value={node.value!} />
    case 'inlineCode':
      return <Words key={key} words={node.value!} c={c} />
    case 'html':
      // GitLab shows no comments either. Everything else stays text.
      if (isComment(node.value!)) return c.whole ? <Hidden {...at} words={node.value!} /> : null
      return <span {...at} className="html">{node.value}</span>
    case 'strong':
      return <strong key={key}>{children()}</strong>
    case 'emphasis':
      return <em key={key}>{children()}</em>
    case 'delete':
      return <del key={key}>{children()}</del>
    case 'break':
      return <Fragment key={key}><br />{'\n'}</Fragment>
    case 'thematicBreak':
      return <hr {...at} />
    case 'element':
      return <Laid key={key} node={node}>{children()}</Laid>
    case 'link':
    case 'linkReference': {
      if (c.linked) return <Fragment key={key}>{children()}</Fragment>
      const inside = { ...c, find: undefined, linked: true }
      const link = <Link key={key} url={node.url ?? c.definitions.get(node.identifier!) ?? ''} title={node.title} c={c}>{inner(node, inside)}</Link>
      return c.whole && isWordless(node) ? <Fragment key={key}>{link} <Hidden words={addressOf(node)} /></Fragment> : link
    }
    case 'image':
    case 'imageReference':
      return <Picture key={key} url={node.url ?? c.definitions.get(node.identifier!) ?? ''} alt={node.alt ?? ''} title={node.title} address={c.whole ? addressOf(node) : undefined} c={c} />
    case 'footnoteReference':
      return <sup key={key}>[{node.label}]</sup>
    case 'footnoteDefinition':
      return <div {...at} className="footnote"><span>[{node.label}]</span><div>{children()}</div></div>
    case 'definition':
      return c.whole ? <Hidden {...at} words={plainText(node, true)} /> : null
    case 'text':
      return node.value
    default:
      return children() ?? node.value
  }
}

/** A tag of HTML. Its name and attributes come from the lists in `html.ts`. A folded part is the browser's own, so the keyboard works and it stays open. */
function Laid({ node: { tag, attributes }, children }: { node: Node; children: ReactNode }) {
  const wide = tag === 'pre' && { className: 'wide', tabIndex: 0, role: 'region', 'aria-label': 'Code' }
  const element = createElement(tag!, { ...attributes, className: /^(dd|details|div|p|td|th)$/.test(tag!) ? 'laid' : undefined, ...wide }, children)
  return tag === 'table' ? <div className="wide" tabIndex={0} role="region" aria-label="Table">{element}</div> : element
}

export const Check = ({ checked }: { checked: boolean }) => <input type="checkbox" checked={checked} readOnly disabled aria-label={checked ? 'Done' : 'Not done'} />

const cells = (row: Node, key: number, Tag: 'th' | 'td', align: Node['align'], c: TextContext) => (
  <tr key={key} {...lines(row)}>
    {row.children!.map((cell, i) => (
      <Tag key={i} style={align?.[i] ? { textAlign: align[i] as 'left' } : undefined}>{inner(cell, c)}</Tag>
    ))}
  </tr>
)

/** Words between backticks. When they are the path of a file, they open it. */
function Words({ words, c }: { words: string; c: TextContext }) {
  const [path, setPath] = useState<string>()
  useEffect(() => {
    const paths = c.find ? pathsOf(words, c.path) : []
    let open = true
    if (paths.length) c.find!(paths).then((found) => open && setPath(found?.kind === 'file' ? found.path : undefined), () => {})
    return () => void (open = false)
  }, [words, c.path, c.find])
  const code = <code>{words}</code>
  if (!path) return code
  return (
    <a className="path-link" href="#" title={`Open ${path}`} onClick={(event) => (event.preventDefault(), c.go({ kind: 'file', path }))} onAuxClick={(event) => event.preventDefault()}>
      {code}
    </a>
  )
}

function Link({ url, title, c, children }: { url: string; title?: string | null; c: TextContext; children: ReactNode }) {
  const target = targetOf(url, c.path)
  const file = target?.kind === 'file' ? target.path : undefined
  const [missing, setMissing] = useState(false)
  useEffect(() => {
    let open = true
    if (file) c.find?.([file]).then((found) => open && setMissing(!found), () => {})
    return () => void (open = false)
  }, [file, c.find])
  const more = title ? `\n${title}` : ''
  if (missing) return <span title={`${file}${/[?#].*$/s.exec(url)?.[0] ?? ''} is not in the repository${more}`}>{children}</span>
  // An address that cairn does not open. The reader still sees it.
  if (!target) return <span title={url + more || undefined}>{children}</span>
  return (
    <a
      href={target.kind === 'website' ? target.url : '#'}
      title={(target.kind === 'website' ? `${target.url} (opens in your browser)` : url) + more}
      onClick={(event) => {
        event.preventDefault()
        c.go(target)
      }}
      onAuxClick={(event) => event.preventDefault()}
    >
      {children}
    </a>
  )
}

/** `address`: also show where it comes from. On the page until the picture is there, and on hover after that. */
function Picture({ url, alt, title, address, c }: { url: string; alt: string; title?: string | null; address?: string; c: TextContext }) {
  const [source, setSource] = useState<string>()
  const [moved, setMoved] = useState<string>()
  const [error, setError] = useState('')
  const target = targetOf(url, c.path)
  const inside = /^data:image\/(png|jpeg|gif|webp);base64,/i.test(url) ? url : undefined
  const website = target?.kind === 'website' ? (moved ?? target.url) : undefined
  const load = () => c.image(website ?? url).then((answer) => (answer.startsWith('data:') ? setSource : setMoved)(answer), (e: Error) => setError(e.message))
  useEffect(() => {
    if (target?.kind === 'file') void load()
  }, [url, c.path])
  if (source || inside) return <img className="picture" src={source ?? inside} alt={alt} title={[alt, inside ? title : (address ?? title)].filter(Boolean).join('\n') || undefined} />
  const name = alt ? `Picture “${alt}”` : 'Picture'
  return (
    <>
      <span className="no-picture">
        {error ? `${name}: ${error}`
          : website ? <>{name}{moved && ' is at another website now.'} <button className="btn-link" onClick={load}>Load it from {new URL(website).host}</button></>
            : target ? `${name} is loading.` : `${name}: cairn does not open ${url.slice(0, 100)}`}
      </span>
      {address && <> <Hidden words={address} /></>}
    </>
  )
}

type Lines = { 'data-start'?: number; 'data-end'?: number }

function Code({ code, language, ...at }: { code: string; language: string } & Lines) {
  const box = useRef<HTMLPreElement>(null)
  const [tokens, setTokens] = useState<Awaited<ReturnType<typeof highlight>>>()
  useEffect(() => {
    if (!language) return
    // Colors only for code that comes near the screen. The words stay the same, so nothing moves.
    const watch = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return
        watch.disconnect()
        void highlight(code, language).then(setTokens, () => {})
      },
      { root: box.current!.closest('.page'), rootMargin: '1000px' },
    )
    watch.observe(box.current!)
    return () => watch.disconnect()
  }, [code, language])
  return (
    <pre ref={box} {...at} data-code className="wide" tabIndex={0} role="region" aria-label={language ? `Code, ${language}` : 'Code'}>
      <code>
        {tokens
          ? tokens.map((line, i) => (
              <Fragment key={i}>
                {i > 0 && '\n'}
                {line.map((t, k) => <span key={k} style={{ color: t.color }}>{t.content}</span>)}
              </Fragment>
            ))
          : code}
      </code>
    </pre>
  )
}

function FrontMatter({ value, ...at }: { value: string } & Lines) {
  const rows = frontMatterRows(value)
  return (
    <table {...at} className="front">
      <tbody>
        {rows.map(([name, text], i) => (
          <tr key={i}><th scope="row">{name}</th><td>{text}</td></tr>
        ))}
      </tbody>
    </table>
  )
}

const steps: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1, Home: -Infinity, End: Infinity }

function Diagram({ source, parts: wanted, ...at }: { source: string; parts?: boolean } & Lines) {
  const [result, setResult] = useState<Drawing>()
  /** One part takes part in the Tab order. The others are reached with the arrow keys. */
  const [active, setActive] = useState(0)
  useEffect(() => {
    let open = true
    void draw(source).then((r) => open && setResult(r))
    return () => void (open = false)
  }, [source])
  if (result && 'svg' in result) {
    const parts = wanted ? result.parts : []
    const percent = (share: number) => `${share * 100}%`
    return (
      <div {...at} className="diagram" ref={holds(() => source)}>
        <div
          className="parts"
          {...(parts.length > 0 && { role: 'group', 'aria-label': 'Parts of the diagram. Use the arrow keys.' })}
          onKeyDown={(event) => {
            const list = [...event.currentTarget.querySelectorAll('button')]
            const step = steps[event.key]
            if (!step || event.target === event.currentTarget || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
            event.preventDefault()
            list[Math.min(Math.max(list.indexOf(event.target as HTMLButtonElement) + step, 0), list.length - 1)].focus()
          }}
        >
          <img alt={`Diagram: ${source.replace(/\s+/g, ' ').slice(0, 300)}`} width={result.width} height={result.height} src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(result.svg)}`} />
          {/* The image stays an image. These are the page's own buttons, with only a name and a place from the drawing. */}
          {parts.map((part, i) => (
            <button
              key={i}
              className="part"
              tabIndex={i === Math.min(active, parts.length - 1) ? 0 : -1}
              data-part={part.name}
              aria-label={`Comment on ${part.name}`}
              title={`Comment on ${part.name}`}
              style={{ left: percent(part.x), top: percent(part.y), width: percent(part.width), height: percent(part.height) }}
              onFocus={() => setActive(i)}
            />
          ))}
        </div>
      </div>
    )
  }
  return (
    <div {...at} className="diagram-text">
      {result ? (
        <StateCard icon="warn" tone="attention" head="This diagram has an error">
          <p>{result.error}</p><p>Read the diagram source below.</p>
        </StateCard>
      ) : <p className="muted" role="status">The diagram is loading.</p>}
      <pre className="wide" data-code><code>{source}</code></pre>
    </div>
  )
}

/** The content of one block of a page. */
export const BlockText = memo(({ block, c }: { block: Block; c: TextContext }) => (
  <Boundary about={block} fallback={() => <AsWritten data-start={block.start} data-end={block.end} words={plainText(block.node, true)}>{failed}</AsWritten>}><Drawn node={block.node} c={c} /></Boundary>
))
const Drawn = ({ node, c }: { node: Node; c: TextContext }) => render(node, 0, c)

/** A comment or a description. */
export const Text = memo((props: { text: string; c: Omit<TextContext, 'definitions'> }) => (
  <div className="text">
    <Boundary about={props.text} fallback={() => <AsWritten words={props.text}>{failed}</AsWritten>}><Parsed {...props} /></Boundary>
  </div>
))
function Parsed({ text, c }: { text: string; c: Omit<TextContext, 'definitions'> }) {
  const [tree, context] = useMemo(() => {
    const tree = parseTree(text)
    return [tree, { ...c, definitions: definitionsOf(tree) }]
  }, [text, c])
  return render(tree, 0, context)
}
