import { readDocument } from '../shared/blocks'

// A large file takes most of a second. Here it does not stop the window.
onmessage = ({ data }: MessageEvent<{ text: string; prefix: string }>) => postMessage(readDocument(data.text, data.prefix))
