/** Makes the text that cairn sends, and reads it back. */

const lineRange = (start: number, end: number) => (start === end ? `${start}` : `${start}-${end}`)

/** One line with the words that the comment is about. Markdown signs in it lose their meaning. */
export function quoteLine(text: string) {
  const words = text.replace(/\s+/g, ' ').trim()
  const short = words.length > 300 ? `${words.slice(0, 299).trimEnd()}…` : words
  return `> ${short.replace(/([\\`*_<>[\]~|$&#@])/g, '\\$1')}`
}

/**
 * GitLab runs a line such as `/close` or `/merge` as a command.
 * cairn only writes comments, so it takes the meaning away. The reader still sees `/close`.
 */
export function withoutCommands(text: string) {
  let fence = false
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  const lastEnd = lines.findLastIndex((line) => /^```\s*$/.test(line))
  return lines
    .map((line, i) => {
      // Only a fence that also closes is code for GitLab.
      if (/^```/.test(line)) {
        if (fence) fence = false
        else fence = !/`/.test(line.slice(3)) && i < lastEnd
        return line
      }
      return fence ? line : line.replace(/^(\s*)\/(?=\p{L})/u, '$1\\/')
    })
    .join('\n')
}

export function commentBody(text: string, quote?: string) {
  const own = withoutCommands(text).trim()
  return quote?.trim() ? `${quoteLine(quote)}\n\n${own}` : own
}

/** For a place that GitLab refuses: a comment on the whole file that says which lines it is about. */
export function fileCommentBody(text: string, path: string, start: number, end: number, quote: string) {
  const safePath = path.replace(/[`\s]+/g, ' ')
  return `<!-- cairn:lines ${lineRange(start, end)} -->\n\`${safePath}:${lineRange(start, end)}\`\n\n${commentBody(text, quote)}`
}

export type Marker = { start: number; end: number; quote: string; rest: string }

/** Reads the hidden line back. Anyone can write it, so it must be exactly right. */
export function readMarker(body: string): Marker | undefined {
  const [first, second = '', ...more] = body.replace(/\r\n?/g, '\n').split('\n')
  const match = /^<!-- cairn:lines ([1-9]\d{0,6})(?:-([1-9]\d{0,6}))? -->$/.exec(first)
  if (!match) return
  const start = Number(match[1])
  const end = Number(match[2] ?? match[1])
  if (end < start) return
  const named = second.startsWith('`') && second.endsWith(`:${lineRange(start, end)}\``)
  const rest = (named ? more : [second, ...more]).join('\n').trim()
  const quote = /^> (.*)$/m.exec(rest.split('\n\n')[0])?.[1] ?? ''
  return { start, end, quote: quote.replace(/\\(.)/g, '$1'), rest }
}

const letters = (text: string) => text.replace(/[^\p{L}\p{N}]+/gu, '').toLowerCase()

/** Do these lines still hold the words of the quote? */
export function holdsQuote(source: string, quote: string) {
  const words = letters(quote.replace(/…$/, ''))
  return words !== '' && letters(source).includes(words)
}
