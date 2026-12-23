/** A line with the words. `marks` are the places of the words in `text`, from the first to the last character. */
export type LineHit = { line: number; text: string; marks: [number, number][]; cutBefore?: true; cutAfter?: true }

/** A line on the screen is never longer than this. */
export const lineRoom = 200

/**
 * The lines of a text with a match of `find`, as the Cmd+F bar finds them: a match can go on in the next line, and then belongs to its first line.
 * Every line is counted, but only the first `room` lines come back.
 */
export function linesWith(text: string, find: RegExp, room: number): { lines: LineHit[]; count: number } {
  // Its own copy: `lastIndex` belongs to one search.
  const re = new RegExp(find.source, find.flags.includes('g') ? find.flags : `${find.flags}g`)
  const lines: LineHit[] = []
  let count = 0
  let line = 1
  let start = 0
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (!m[0]) {
      re.lastIndex++
      continue
    }
    for (let next = text.indexOf('\n', start); next !== -1 && next < m.index; next = text.indexOf('\n', start)) {
      start = next + 1
      line++
    }
    const newline = text.indexOf('\n', m.index)
    const end = newline === -1 ? text.length : newline
    count++
    if (lines.length >= room) {
      // Only the number counts now, so one match is enough for this line.
      re.lastIndex = end + 1
      continue
    }
    const marks: [number, number][] = [[m.index - start, Math.min(m.index + m[0].length, end) - start]]
    for (let more = re.exec(text); ; more = re.exec(text)) {
      if (!more || more.index >= end) {
        // The next line starts with this match.
        re.lastIndex = more ? more.index : text.length
        break
      }
      if (more[0]) marks.push([more.index - start, Math.min(more.index + more[0].length, end) - start])
      else re.lastIndex++
    }
    lines.push(cut({ line, text: text.slice(start, end).replace(/\r$/, ''), marks }))
  }
  return { lines, count }
}

/** A long line is cut around its first match. A minified file can have a line of a megabyte. */
export function cut(hit: LineHit, room = lineRoom): LineHit {
  const { text, marks } = hit
  const clipped = marks.map(([a, b]): [number, number] => [Math.min(a, text.length), Math.min(b, text.length)]).filter(([a, b]) => b > a)
  if (text.length <= room) return { ...hit, marks: clipped }
  let from = Math.max(0, Math.min((clipped[0]?.[0] ?? 0) - Math.floor(room / 5), text.length - room))
  // Never half a character.
  if (/[\uDC00-\uDFFF]/.test(text[from] ?? '')) from++
  let to = Math.min(text.length, from + room)
  if (/[\uD800-\uDBFF]/.test(text[to - 1] ?? '')) to--
  return {
    line: hit.line,
    text: text.slice(from, to),
    marks: clipped.filter(([a, b]) => b > from && a < to).map(([a, b]) => [Math.max(a, from) - from, Math.min(b, to) - from]),
    ...(from > 0 && { cutBefore: true }),
    ...(to < text.length && { cutAfter: true }),
  }
}
