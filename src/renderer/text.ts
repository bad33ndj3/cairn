/** The text nodes of an element, in order. */
function* textNodes(element: Node) {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) yield walker.currentNode as Text
}

/** Number of characters between the start of the element and a point in its text. */
export function offsetIn(element: Node, node: Node, offset: number) {
  const range = document.createRange()
  range.setStart(element, 0)
  range.setEnd(node, offset)
  return range.toString().length
}

/** The box of one character. Undefined when the element has no text. */
export function boxAt(element: Node, offset: number): DOMRect | undefined {
  let left = offset
  let last: Text | undefined
  for (const node of textNodes(element)) {
    if (node.length === 0) continue
    last = node
    if (left < node.length) return charBox(node, left)
    left -= node.length
  }
  return last && charBox(last, last.length - 1)
}

function charBox(node: Text, index: number) {
  const range = document.createRange()
  range.setStart(node, index)
  range.setEnd(node, index + 1)
  const boxes = range.getClientRects()
  // A space where a line wraps can have two boxes. The last one holds the character.
  return boxes[boxes.length - 1]
}

export const quoteAt = (element: Node, offset: number) => (element.textContent ?? '').slice(offset, offset + 40)
