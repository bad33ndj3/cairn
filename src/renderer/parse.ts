import type { Document } from '../shared/blocks'

/** Reads a document in a worker, so that the window stays quick. */
export const parse = (text: string, prefix: string) =>
  new Promise<Document>((done, fail) => {
    const worker = new Worker(new URL('./parse.worker.ts', import.meta.url), { type: 'module' })
    const end = (work: () => void) => (worker.terminate(), work())
    worker.onmessage = (event) => end(() => done(event.data))
    worker.onerror = (event) => end(() => fail(new Error(event.message)))
    worker.postMessage({ text, prefix })
  })
