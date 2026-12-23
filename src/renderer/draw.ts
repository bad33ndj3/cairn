import { partsOf, type Part } from '../shared/diagram'
import { currentTheme } from './look'

export type Drawing = { svg: string; width?: number; height?: number; parts: Part[] } | { error: string }

const known = new Map<string, Promise<Drawing>>()
let last: Promise<unknown> = Promise.resolve()
let frame: HTMLIFrameElement | undefined
let ready: Promise<void> | undefined

const answer = <T>(pick: (data: any) => T | undefined, seconds: number) =>
  new Promise<T>((done, fail) => {
    const stop = new AbortController()
    const timer = setTimeout(() => (stop.abort(), fail(new Error('It took too long to draw this diagram.'))), seconds * 1000)
    addEventListener(
      'message',
      (event) => {
        if (!frame || event.source !== frame.contentWindow) return
        const found = pick(event.data)
        if (found === undefined) return
        clearTimeout(timer)
        stop.abort()
        done(found)
      },
      { signal: stop.signal },
    )
  })

function open() {
  frame = document.createElement('iframe')
  frame.title = 'Draws the diagrams'
  frame.setAttribute('sandbox', 'allow-scripts')
  // Not `hidden`: without a layout, Mermaid measures every text as 0 wide.
  frame.className = 'draws'
  frame.tabIndex = -1
  frame.ariaHidden = 'true'
  frame.src = 'cairn://frame/diagram.html'
  document.body.append(frame)
  return answer((data) => (data?.ready ? true : undefined), 30).then(() => {})
}

const color = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim()
const colors = () => ({
  background: color('bg'),
  primaryColor: color('bg-hover'),
  primaryTextColor: color('text'),
  nodeTextColor: color('text'),
  primaryBorderColor: color('text-muted'),
  secondaryColor: color('bg-bar'),
  tertiaryColor: color('bg-bar'),
  lineColor: color('text-muted'),
  textColor: color('text'),
  noteBkgColor: color('bg-comment'),
  noteTextColor: color('text'),
})

let turn = 0
async function drawNow(source: string): Promise<Drawing> {
  try {
    await (ready ??= open())
    const id = ++turn
    const result = answer((data) => (data?.id === id ? data : undefined), 15)
    frame!.contentWindow!.postMessage({ id, source, colors: colors(), dark: currentTheme() !== 'light' }, '*')
    const { svg, error, parts } = await result
    if (typeof svg !== 'string') return { error: String(error) }
    const box = /viewBox="[-\d.]+ [-\d.]+ ([\d.]+) ([\d.]+)"/.exec(svg)
    return { svg, parts: partsOf(parts), ...(box && { width: Math.ceil(Number(box[1])), height: Math.ceil(Number(box[2])) }) }
  } catch (error) {
    // A frame that hangs is thrown away. The next diagram gets a new one.
    frame?.remove()
    frame = ready = undefined
    return { error: (error as Error).message }
  }
}

/** Draws in a sandboxed frame without network, one at a time. The result is an image, so nothing in it can run. Its parts are names and places. */
export function draw(source: string): Promise<Drawing> {
  // A diagram is drawn in the colours of the theme, so another theme draws it again.
  const key = `${currentTheme()}\n${source}`
  const before = known.get(key)
  if (before) return before
  const result = last.then(() => drawNow(source))
  last = result
  known.set(key, result)
  return result
}
