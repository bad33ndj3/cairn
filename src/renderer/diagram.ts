// Runs inside a sandboxed frame with its own origin. Text goes in. An SVG text and the places of its parts come out.
import mermaid from 'mermaid'

/** The kinds of diagram where the marks of Mermaid are the parts that a reader sees. A chart has axes and bars, not named parts. */
const kinds = '.mermaid-flowchart, .mermaid-sequence, .mermaid-class, .mermaid-state, .mermaid-er, .mermaid-mindmap'
/** Mermaid marks what belongs to a part of the source. The words on a line are apart from the line. */
const marked = '[data-ast], .edgeLabel'

/** The words of a label. Every line of it starts at its own place. */
const wordsOf = (text: Element) => [...text.childNodes].map((node) => (node instanceof Element && node.hasAttribute('x') ? ' ' : '') + node.textContent).join('')

/** The name and the place of every part, as text and numbers between 0 and 1. The drawing itself stays in this frame. */
function measure(svg: string) {
  const holder = document.createElement('div')
  holder.innerHTML = svg
  document.body.append(holder)
  try {
    const drawing = holder.querySelector('svg')
    const all = drawing?.getBoundingClientRect()
    if (!drawing?.matches(kinds) || !all?.width || !all.height) return []
    const parts = []
    for (const part of drawing.querySelectorAll(marked)) {
      const text = part.matches('text') ? part : part.querySelector('text')
      const box = part.getBoundingClientRect()
      // A line without words has no name.
      if (text) parts.push({ name: wordsOf(text), x: (box.left - all.left) / all.width, y: (box.top - all.top) / all.height, width: box.width / all.width, height: box.height / all.height })
    }
    return parts
  } finally {
    holder.remove()
  }
}

let count = 0
addEventListener('message', async (event) => {
  if (event.source !== parent) return
  const { id, source, colors, dark } = event.data
  try {
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light'
    mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: 'base', darkMode: dark, themeVariables: { ...colors, darkMode: dark }, fontFamily: 'sans-serif' })
    const { svg } = await mermaid.render(`diagram${count++}`, source)
    let parts: unknown = []
    try {
      parts = measure(svg)
    } catch {
      // A drawing without parts is still a drawing.
    }
    parent.postMessage({ id, svg, parts }, '*')
  } catch (error) {
    parent.postMessage({ id, error: error instanceof Error ? error.message : String(error) }, '*')
  }
})
parent.postMessage({ ready: true }, '*')
