// Runs inside a sandboxed frame with its own origin. Text goes in, an SVG text comes out.
import mermaid from 'mermaid'

mermaid.initialize({
  startOnLoad: false,
  securityLevel: 'strict',
  theme: 'dark',
})

addEventListener('message', async (event) => {
  if (event.source !== parent) return
  const { id, source } = event.data
  try {
    const { svg } = await mermaid.render('diagram', source)
    parent.postMessage({ id, svg }, '*')
  } catch (error) {
    parent.postMessage({ id, error: String(error) }, '*')
  }
})
parent.postMessage({ ready: true }, '*')
