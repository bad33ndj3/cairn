import { readDiff, type DiffInput } from './read-diff'

// Of a very large diff this takes too long for the window. Here it does not stop it.
onmessage = ({ data }: MessageEvent<DiffInput>) => postMessage(readDiff(data))
