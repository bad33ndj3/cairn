/**
 * The dotted lines from the cards in the margin to the blocks they are about.
 * A card can stand lower than its block, because the card before it needs the room.
 */
type Span = { top: number; bottom: number }
export type Link = { block: Span; card: Span }

/** The middle of the first line of the text, or of the head of a card. */
const first = (s: Span) => Math.min(s.top + 18, (s.top + s.bottom) / 2)

/**
 * One SVG path for each card. The links stand in the order of the page.
 * `room` is the space between the text and the cards.
 */
export function connectors(links: Link[], room: { from: number; to: number }): string[] {
  const lines: { start: number; end: number; lane: number }[] = []
  for (const [i, { block, card }] of links.entries()) {
    // More cards at one block start below each other.
    const same = links.filter((l) => l.block.top === block.top)
    const step = Math.min(6, (block.bottom - 4 - first(block)) / same.length)
    const start = first(block) + Math.max(0, step) * same.indexOf(links[i])
    const level = start > card.top + 8 && start < card.bottom - 8
    lines.push({ start, end: level ? start : first(card), lane: -1 })
  }
  // A line that ends at the height where another starts would lie on top of it.
  for (const [i, line] of lines.entries()) {
    if (line.start === line.end) continue
    while (line.end < links[i].card.bottom - 12 && lines.some((l) => l !== line && Math.abs(l.start - line.end) < 3)) line.end += 4
  }
  // Lanes count from the cards to the text. A later line stays left of the lines it passes, so they do not cross.
  const moved = lines.filter((l) => l.start !== l.end)
  const beside = (line: (typeof lines)[number]) => moved.filter((l) => l.lane >= 0 && l !== line && l.start <= line.end && line.start <= l.end)
  const most = Math.max(3, ...moved.map((line) => moved.filter((l) => l.start <= line.start && l.end >= line.start).length))
  for (const line of moved) {
    const taken = beside(line).map((l) => l.lane)
    const next = Math.max(-1, ...taken) + 1
    line.lane = next < most ? next : Array.from({ length: most }, (_, n) => n).find((n) => !taken.includes(n))!
  }
  // With this gap the first lanes stay off the border of the margin.
  const gap = Math.min(7, (room.to - room.from - 12) / Math.max(1, most - 1))
  return lines.map(({ start, end, lane }) => `M${room.from} ${start}${lane < 0 ? '' : `H${room.to - 6 - lane * gap}V${end}`}H${room.to}`)
}
