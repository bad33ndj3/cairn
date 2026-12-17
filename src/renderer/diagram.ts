// Runs inside a sandboxed frame with its own origin. Text goes in, an SVG text comes out.
import mermaid from 'mermaid'

let count = 0
addEventListener('message', async (event) => {
  if (event.source !== parent) return
  const { id, source, colors } = event.data
  try {
    mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: 'base', darkMode: true, themeVariables: colors, fontFamily: 'sans-serif' })
    const { svg } = await mermaid.render(`diagram${count++}`, source)
    parent.postMessage({ id, svg }, '*')
  } catch (error) {
    parent.postMessage({ id, error: error instanceof Error ? error.message : String(error) }, '*')
  }
})
parent.postMessage({ ready: true }, '*')
